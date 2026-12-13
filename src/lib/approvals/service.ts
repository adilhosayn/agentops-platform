import type { AgentRun, ApprovalRequest, RunStatus } from "../domain/types";
import type { Repository } from "../store/types";
import { evaluatePolicy, validateToolArgs } from "../tools/catalog";
import { runTool } from "../tools/executors";
import { executeIdempotent } from "../tools/idempotency";
import { InvalidTransitionError, canExecute, nextStatus } from "./stateMachine";

export class ApprovalNotFoundError extends Error {}
export class ApprovalConflictError extends Error {}

export interface DecisionInput {
  decision: "approve" | "reject";
  actor: string;
  note?: string;
  now?: Date;
}

async function syncRun(repo: Repository, approval: ApprovalRequest) {
  const run = await repo.getRun(approval.runId);
  if (!run) return;
  const toolCalls = run.toolCalls.map((tc) => {
    if (tc.id !== approval.toolCallId) return tc;
    if (approval.status === "executed") return { ...tc, status: "executed" as const, result: approval.executionResult, error: undefined };
    if (approval.status === "rejected") return { ...tc, status: "rejected" as const, error: approval.decisionNote ? `Rejected: ${approval.decisionNote}` : "Rejected by reviewer" };
    if (approval.status === "failed") return { ...tc, status: "failed" as const, error: approval.error };
    return tc;
  });
  const stillPending = toolCalls.some((tc) => tc.status === "pending_approval");
  let status: RunStatus = run.status;
  if (run.status === "pending_approval" && !stillPending) status = toolCalls.some((t) => t.status === "failed") ? "escalated" : "resolved";
  const updated: AgentRun = { ...run, toolCalls, status };
  await repo.updateRun(updated);
}

/**
 * Applies a reviewer decision. Approve executes the action through the
 * idempotency ledger, so double clicks or retried requests cannot execute
 * twice. Rejected actions never reach an executor.
 */
export async function decideApproval(repo: Repository, id: string, input: DecisionInput): Promise<ApprovalRequest> {
  const current = await repo.getApproval(id);
  if (!current) throw new ApprovalNotFoundError(`Approval ${id} not found`);
  const now = (input.now ?? new Date()).toISOString();

  if (input.decision === "reject") {
    const status = nextStatus(current.status, "reject");
    const rejected: ApprovalRequest = { ...current, status, decidedAt: now, decidedBy: input.actor, decisionNote: input.note };
    if (!(await repo.updateApprovalIf(rejected, current.status))) throw new ApprovalConflictError("Approval was modified by another reviewer");
    await syncRun(repo, rejected);
    return rejected;
  }

  const event = current.status === "failed" ? "retry" : "approve";
  const approved: ApprovalRequest = { ...current, status: nextStatus(current.status, event), decidedAt: now, decidedBy: input.actor, decisionNote: input.note, error: undefined };
  if (!(await repo.updateApprovalIf(approved, current.status))) throw new ApprovalConflictError("Approval was modified by another reviewer");

  if (!canExecute(approved.status)) throw new InvalidTransitionError(approved.status, "execution_succeeded");

  // Re-validate at execution time: settings or data may have changed since proposal.
  const settings = await repo.getSettings();
  const parsed = validateToolArgs(approved.tool, approved.payload);
  const policy = parsed.ok ? evaluatePolicy(approved.tool, parsed.args, settings) : null;
  let final: ApprovalRequest;
  try {
    if (!parsed.ok) throw new Error(`Invalid payload: ${parsed.error}`);
    if (policy?.blockedReason) throw new Error(policy.blockedReason);
    const out = await executeIdempotent(repo, approved.idempotencyKey, approved.tool, parsed.args, () => runTool(repo, approved.tool, parsed.args, { runId: approved.runId }));
    final = { ...approved, status: nextStatus(approved.status, "execution_succeeded"), executedAt: new Date().toISOString(), executionResult: { ...(out.result as object), deduplicated: out.deduplicated } };
  } catch (err) {
    final = { ...approved, status: nextStatus(approved.status, "execution_failed"), error: (err as Error).message };
  }
  await repo.updateApprovalIf(final, "approved");
  await syncRun(repo, final);
  return final;
}
