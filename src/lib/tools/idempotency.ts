import type { ActionLedgerEntry, ToolName } from "../domain/types";
import { canonicalJson, sha256 } from "../ids";

export interface LedgerPort {
  getLedger(key: string): Promise<ActionLedgerEntry | null>;
  claimLedger(entry: ActionLedgerEntry): Promise<boolean>;
  updateLedger(entry: ActionLedgerEntry): Promise<void>;
}

/** Deterministic key: same run, tool and arguments always produce the same key. */
export function deriveIdempotencyKey(scope: string, tool: ToolName, args: Record<string, unknown>): string {
  return `idem_${sha256(`${scope}|${tool}|${canonicalJson(args)}`).slice(0, 32)}`;
}

export class ConcurrentExecutionError extends Error {
  constructor(key: string) {
    super(`Action ${key} is already executing`);
    this.name = "ConcurrentExecutionError";
  }
}

export interface IdempotentResult<T> {
  result: T;
  deduplicated: boolean;
  entry: ActionLedgerEntry;
}

/**
 * Executes fn at most once per key.
 * succeeded key   -> returns the stored result, fn is not called
 * in progress key -> throws ConcurrentExecutionError
 * failed key      -> fn may run again (attempts is incremented)
 */
export async function executeIdempotent<T>(
  ledger: LedgerPort,
  key: string,
  tool: ToolName,
  args: Record<string, unknown>,
  fn: () => Promise<T>,
  now: () => Date = () => new Date(),
): Promise<IdempotentResult<T>> {
  let entry = await ledger.getLedger(key);

  if (entry?.status === "succeeded") return { result: entry.result as T, deduplicated: true, entry };
  if (entry?.status === "in_progress") throw new ConcurrentExecutionError(key);

  if (!entry) {
    const fresh: ActionLedgerEntry = { idempotencyKey: key, tool, args, status: "in_progress", createdAt: now().toISOString(), attempts: 1 };
    const claimed = await ledger.claimLedger(fresh);
    if (!claimed) {
      // Lost a race with another request: defer to whatever it recorded.
      const winner = await ledger.getLedger(key);
      if (winner?.status === "succeeded") return { result: winner.result as T, deduplicated: true, entry: winner };
      throw new ConcurrentExecutionError(key);
    }
    entry = fresh;
  } else {
    entry = { ...entry, status: "in_progress", attempts: entry.attempts + 1, error: undefined };
    await ledger.updateLedger(entry);
  }

  try {
    const result = await fn();
    const done: ActionLedgerEntry = { ...entry, status: "succeeded", result, completedAt: now().toISOString() };
    await ledger.updateLedger(done);
    return { result, deduplicated: false, entry: done };
  } catch (err) {
    const failed: ActionLedgerEntry = { ...entry, status: "failed", error: err instanceof Error ? err.message : String(err), completedAt: now().toISOString() };
    await ledger.updateLedger(failed);
    throw err;
  }
}
