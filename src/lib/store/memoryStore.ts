import fs from "node:fs";
import path from "node:path";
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

interface DemoData {
  version: number;
  documents: KnowledgeDocument[];
  chunks: Chunk[];
  runs: AgentRun[];
  approvals: ApprovalRequest[];
  ledger: ActionLedgerEntry[];
  orders: DemoOrder[];
  customers: DemoCustomer[];
  tickets: SupportTicket[];
  evalRuns: EvalRun[];
  settings: WorkspaceSettings;
}

const DATA_VERSION = 1;

function empty(): DemoData {
  return { version: DATA_VERSION, documents: [], chunks: [], runs: [], approvals: [], ledger: [], orders: [], customers: [], tickets: [], evalRuns: [], settings: defaultSettings() };
}

const clone = <T>(v: T): T => structuredClone(v);

/**
 * Demo store: in memory, persisted to a local JSON file when the filesystem
 * is writable (local dev, Docker). On read only hosts it stays in memory.
 * Values are cloned on the way in and out so callers cannot mutate state.
 */
export class MemoryStore implements Repository {
  readonly kind = "demo" as const;
  private data: DemoData;
  private readonly file: string | null;

  constructor(file: string | null = process.env.DEMO_STORE_PATH ?? path.join(process.cwd(), ".data", "demo-store.json")) {
    this.file = file;
    this.data = this.load();
  }

  private load(): DemoData {
    if (!this.file) return empty();
    try {
      const parsed = JSON.parse(fs.readFileSync(this.file, "utf8")) as DemoData;
      if (parsed.version === DATA_VERSION) return { ...empty(), ...parsed, settings: { ...defaultSettings(), ...parsed.settings } };
    } catch {
      /* first run or unreadable file */
    }
    return empty();
  }

  private persist() {
    if (!this.file) return;
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(this.file, JSON.stringify(this.data));
    } catch {
      /* read only filesystem: keep in memory */
    }
  }

  async listDocuments() {
    return clone([...this.data.documents].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  }
  async getDocument(id: string) {
    return clone(this.data.documents.find((d) => d.id === id) ?? null);
  }
  async insertDocument(doc: KnowledgeDocument, chunks: Chunk[]) {
    this.data.documents.push(clone(doc));
    this.data.chunks.push(...clone(chunks));
    this.persist();
  }
  async deleteDocument(id: string) {
    const before = this.data.documents.length;
    this.data.documents = this.data.documents.filter((d) => d.id !== id);
    this.data.chunks = this.data.chunks.filter((c) => c.documentId !== id);
    this.persist();
    return this.data.documents.length < before;
  }
  async listChunks(documentId?: string) {
    return clone(documentId ? this.data.chunks.filter((c) => c.documentId === documentId).sort((a, b) => a.index - b.index) : this.data.chunks);
  }

  async insertRun(run: AgentRun) {
    this.data.runs.push(clone(run));
    this.persist();
  }
  async updateRun(run: AgentRun) {
    this.data.runs = this.data.runs.map((r) => (r.id === run.id ? clone(run) : r));
    this.persist();
  }
  async getRun(id: string) {
    return clone(this.data.runs.find((r) => r.id === id) ?? null);
  }
  async listRuns(limit = 1000) {
    return clone([...this.data.runs].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit));
  }

  async insertApproval(a: ApprovalRequest) {
    this.data.approvals.push(clone(a));
    this.persist();
  }
  async getApproval(id: string) {
    return clone(this.data.approvals.find((a) => a.id === id) ?? null);
  }
  async updateApprovalIf(a: ApprovalRequest, expectedStatus: ApprovalRequest["status"]) {
    const idx = this.data.approvals.findIndex((x) => x.id === a.id);
    if (idx < 0 || this.data.approvals[idx].status !== expectedStatus) return false;
    this.data.approvals[idx] = clone(a);
    this.persist();
    return true;
  }
  async listApprovals() {
    return clone([...this.data.approvals].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  }

  async getLedger(key: string) {
    return clone(this.data.ledger.find((l) => l.idempotencyKey === key) ?? null);
  }
  async claimLedger(entry: ActionLedgerEntry) {
    if (this.data.ledger.some((l) => l.idempotencyKey === entry.idempotencyKey)) return false;
    this.data.ledger.push(clone(entry));
    this.persist();
    return true;
  }
  async updateLedger(entry: ActionLedgerEntry) {
    this.data.ledger = this.data.ledger.map((l) => (l.idempotencyKey === entry.idempotencyKey ? clone(entry) : l));
    this.persist();
  }
  async listLedger(limit = 200) {
    return clone([...this.data.ledger].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit));
  }

  async getOrder(id: string) {
    return clone(this.data.orders.find((o) => o.id === id) ?? null);
  }
  async updateOrder(order: DemoOrder) {
    this.data.orders = this.data.orders.map((o) => (o.id === order.id ? clone(order) : o));
    this.persist();
  }
  async listOrders() {
    return clone(this.data.orders);
  }
  async getCustomer(email: string) {
    return clone(this.data.customers.find((c) => c.email.toLowerCase() === email.toLowerCase()) ?? null);
  }
  async updateCustomer(originalEmail: string, customer: DemoCustomer) {
    this.data.customers = this.data.customers.map((c) => (c.email.toLowerCase() === originalEmail.toLowerCase() ? clone(customer) : c));
    this.persist();
  }
  async insertTicket(ticket: SupportTicket) {
    this.data.tickets.push(clone(ticket));
    this.persist();
  }
  async listTickets() {
    return clone([...this.data.tickets].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  }

  async insertEvalRun(run: EvalRun) {
    this.data.evalRuns.push(clone(run));
    this.persist();
  }
  async listEvalRuns() {
    return clone([...this.data.evalRuns].sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
  }

  async getSettings() {
    return clone(this.data.settings);
  }
  async saveSettings(s: WorkspaceSettings) {
    this.data.settings = clone(s);
    this.persist();
  }

  async isEmpty() {
    return this.data.documents.length === 0 && this.data.runs.length === 0;
  }
  async reset() {
    this.data = empty();
    this.persist();
  }

  /** Used by the seeder to load fixtures that are not part of Repository. */
  async loadFixtures(orders: DemoOrder[], customers: DemoCustomer[]) {
    this.data.orders = clone(orders);
    this.data.customers = clone(customers);
    this.persist();
  }
}
