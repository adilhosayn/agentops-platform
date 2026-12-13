import { ok, route } from "@/lib/api/http";
import { runEvaluation } from "@/lib/evals/runner";
import { EVAL_CASES } from "@/lib/evals/testset";
import { getRepository } from "@/lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const GET = route(async () => {
  const repo = await getRepository();
  return ok({ cases: EVAL_CASES, runs: await repo.listEvalRuns() });
});

export const POST = route(async () => {
  const repo = await getRepository();
  const run = await runEvaluation(repo, { label: "Manual run" });
  return ok({ run }, 201);
});
