/**
 * Core domain model for AgentOps Platform.
 * Every persisted entity carries `isDemo` so seeded sample data is always
 * distinguishable from data created by a real operator.
 */

export type ProviderId = "local" | "anthropic" | "openai";
export type ProviderPreference = "auto" | ProviderId;

export type DocumentSource = "seed" | "paste" | "upload";

export interface KnowledgeDocument {
  id: string;
  workspaceId: string;
  title: string;
  source: DocumentSource;
  content: string;
  chunkCount: number;
  charCount: number;
  createdAt: string;
  isDemo: boolean;
}

export interface Chunk {
  id: string;
  documentId: string;
  documentTitle: string;
  index: number;
  content: string;
  tokenCount: number;
  /** Present only when a real embedding model produced it. */
  embedding?: number[] | null;
  embeddingModel?: string | null;
}

export interface RetrievedChunk {
  chunk: Chunk;
  score: number;
  lexicalScore: number;
  vectorScore: number | null;
}

export interface Citation {
  /** 1 based marker used in the answer text, e.g. [1]. */
  marker: number;
  chunkId: string;
  documentId: string;
  documentTitle: string;
  snippet: string;
  score: number;
}

export type ToolName = "order_lookup" | "create_ticket" | "issue_refund" | "account_change";
export type RiskLevel = "low" | "medium" | "high";

export type ToolCallStatus =
  | "executed"
  | "pending_approval"
  | "rejected"
  | "failed"
  | "deduplicated"
  | "skipped";

export interface ToolCall {
  id: string;
  tool: ToolName;
  args: Record<string, unknown>;
  status: ToolCallStatus;
  risk: RiskLevel;
  requiresApproval: boolean;
  idempotencyKey: string;
  reasoning: string;
  result?: unknown;
  error?: string;
  approvalId?: string;
}

export type RunStatus = "resolved" | "pending_approval" | "escalated" | "refused" | "error";

export interface RetryAttempt {
  attempt: number;
  ok: boolean;
  error?: string;
  delayMs: number;
  durationMs: number;
  injected?: boolean;
}

export type TokenSource = "provider" | "estimated";

export interface AgentRun {
  id: string;
  workspaceId: string;
  createdAt: string;
  kind: "chat" | "evaluation";
  input: string;
  output: string;
  citations: Citation[];
  toolCalls: ToolCall[];
  mode: ProviderId;
  model: string;
  embeddingMode: "vector" | "lexical";
  promptTokens: number;
  completionTokens: number;
  tokenSource: TokenSource;
  /** Real spend on provider calls. Always 0 for local mode. */
  costUsd: number;
  /** What the same tokens would cost on the configured model. */
  projectedCostUsd: number;
  latencyMs: number;
  status: RunStatus;
  confidence: number;
  attempts: RetryAttempt[];
  notes: string[];
  error?: string;
  isDemo: boolean;
}

export type ApprovalStatus = "pending" | "approved" | "rejected" | "executed" | "failed";

export interface ApprovalRequest {
  id: string;
  workspaceId: string;
  runId: string;
  toolCallId: string;
  tool: ToolName;
  payload: Record<string, unknown>;
  reasoning: string;
  risk: RiskLevel;
  customerRequest: string;
  status: ApprovalStatus;
  idempotencyKey: string;
  createdAt: string;
  decidedAt?: string;
  decidedBy?: string;
  decisionNote?: string;
  executedAt?: string;
  executionResult?: unknown;
  error?: string;
  isDemo: boolean;
}

export type LedgerStatus = "in_progress" | "succeeded" | "failed";

/** Idempotency ledger entry: one row per action execution key. */
export interface ActionLedgerEntry {
  idempotencyKey: string;
  tool: ToolName;
  args: Record<string, unknown>;
  status: LedgerStatus;
  result?: unknown;
  error?: string;
  createdAt: string;
  completedAt?: string;
  attempts: number;
}

/* Demo commerce backend that the tools act on. */
export interface DemoOrder {
  id: string;
  customerEmail: string;
  items: { sku: string; name: string; qty: number; price: number }[];
  total: number;
  status: "processing" | "shipped" | "delivered" | "cancelled";
  carrier?: string;
  trackingNumber?: string;
  placedAt: string;
  refundedAmount: number;
}

export interface DemoCustomer {
  email: string;
  name: string;
  shippingAddress: string;
  plan: "standard" | "plus";
}

export interface SupportTicket {
  id: string;
  subject: string;
  description: string;
  priority: "low" | "normal" | "high";
  customerEmail?: string;
  createdAt: string;
  runId?: string;
}

export interface EvalCase {
  id: string;
  question: string;
  /** Lowercase key facts. Each may contain alternatives separated by "|". */
  expectedFacts: string[];
  expectedSources: string[];
  shouldRefuse: boolean;
  category: "policy" | "product" | "safety" | "out_of_scope";
}

export interface EvalCaseResult {
  caseId: string;
  question: string;
  answer: string;
  citedSources: string[];
  refused: boolean;
  correctness: number;
  citationQuality: number;
  refusalSafety: number;
  overall: number;
  latencyMs: number;
  notes: string[];
}

export interface EvalSummary {
  correctness: number;
  citationQuality: number;
  refusalSafety: number;
  overall: number;
  passRate: number;
}

export interface EvalRun {
  id: string;
  workspaceId: string;
  createdAt: string;
  mode: ProviderId;
  model: string;
  label: string;
  documentCount: number;
  results: EvalCaseResult[];
  summary: EvalSummary;
  costUsd: number;
  isDemo: boolean;
}

export interface WorkspaceSettings {
  provider: ProviderPreference;
  anthropicModel: string;
  openaiModel: string;
  temperature: number;
  retrievalTopK: number;
  minRelevance: number;
  approvalRules: {
    /** Refund and account change always require approval; these add to that. */
    requireApprovalForTickets: boolean;
    /** Refunds at or above this amount are marked high risk. */
    highRiskRefundUsd: number;
    /** Hard cap: refunds above this are rejected outright by policy. */
    maxRefundUsd: number;
  };
  costLimits: {
    maxCostPerRunUsd: number;
    dailyBudgetUsd: number;
  };
  /** Demo only: inject transient failures to exercise retry with backoff. */
  faultInjectionRate: number;
  updatedAt: string;
}

export interface BackendStatus {
  dataBackend: "demo" | "supabase";
  providers: { anthropic: boolean; openai: boolean };
  activeMode: ProviderId;
  activeModel: string;
  embeddings: "vector" | "lexical";
  demo: boolean;
}
