import { ok, route } from "@/lib/api/http";
import { getRepository } from "@/lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const GET = route(async (req: Request) => {
  const params = new URL(req.url).searchParams;
  const kind = params.get("kind");
  const status = params.get("status");
  const repo = await getRepository();
  let runs = await repo.listRuns(1000);
  if (kind === "chat" || kind === "evaluation") runs = runs.filter((r) => r.kind === kind);
  if (status) runs = runs.filter((r) => r.status === status);
  return ok({ runs: runs.slice(0, 300) });
});
