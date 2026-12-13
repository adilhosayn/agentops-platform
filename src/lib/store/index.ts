import { env } from "../env";
import { seedDemoWorkspace } from "../seed/seed";
import { MemoryStore } from "./memoryStore";
import { SupabaseStore } from "./supabaseStore";
import type { Repository } from "./types";

const globalForStore = globalThis as unknown as { __agentopsRepo?: Promise<Repository> };

async function init(): Promise<Repository> {
  if (env.useSupabase) return new SupabaseStore(env.supabaseUrl!, env.supabaseServiceKey!, env.workspaceId);
  const store = new MemoryStore();
  if (await store.isEmpty()) await seedDemoWorkspace(store);
  return store;
}

/** Single repository per server process. The demo store seeds itself on first use. */
export function getRepository(): Promise<Repository> {
  if (!globalForStore.__agentopsRepo) {
    globalForStore.__agentopsRepo = init().catch((err) => {
      globalForStore.__agentopsRepo = undefined;
      throw err;
    });
  }
  return globalForStore.__agentopsRepo;
}
