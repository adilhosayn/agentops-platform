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

/**
 * Persistence boundary. The demo store (in memory, persisted to a local JSON
 * file) and the Supabase store both implement this interface, so the agent,
 * tools and API routes never know which one is active.
 */
export interface Repository {
  readonly kind: "demo" | "supabase";

  // Knowledge
  listDocuments(): Promise<KnowledgeDocument[]>;
  getDocument(id: string): Promise<KnowledgeDocument | null>;
  insertDocument(doc: KnowledgeDocument, chunks: Chunk[]): Promise<void>;
  deleteDocument(id: string): Promise<boolean>;
  listChunks(documentId?: string): Promise<Chunk[]>;
  /** Optional vector search pushed down to the database (pgvector). */
  vectorSearch?(embedding: number[], topK: number): Promise<{ chunkId: string; similarity: number }[]>;

  // Runs
  insertRun(run: AgentRun): Promise<void>;
  updateRun(run: AgentRun): Promise<void>;
  getRun(id: string): Promise<AgentRun | null>;
  listRuns(limit?: number): Promise<AgentRun[]>;

  // Approvals
  insertApproval(a: ApprovalRequest): Promise<void>;
  getApproval(id: string): Promise<ApprovalRequest | null>;
  /**
   * Compare and set: only writes when the stored status equals expectedStatus.
   * Returns false when another request already moved the approval.
   */
  updateApprovalIf(a: ApprovalRequest, expectedStatus: ApprovalRequest["status"]): Promise<boolean>;
  listApprovals(): Promise<ApprovalRequest[]>;

  // Idempotency ledger
  getLedger(key: string): Promise<ActionLedgerEntry | null>;
  /** Atomic insert. Returns false when the key already exists. */
  claimLedger(entry: ActionLedgerEntry): Promise<boolean>;
  updateLedger(entry: ActionLedgerEntry): Promise<void>;
  listLedger(limit?: number): Promise<ActionLedgerEntry[]>;

  // Demo commerce backend the tools act on
  getOrder(id: string): Promise<DemoOrder | null>;
  updateOrder(order: DemoOrder): Promise<void>;
  listOrders(): Promise<DemoOrder[]>;
  getCustomer(email: string): Promise<DemoCustomer | null>;
  /** Keyed by the customer's current email, which the update may change. */
  updateCustomer(originalEmail: string, customer: DemoCustomer): Promise<void>;
  insertTicket(ticket: SupportTicket): Promise<void>;
  listTickets(): Promise<SupportTicket[]>;

  // Evaluations
  insertEvalRun(run: EvalRun): Promise<void>;
  listEvalRuns(): Promise<EvalRun[]>;

  // Settings
  getSettings(): Promise<WorkspaceSettings>;
  saveSettings(s: WorkspaceSettings): Promise<void>;

  // Lifecycle
  /** Replace demo commerce fixtures (orders and customers). */
  loadFixtures(orders: DemoOrder[], customers: DemoCustomer[]): Promise<void>;
  isEmpty(): Promise<boolean>;
  reset(): Promise<void>;
}
