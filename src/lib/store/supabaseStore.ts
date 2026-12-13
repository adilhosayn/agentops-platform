import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type {
  ActionLedgerEntry,
  AgentRun,
  ApprovalRequest,
  Chunk,
  DemoCustomer,
  DemoOrder,
  EvalRun,
  KnowledgeDocument,
  SupportTicket,
  WorkspaceSettings,
} from "../domain/types";
import { defaultSettings } from "../domain/settings";
import type { Repository } from "./types";

type Row = Record<string, unknown>;

const RENAME_TO_DB: Record<string, string> = { index: "chunk_index" };
const RENAME_FROM_DB: Record<string, string> = { chunk_index: "index" };

const toSnake = (k: string) => RENAME_TO_DB[k] ?? k.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`);
const toCamel = (k: string) => RENAME_FROM_DB[k] ?? k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());

/** Top level keys only: nested JSON (tool calls, payloads) keeps its own shape. */
export function toRow(obj: object, extra: Row = {}): Row {
  const row: Row = { ...extra };
  for (const [k, v] of Object.entries(obj)) if (v !== undefined) row[toSnake(k)] = v;
  return row;
}

export function fromRow<T>(row: Row): T {
  const out: Row = {};
  for (const [k, v] of Object.entries(row)) {
    if (k === "workspace_id" && !("workspaceId" in out)) out.workspaceId = v;
    else if (v !== null) out[toCamel(k)] = v;
  }
  if (typeof out.embedding === "string") out.embedding = JSON.parse(out.embedding as string);
  return out as T;
}

/**
 * Supabase (Postgres plus pgvector) implementation. Uses the service role key
 * on the server only; row level security keeps the anon key locked out.
 * Every query is scoped to one workspace id.
 */
export class SupabaseStore implements Repository {
  readonly kind = "supabase" as const;
  private db: SupabaseClient;

  constructor(url: string, serviceKey: string, private readonly workspaceId: string) {
    this.db = createClient(url, serviceKey, { auth: { persistSession: false } });
  }

  private ws() {
    return { workspace_id: this.workspaceId };
  }

  private async must<T>(p: PromiseLike<{ data: T | null; error: { message: string } | null }>): Promise<T> {
    const { data, error } = await p;
    if (error) throw new Error(`Supabase: ${error.message}`);
    return data as T;
  }

  async listDocuments() {
    const rows = await this.must<Row[]>(this.db.from("documents").select("*").eq("workspace_id", this.workspaceId).order("created_at", { ascending: false }));
    return rows.map((r) => fromRow<KnowledgeDocument>(r));
  }
  async getDocument(id: string) {
    const rows = await this.must<Row[]>(this.db.from("documents").select("*").eq("workspace_id", this.workspaceId).eq("id", id).limit(1));
    return rows[0] ? fromRow<KnowledgeDocument>(rows[0]) : null;
  }
  async insertDocument(doc: KnowledgeDocument, chunks: Chunk[]) {
    await this.must(this.db.from("documents").insert(toRow(doc, this.ws())));
    if (chunks.length) {
      const rows = chunks.map((c) => toRow({ ...c, embedding: c.embedding ? JSON.stringify(c.embedding) : null }, this.ws()));
      await this.must(this.db.from("chunks").insert(rows));
    }
  }
  async deleteDocument(id: string) {
    const rows = await this.must<Row[]>(this.db.from("documents").delete().eq("workspace_id", this.workspaceId).eq("id", id).select("id"));
    return rows.length > 0;
  }
  async listChunks(documentId?: string) {
    let q = this.db.from("chunks").select("*").eq("workspace_id", this.workspaceId);
    if (documentId) q = q.eq("document_id", documentId);
    const rows = await this.must<Row[]>(q.order("chunk_index"));
    return rows.map((r) => fromRow<Chunk>(r));
  }
  async vectorSearch(embedding: number[], topK: number) {
    const rows = await this.must<{ chunk_id: string; similarity: number }[]>(
      this.db.rpc("match_chunks", { query_embedding: JSON.stringify(embedding), match_count: topK, p_workspace_id: this.workspaceId }),
    );
    return rows.map((r) => ({ chunkId: r.chunk_id, similarity: r.similarity }));
  }

  async insertRun(run: AgentRun) {
    await this.must(this.db.from("runs").insert(toRow(run, this.ws())));
  }
  async updateRun(run: AgentRun) {
    await this.must(this.db.from("runs").update(toRow(run)).eq("workspace_id", this.workspaceId).eq("id", run.id));
  }
  async getRun(id: string) {
    const rows = await this.must<Row[]>(this.db.from("runs").select("*").eq("workspace_id", this.workspaceId).eq("id", id).limit(1));
    return rows[0] ? fromRow<AgentRun>(rows[0]) : null;
  }
  async listRuns(limit = 1000) {
    const rows = await this.must<Row[]>(this.db.from("runs").select("*").eq("workspace_id", this.workspaceId).order("created_at", { ascending: false }).limit(limit));
    return rows.map((r) => fromRow<AgentRun>(r));
  }

  async insertApproval(a: ApprovalRequest) {
    await this.must(this.db.from("approvals").insert(toRow(a, this.ws())));
  }
  async getApproval(id: string) {
    const rows = await this.must<Row[]>(this.db.from("approvals").select("*").eq("workspace_id", this.workspaceId).eq("id", id).limit(1));
    return rows[0] ? fromRow<ApprovalRequest>(rows[0]) : null;
  }
  async updateApprovalIf(a: ApprovalRequest, expectedStatus: ApprovalRequest["status"]) {
    const rows = await this.must<Row[]>(
      this.db.from("approvals").update(toRow(a)).eq("workspace_id", this.workspaceId).eq("id", a.id).eq("status", expectedStatus).select("id"),
    );
    return rows.length > 0;
  }
  async listApprovals() {
    const rows = await this.must<Row[]>(this.db.from("approvals").select("*").eq("workspace_id", this.workspaceId).order("created_at", { ascending: false }));
    return rows.map((r) => fromRow<ApprovalRequest>(r));
  }

  async getLedger(key: string) {
    const rows = await this.must<Row[]>(this.db.from("action_ledger").select("*").eq("idempotency_key", key).limit(1));
    return rows[0] ? fromRow<ActionLedgerEntry>(rows[0]) : null;
  }
  async claimLedger(entry: ActionLedgerEntry) {
    const { error } = await this.db.from("action_ledger").insert(toRow(entry, this.ws()));
    if (!error) return true;
    if (error.code === "23505") return false; // unique violation: key already claimed
    throw new Error(`Supabase: ${error.message}`);
  }
  async updateLedger(entry: ActionLedgerEntry) {
    await this.must(this.db.from("action_ledger").update(toRow(entry)).eq("idempotency_key", entry.idempotencyKey));
  }
  async listLedger(limit = 200) {
    const rows = await this.must<Row[]>(this.db.from("action_ledger").select("*").eq("workspace_id", this.workspaceId).order("created_at", { ascending: false }).limit(limit));
    return rows.map((r) => fromRow<ActionLedgerEntry>(r));
  }

  async getOrder(id: string) {
    const rows = await this.must<Row[]>(this.db.from("demo_orders").select("*").eq("workspace_id", this.workspaceId).eq("id", id).limit(1));
    return rows[0] ? fromRow<DemoOrder>(rows[0]) : null;
  }
  async updateOrder(order: DemoOrder) {
    await this.must(this.db.from("demo_orders").update(toRow(order)).eq("workspace_id", this.workspaceId).eq("id", order.id));
  }
  async listOrders() {
    const rows = await this.must<Row[]>(this.db.from("demo_orders").select("*").eq("workspace_id", this.workspaceId).order("id"));
    return rows.map((r) => fromRow<DemoOrder>(r));
  }
  async getCustomer(email: string) {
    const rows = await this.must<Row[]>(this.db.from("demo_customers").select("*").eq("workspace_id", this.workspaceId).ilike("email", email).limit(1));
    return rows[0] ? fromRow<DemoCustomer>(rows[0]) : null;
  }
  async updateCustomer(originalEmail: string, customer: DemoCustomer) {
    await this.must(this.db.from("demo_customers").update(toRow(customer)).eq("workspace_id", this.workspaceId).ilike("email", originalEmail));
  }
  async insertTicket(ticket: SupportTicket) {
    await this.must(this.db.from("support_tickets").insert(toRow(ticket, this.ws())));
  }
  async listTickets() {
    const rows = await this.must<Row[]>(this.db.from("support_tickets").select("*").eq("workspace_id", this.workspaceId).order("created_at", { ascending: false }));
    return rows.map((r) => fromRow<SupportTicket>(r));
  }

  async insertEvalRun(run: EvalRun) {
    await this.must(this.db.from("eval_runs").insert(toRow(run, this.ws())));
  }
  async listEvalRuns() {
    const rows = await this.must<Row[]>(this.db.from("eval_runs").select("*").eq("workspace_id", this.workspaceId).order("created_at"));
    return rows.map((r) => fromRow<EvalRun>(r));
  }

  async getSettings() {
    const rows = await this.must<Row[]>(this.db.from("workspace_settings").select("settings").eq("workspace_id", this.workspaceId).limit(1));
    return { ...defaultSettings(), ...((rows[0]?.settings as Partial<WorkspaceSettings>) ?? {}) };
  }
  async saveSettings(s: WorkspaceSettings) {
    await this.must(this.db.from("workspace_settings").upsert({ workspace_id: this.workspaceId, settings: s, updated_at: s.updatedAt }));
  }

  async loadFixtures(orders: DemoOrder[], customers: DemoCustomer[]) {
    await this.must(this.db.from("demo_orders").delete().eq("workspace_id", this.workspaceId));
    await this.must(this.db.from("demo_customers").delete().eq("workspace_id", this.workspaceId));
    if (orders.length) await this.must(this.db.from("demo_orders").insert(orders.map((o) => toRow(o, this.ws()))));
    if (customers.length) await this.must(this.db.from("demo_customers").insert(customers.map((c) => toRow(c, this.ws()))));
  }
  async isEmpty() {
    const { count, error } = await this.db.from("documents").select("id", { count: "exact", head: true }).eq("workspace_id", this.workspaceId);
    if (error) throw new Error(`Supabase: ${error.message}`);
    return (count ?? 0) === 0;
  }
  async reset() {
    for (const table of ["approvals", "runs", "chunks", "documents", "action_ledger", "support_tickets", "eval_runs", "demo_orders", "demo_customers", "workspace_settings"]) {
      await this.must(this.db.from(table).delete().eq("workspace_id", this.workspaceId));
    }
  }
}
