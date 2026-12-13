import type { ApprovalStatus } from "../domain/types";

export type ApprovalEvent = "approve" | "reject" | "execution_succeeded" | "execution_failed" | "retry";

/**
 * Approval lifecycle:
 *
 *   pending --approve--> approved --execution_succeeded--> executed
 *      |                     |
 *      |                     +--execution_failed--> failed --retry--> approved
 *      +--reject--> rejected
 *
 * rejected and executed are terminal. Only "approved" may execute.
 */
const TRANSITIONS: Record<ApprovalStatus, Partial<Record<ApprovalEvent, ApprovalStatus>>> = {
  pending: { approve: "approved", reject: "rejected" },
  approved: { execution_succeeded: "executed", execution_failed: "failed" },
  failed: { retry: "approved", reject: "rejected" },
  rejected: {},
  executed: {},
};

export class InvalidTransitionError extends Error {
  constructor(readonly from: ApprovalStatus, readonly event: ApprovalEvent) {
    super(`Cannot ${event.replace("_", " ")} an approval that is ${from}`);
    this.name = "InvalidTransitionError";
  }
}

export function nextStatus(from: ApprovalStatus, event: ApprovalEvent): ApprovalStatus {
  const to = TRANSITIONS[from][event];
  if (!to) throw new InvalidTransitionError(from, event);
  return to;
}

export function canTransition(from: ApprovalStatus, event: ApprovalEvent): boolean {
  return TRANSITIONS[from][event] !== undefined;
}

export function canExecute(status: ApprovalStatus): boolean {
  return status === "approved";
}

export function isTerminal(status: ApprovalStatus): boolean {
  return Object.keys(TRANSITIONS[status]).length === 0;
}
