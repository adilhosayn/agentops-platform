import { ok, parseJson, route } from "@/lib/api/http";
import { backendStatus } from "@/lib/api/status";
import { settingsSchema } from "@/lib/domain/schemas";
import { getRepository } from "@/lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const GET = route(async () => {
  const repo = await getRepository();
  const settings = await repo.getSettings();
  return ok({ settings, status: backendStatus(settings) });
});

export const PUT = route(async (req: Request) => {
  const input = await parseJson(req, settingsSchema);
  const repo = await getRepository();
  const settings = { ...input, updatedAt: new Date().toISOString() };
  await repo.saveSettings(settings);
  return ok({ settings, status: backendStatus(settings) });
});
