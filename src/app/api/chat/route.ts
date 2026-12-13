import { HttpError, ok, parseJson, route } from "@/lib/api/http";
import { runAgent } from "@/lib/agent/agent";
import { chatSchema } from "@/lib/domain/schemas";
import { getRepository } from "@/lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const POST = route(async (req: Request) => {
  const input = await parseJson(req, chatSchema);
  const key = req.headers.get("idempotency-key") ?? undefined;
  if (key && !/^[A-Za-z0-9_\-]{8,100}$/.test(key)) throw new HttpError(400, "Invalid Idempotency-Key header");
  const repo = await getRepository();
  const { run, approvals } = await runAgent(repo, { question: input.question, customerEmail: input.customerEmail ?? null, requestKey: key });
  return ok({ run, approvals });
});
