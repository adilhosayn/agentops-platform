import { NextResponse } from "next/server";
import { ZodError, type ZodType } from "zod";
import { ApprovalConflictError, ApprovalNotFoundError } from "../approvals/service";
import { InvalidTransitionError } from "../approvals/stateMachine";
import { ConcurrentExecutionError } from "../tools/idempotency";

export class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export function ok<T>(data: T, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export async function parseJson<T>(req: Request, schema: ZodType<T>): Promise<T> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw new HttpError(400, "Request body must be valid JSON");
  }
  return schema.parse(body);
}

/** Maps domain errors to HTTP status codes; never leaks stack traces. */
export function handleError(err: unknown) {
  if (err instanceof ZodError) {
    return NextResponse.json({ error: "Validation failed", issues: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })) }, { status: 400 });
  }
  if (err instanceof HttpError) return NextResponse.json({ error: err.message }, { status: err.status });
  if (err instanceof ApprovalNotFoundError) return NextResponse.json({ error: err.message }, { status: 404 });
  if (err instanceof InvalidTransitionError || err instanceof ApprovalConflictError || err instanceof ConcurrentExecutionError) {
    return NextResponse.json({ error: err.message }, { status: 409 });
  }
  console.error("[api] unexpected error", err);
  return NextResponse.json({ error: "Internal server error" }, { status: 500 });
}

export function route<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A) => {
    try {
      return await fn(...args);
    } catch (err) {
      return handleError(err);
    }
  };
}
