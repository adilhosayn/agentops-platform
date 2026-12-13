import type { RetryAttempt } from "../domain/types";

export interface RetryOptions {
  maxAttempts: number;
  baseDelayMs: number;
  maxDelayMs: number;
  /** Return false for errors that must not be retried (bad request, auth). */
  isRetryable?: (err: unknown) => boolean;
  /** Demo fault injection: probability of a synthetic transient failure per attempt. */
  faultRate?: number;
  random?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

export class TransientError extends Error {
  constructor(message: string, readonly injected = false) {
    super(message);
    this.name = "TransientError";
  }
}

export class RetryExhaustedError extends Error {
  constructor(message: string, readonly attempts: RetryAttempt[]) {
    super(message);
    this.name = "RetryExhaustedError";
  }
}

/** Exponential backoff with full jitter, capped. */
export function backoffDelay(attempt: number, baseMs: number, maxMs: number, random: () => number = Math.random): number {
  const exp = Math.min(maxMs, baseMs * 2 ** (attempt - 1));
  return Math.round(exp / 2 + random() * (exp / 2));
}

export function defaultIsRetryable(err: unknown): boolean {
  if (err instanceof TransientError) return true;
  const status = (err as { status?: number })?.status;
  if (typeof status === "number") return status === 408 || status === 409 || status === 429 || status >= 500;
  const code = (err as { code?: string })?.code;
  return code === "ECONNRESET" || code === "ETIMEDOUT" || code === "ENOTFOUND";
}

const realSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Runs fn with retries. Every attempt (including failures) is recorded so the
 * runs log can show exactly what happened.
 */
export async function withRetry<T>(fn: (attempt: number) => Promise<T>, opts: RetryOptions): Promise<{ value: T; attempts: RetryAttempt[] }> {
  const attempts: RetryAttempt[] = [];
  const random = opts.random ?? Math.random;
  const sleep = opts.sleep ?? realSleep;
  const isRetryable = opts.isRetryable ?? defaultIsRetryable;
  let delayMs = 0;

  for (let attempt = 1; attempt <= opts.maxAttempts; attempt++) {
    if (delayMs > 0) await sleep(delayMs);
    const started = Date.now();
    try {
      if (opts.faultRate && random() < opts.faultRate) {
        throw new TransientError("Injected transient failure (demo fault injection)", true);
      }
      const value = await fn(attempt);
      attempts.push({ attempt, ok: true, delayMs, durationMs: Date.now() - started });
      return { value, attempts };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      attempts.push({
        attempt,
        ok: false,
        error: message,
        delayMs,
        durationMs: Date.now() - started,
        injected: err instanceof TransientError ? err.injected : undefined,
      });
      if (!isRetryable(err) || attempt === opts.maxAttempts) {
        throw new RetryExhaustedError(message, attempts);
      }
      delayMs = backoffDelay(attempt, opts.baseDelayMs, opts.maxDelayMs, random);
    }
  }
  throw new RetryExhaustedError("unreachable", attempts);
}
