import { HttpError, ok, route } from "@/lib/api/http";
import { getRepository } from "@/lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const GET = route(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const repo = await getRepository();
  const run = await repo.getRun(id);
  if (!run) throw new HttpError(404, "Run not found");
  const approvals = (await repo.listApprovals()).filter((a) => a.runId === id);
  return ok({ run, approvals });
});
