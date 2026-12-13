import { HttpError, ok, route } from "@/lib/api/http";
import { env } from "@/lib/env";
import { seedDemoWorkspace } from "@/lib/seed/seed";
import { getRepository } from "@/lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Restores the seeded demo workspace. Disabled for Supabase unless ALLOW_SEED=true. */
export const POST = route(async () => {
  if (env.useSupabase && !env.allowSeed) throw new HttpError(403, "Reset is disabled for the Supabase backend. Set ALLOW_SEED=true to enable it.");
  const repo = await getRepository();
  await seedDemoWorkspace(repo);
  return ok({ reset: true, backend: repo.kind });
});
