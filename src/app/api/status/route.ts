import { ok, route } from "@/lib/api/http";
import { backendStatus } from "@/lib/api/status";
import { getRepository } from "@/lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const GET = route(async () => {
  const repo = await getRepository();
  return ok(backendStatus(await repo.getSettings()));
});
