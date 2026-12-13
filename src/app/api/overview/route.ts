import { ok, route } from "@/lib/api/http";
import { computeOverview } from "@/lib/metrics/overview";
import { getRepository } from "@/lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const GET = route(async (req: Request) => {
  const days = Math.min(90, Math.max(1, Number(new URL(req.url).searchParams.get("days")) || 14));
  const repo = await getRepository();
  const [runs, approvals, evals] = await Promise.all([repo.listRuns(5000), repo.listApprovals(), repo.listEvalRuns()]);
  return ok(computeOverview(runs, approvals, evals, days));
});
