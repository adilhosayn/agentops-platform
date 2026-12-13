import { ok, route } from "@/lib/api/http";
import { getRepository } from "@/lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const GET = route(async () => {
  const repo = await getRepository();
  return ok({ approvals: await repo.listApprovals() });
});
