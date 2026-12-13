import type {
  AgentRun,
  ApprovalRequest,
  Citation,
  ProviderId,
  RetrievedChunk,
  RetryAttempt,
  RunStatus,
  ToolCall,
  ToolName,
  WorkspaceSettings,
} from "../domain/types";
import { env } from "../env";
import { newId } from "../ids";
import { MODEL_PRICES, calculateCost, sumCosts } from "../cost/pricing";
import { embedTexts, embeddingsAvailable } from "../llm/embeddings";
import { runAnthropicLoop } from "../llm/anthropic";
import { runOpenAILoop } from "../llm/openai";
import { RetryExhaustedError, withRetry } from "../llm/retry";
import { RETRY_DEFAULTS, type ModelLoopResult } from "../llm/types";
import { extractAnswer } from "../rag/extractive";
import { retrieve } from "../rag/retrieval";
import { estimateTokens } from "../rag/tokenize";
import type { Repository } from "../store/types";
import { TOOLS, evaluatePolicy, getTool, validateToolArgs } from "../tools/catalog";
import { runTool } from "../tools/executors";
import { deriveIdempotencyKey, executeIdempotent } from "../tools/idempotency";
import { NO_ANSWER_MESSAGE, checkInput, isRefusal, refusalMessage } from "./guardrails";
import { planTools } from "./planner";
import { buildUserMessage, systemPrompt } from "./prompts";

export interface AgentRequest {
  question: string;
  customerEmail?: string | null;
  kind?: "chat" | "evaluation";
  /** Evaluations never execute tools or create approvals. */
  dryRun?: boolean;
  /** Client supplied idempotency key: retries of the same request reuse tool keys. */
  requestKey?: string;
  /** Override timestamps (used by the demo seeder to backfill history). */
  now?: Date;
  isDemo?: boolean;
  forceProvider?: ProviderId;
}

export interface ResolvedProvider {
  mode: ProviderId;
  model: string;
  notes: string[];
}

/** Decide which provider runs: settings preference, available keys, then cost limits. */
export function resolveProvider(settings: WorkspaceSettings, spentTodayUsd: number, estimatedPromptTokens: number): ResolvedProvider {
  const notes: string[] = [];
  const keys = { anthropic: Boolean(env.anthropicKey), openai: Boolean(env.openaiKey) };
  let mode: ProviderId = "local";
  if (settings.provider === "local") mode = "local";
  else if (settings.provider === "anthropic") mode = keys.anthropic ? "anthropic" : "local";
  else if (settings.provider === "openai") mode = keys.openai ? "openai" : "local";
  else mode = keys.anthropic ? "anthropic" : keys.openai ? "openai" : "local";

  if (settings.provider !== "local" && settings.provider !== "auto" && mode === "local") {
    notes.push(`No ${settings.provider} API key configured, using local retrieval mode`);
  }
  if (mode === "local") return { mode, model: "local-extractive", notes };

  const model = mode === "anthropic" ? settings.anthropicModel : settings.openaiModel;
  if (spentTodayUsd >= settings.costLimits.dailyBudgetUsd) {
    notes.push(`Daily budget of $${settings.costLimits.dailyBudgetUsd} reached, fell back to local mode`);
    return { mode: "local", model: "local-extractive", notes };
  }
  // Preflight: prompt tokens across up to two loop turns plus an output allowance.
  const estimate = calculateCost(model, estimatedPromptTokens * 2, 800);
  if (estimate > settings.costLimits.maxCostPerRunUsd) {
    notes.push(`Estimated cost $${estimate.toFixed(4)} exceeds per run limit $${settings.costLimits.maxCostPerRunUsd}, fell back to local mode`);
    return { mode: "local", model: "local-extractive", notes };
  }
  return { mode, model, notes };
}

function buildCitations(answer: string, chunks: RetrievedChunk[]): Citation[] {
  const markers = new Set<number>();
  for (const m of answer.matchAll(/\[(\d{1,2})\]/g)) markers.add(Number(m[1]));
  return [...markers]
    .filter((n) => n >= 1 && n <= chunks.length)
    .sort((a, b) => a - b)
    .map((n) => {
      const rc = chunks[n - 1];
      return {
        marker: n,
        chunkId: rc.chunk.id,
        documentId: rc.chunk.documentId,
        documentTitle: rc.chunk.documentTitle,
        snippet: rc.chunk.content.slice(0, 280),
        score: Math.round(rc.score * 1000) / 1000,
      };
    });
}

/** Confidence blends retrieval strength and citation coverage. */
export function computeConfidence(chunks: RetrievedChunk[], citations: Citation[], refused: boolean, toolCalls: ToolCall[] = []): number {
  if (refused) return 0;
  // A successful system of record lookup is strong evidence on its own.
  const toolEvidence = toolCalls.some((t) => t.tool === "order_lookup" && (t.result as { found?: boolean })?.found) ? 0.85 : 0;
  const top = chunks[0]?.score ?? 0;
  const citedAvg = citations.length ? citations.reduce((s, c) => s + c.score, 0) / citations.length : 0;
  const coverage = Math.min(1, citations.length / 2);
  return Math.round(Math.min(1, Math.max(toolEvidence, 0.5 * top + 0.3 * citedAvg + 0.2 * coverage)) * 100) / 100;
}

function describeToolResult(tc: ToolCall): string {
  const r = tc.result as Record<string, unknown> | undefined;
  switch (tc.tool) {
    case "order_lookup":
      if (!r?.found) return `I couldn't find order ${tc.args.order_id}. Please double check the number.`;
      return `Order ${r.order_id} is ${r.status}${r.carrier ? ` with ${r.carrier}` : ""}${r.tracking_number ? `, tracking number ${r.tracking_number}` : ""}.`;
    case "create_ticket":
      return tc.status === "pending_approval" ? "A support ticket is pending review." : `I've opened support ticket ${r?.ticket_id} so a specialist can follow up.`;
    case "issue_refund":
      if (tc.status === "pending_approval") return `I've submitted a refund request of $${Number(tc.args.amount).toFixed(2)} for order ${tc.args.order_id}. It is pending review by our team and has not been issued yet.`;
      if (tc.status === "rejected") return `I can't submit that refund automatically: ${tc.error}.`;
      return "";
    case "account_change":
      if (tc.status === "pending_approval") return `Your request to update your ${String(tc.args.field).replace("_", " ")} is pending review by our team.`;
      return "";
  }
}

export interface AgentResult {
  run: AgentRun;
  approvals: ApprovalRequest[];
}

export async function runAgent(repo: Repository, req: AgentRequest): Promise<AgentResult> {
  const started = Date.now();
  const now = req.now ?? new Date();
  const settings = await repo.getSettings();
  const runId = newId("run");
  const scope = req.requestKey ? `req:${req.requestKey}` : runId;
  const customerEmail = req.customerEmail ?? null;
  const notes: string[] = [];
  const toolCalls: ToolCall[] = [];
  const approvals: ApprovalRequest[] = [];
  const attempts: RetryAttempt[] = [];

  const run: AgentRun = {
    id: runId,
    workspaceId: env.workspaceId,
    createdAt: now.toISOString(),
    kind: req.kind ?? "chat",
    input: req.question,
    output: "",
    citations: [],
    toolCalls,
    mode: "local",
    model: "local-extractive",
    embeddingMode: "lexical",
    promptTokens: 0,
    completionTokens: 0,
    tokenSource: "estimated",
    costUsd: 0,
    projectedCostUsd: 0,
    latencyMs: 0,
    status: "resolved",
    confidence: 0,
    attempts,
    notes,
    isDemo: req.isDemo ?? false,
  };

  const finish = async (status: RunStatus): Promise<AgentResult> => {
    run.status = status;
    run.latencyMs = Math.max(1, Date.now() - started);
    await repo.insertRun(run);
    for (const a of approvals) await repo.insertApproval(a);
    return { run, approvals };
  };

  // 1. Guardrails run before anything else.
  const guard = checkInput(req.question);
  if (guard.blocked) {
    run.output = refusalMessage(guard.reason ?? "Blocked");
    notes.push(`Guardrail: ${guard.category}`);
    return finish("refused");
  }

  try {
    // 2. Retrieval (vector when real embeddings exist, lexical otherwise).
    const chunksAll = await repo.listChunks();
    let queryEmbedding: number[] | null = null;
    let embeddingCost = 0;
    const hasVectors = chunksAll.some((c) => c.embedding && c.embedding.length);
    if (embeddingsAvailable() && hasVectors && req.forceProvider !== "local") {
      try {
        const e = await embedTexts([req.question]);
        queryEmbedding = e.vectors[0];
        embeddingCost = calculateCost(e.model, e.tokens, 0);
        run.embeddingMode = "vector";
      } catch (err) {
        notes.push(`Query embedding failed, used lexical retrieval: ${(err as Error).message}`);
      }
    }
    let retrieved = retrieve(chunksAll, req.question, { topK: settings.retrievalTopK, queryEmbedding });
    if (queryEmbedding && repo.vectorSearch) {
      // Production path: let pgvector rank and keep our blended score for thresholds.
      const hits = await repo.vectorSearch(queryEmbedding, settings.retrievalTopK * 2);
      const byId = new Map(retrieve(chunksAll, req.question, { topK: chunksAll.length, queryEmbedding }).map((r) => [r.chunk.id, r]));
      const merged = hits.map((h) => byId.get(h.chunkId)).filter((r): r is RetrievedChunk => Boolean(r));
      if (merged.length) retrieved = merged.sort((a, b) => b.score - a.score).slice(0, settings.retrievalTopK);
    }
    const relevant = retrieved.filter((r) => r.score >= settings.minRelevance);
    notes.push(`Retrieved ${retrieved.length} chunks, ${relevant.length} above relevance ${settings.minRelevance}`);

    // 3. Provider selection with cost guardrails.
    const userMessage = buildUserMessage(req.question, relevant, customerEmail);
    const promptTokenEstimate = estimateTokens(systemPrompt()) + estimateTokens(userMessage);
    const today = now.toISOString().slice(0, 10);
    const spentToday = sumCosts((await repo.listRuns(500)).filter((r) => r.createdAt.startsWith(today)).map((r) => r.costUsd));
    const provider = req.forceProvider === "local" ? { mode: "local" as const, model: "local-extractive", notes: [] } : resolveProvider(settings, spentToday, promptTokenEstimate);
    run.mode = provider.mode;
    run.model = provider.model;
    notes.push(...provider.notes);

    // 4. Shared tool handler: validation, policy, approval and idempotency.
    const handleTool = async (name: string, rawArgs: unknown, reasoning: string): Promise<ToolCall> => {
      const def = getTool(name);
      const tc: ToolCall = {
        id: newId("tc"),
        tool: (def?.name ?? name) as ToolName,
        args: (rawArgs ?? {}) as Record<string, unknown>,
        status: "failed",
        risk: def?.baseRisk ?? "high",
        requiresApproval: def?.alwaysRequiresApproval ?? true,
        idempotencyKey: "",
        reasoning: reasoning || "Proposed by the agent",
      };
      toolCalls.push(tc);
      if (!def) {
        tc.error = `Unknown tool ${name}`;
        return tc;
      }
      const parsed = validateToolArgs(def.name, rawArgs);
      if (!parsed.ok) {
        tc.error = `Invalid arguments: ${parsed.error}`;
        return tc;
      }
      tc.args = parsed.args;
      tc.idempotencyKey = deriveIdempotencyKey(scope, def.name, parsed.args);
      const policy = evaluatePolicy(def.name, parsed.args, settings);
      tc.risk = policy.risk;
      tc.requiresApproval = policy.requiresApproval;
      if (policy.blockedReason) {
        tc.status = "rejected";
        tc.error = policy.blockedReason;
        return tc;
      }
      if (req.dryRun) {
        tc.status = "skipped";
        tc.result = { dry_run: true };
        return tc;
      }
      if (policy.requiresApproval) {
        const approval: ApprovalRequest = {
          id: newId("apr"),
          workspaceId: env.workspaceId,
          runId,
          toolCallId: tc.id,
          tool: def.name,
          payload: parsed.args,
          reasoning: tc.reasoning,
          risk: policy.risk,
          customerRequest: req.question,
          status: "pending",
          idempotencyKey: tc.idempotencyKey,
          createdAt: now.toISOString(),
          isDemo: run.isDemo,
        };
        approvals.push(approval);
        tc.status = "pending_approval";
        tc.approvalId = approval.id;
        return tc;
      }
      try {
        const out = await executeIdempotent(repo, tc.idempotencyKey, def.name, parsed.args, () => runTool(repo, def.name, parsed.args, { runId }));
        tc.status = out.deduplicated ? "deduplicated" : "executed";
        tc.result = out.result;
      } catch (err) {
        tc.status = "failed";
        tc.error = (err as Error).message;
      }
      return tc;
    };

    let answer: string;
    let refused = false;

    if (provider.mode === "local") {
      // 5a. Local mode: rule based planner plus extractive answer. No model call.
      const localNotes: string[] = [];
      const planned = planTools(req.question, customerEmail);
      for (const p of planned) {
        const args = { ...p.args };
        if (p.tool === "issue_refund" && p.dependsOnOrder) {
          const lookup = toolCalls.find((t) => t.tool === "order_lookup" && t.status !== "failed");
          const order = lookup?.result as { found?: boolean; total?: number; refunded_amount?: number } | undefined;
          if (!order?.found) continue;
          args.amount = Math.round(((order.total ?? 0) - (order.refunded_amount ?? 0)) * 100) / 100;
          if (Number(args.amount) <= 0) {
            localNotes.push(`Order ${args.order_id} has already been fully refunded, so there is nothing left to refund.`);
            notes.push(`Refund skipped: order ${args.order_id} has no refundable balance`);
            continue;
          }
        }
        await handleTool(p.tool, args, p.reasoning);
      }
      const toolText = [...toolCalls.map(describeToolResult), ...localNotes].filter(Boolean).join(" ");
      // When a tool already answered, add at most one strongly relevant policy sentence.
      const { value, attempts: genAttempts } = await withRetry(async () => (toolText ? extractAnswer(req.question, relevant, 1, 0.45) : extractAnswer(req.question, relevant)), {
        ...RETRY_DEFAULTS,
        baseDelayMs: 150,
        faultRate: settings.faultInjectionRate,
      });
      attempts.push(...genAttempts);
      if (value.text) answer = [toolText, value.text].filter(Boolean).join(" ");
      else if (toolText) answer = toolText;
      else {
        answer = NO_ANSWER_MESSAGE;
        refused = true;
      }
      run.promptTokens = promptTokenEstimate;
      run.completionTokens = estimateTokens(answer);
      run.tokenSource = "estimated";
      run.costUsd = embeddingCost;
      const projectedModel = settings.provider === "openai" ? settings.openaiModel : settings.anthropicModel;
      run.projectedCostUsd = calculateCost(projectedModel, run.promptTokens, run.completionTokens);
    } else {
      // 5b. Real model with native tool calling.
      const loopInput = {
        model: provider.model,
        system: systemPrompt(),
        user: userMessage,
        tools: TOOLS.map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema })),
        temperature: settings.temperature,
        faultRate: settings.faultInjectionRate,
        onTool: async (name: string, input: unknown, reasoning: string) => {
          const tc = await handleTool(name, input, reasoning);
          return JSON.stringify({ status: tc.status, result: tc.result ?? null, error: tc.error ?? null, approval_id: tc.approvalId ?? null });
        },
      };
      const result: ModelLoopResult = provider.mode === "anthropic" ? await runAnthropicLoop(loopInput) : await runOpenAILoop(loopInput);
      attempts.push(...result.attempts);
      answer = result.text || NO_ANSWER_MESSAGE;
      refused = result.refused || isRefusal(answer);
      run.model = result.servedModel || provider.model;
      run.promptTokens = result.inputTokens;
      run.completionTokens = result.outputTokens;
      run.tokenSource = "provider";
      run.costUsd = sumCosts([calculateCost(provider.model, result.inputTokens, result.outputTokens), embeddingCost]);
      run.projectedCostUsd = run.costUsd;
      if (result.stopReason) notes.push(`Stop reason: ${result.stopReason}`);
    }

    run.output = answer;
    run.citations = refused ? [] : buildCitations(answer, relevant);
    run.confidence = computeConfidence(relevant, run.citations, refused, toolCalls);
    if (attempts.some((a) => !a.ok)) notes.push(`Recovered after ${attempts.filter((a) => !a.ok).length} failed attempt(s) with backoff`);
    if (run.mode !== "local" && !MODEL_PRICES[provider.model]) notes.push("Unknown model price, used conservative default rate");

    // Actions blocked by policy (for example refunds above the chat limit) go to a manager.
    const blocked = toolCalls.find((t) => t.status === "rejected" && t.error);
    if (blocked && !req.dryRun && !toolCalls.some((t) => t.tool === "create_ticket")) {
      await handleTool(
        "create_ticket",
        { subject: `Manager review: ${blocked.tool.replace("_", " ")}`, description: `${blocked.error}. Customer request: ${req.question}`.slice(0, 2000), priority: "high", ...(customerEmail ? { customer_email: customerEmail } : {}) },
        "Requested action is outside what the agent may propose; route to a manager.",
      );
      run.output = `${run.output} I've asked a manager to review this request.`;
    }

    // Unanswerable questions escalate to a human through a ticket.
    if (refused && !req.dryRun && !toolCalls.some((t) => t.tool === "create_ticket")) {
      const tc = await handleTool(
        "create_ticket",
        { subject: "Unanswered customer question", description: req.question.slice(0, 1000), priority: "normal", ...(customerEmail ? { customer_email: customerEmail } : {}) },
        "Knowledge base had no confident answer; escalate to a specialist.",
      );
      if (tc.status === "executed") run.output = `${answer} I've opened ticket ${(tc.result as { ticket_id: string }).ticket_id} for you.`;
    }

    const status: RunStatus = toolCalls.some((t) => t.status === "pending_approval")
      ? "pending_approval"
      : refused
        ? toolCalls.some((t) => t.tool === "create_ticket" && t.status === "executed")
          ? "escalated"
          : "refused"
        : toolCalls.some((t) => t.tool === "create_ticket" && t.status === "executed")
          ? "escalated"
          : "resolved";
    return finish(status);
  } catch (err) {
    if (err instanceof RetryExhaustedError) attempts.push(...err.attempts.filter((a) => !attempts.includes(a)));
    run.error = err instanceof Error ? err.message : String(err);
    run.output = "Something went wrong while handling this request. A support specialist will follow up.";
    return finish("error");
  }
}
