import { ok, parseJson, route } from "@/lib/api/http";
import { decideApproval } from "@/lib/approvals/service";
import { decisionSchema } from "@/lib/domain/schemas";
import { getRepository } from "@/lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const POST = route(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const input = await parseJson(req, decisionSchema);
  const repo = await getRepository();
  const approval = await decideApproval(repo, id, { decision: input.decision, note: input.note, actor: input.reviewer ?? "operator" });
  return ok({ approval });
});
