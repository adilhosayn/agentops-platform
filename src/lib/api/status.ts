import type { BackendStatus, WorkspaceSettings } from "../domain/types";
import { env } from "../env";

export function backendStatus(settings: WorkspaceSettings): BackendStatus {
  const providers = { anthropic: Boolean(env.anthropicKey), openai: Boolean(env.openaiKey) };
  let activeMode: BackendStatus["activeMode"] = "local";
  if (settings.provider === "anthropic" && providers.anthropic) activeMode = "anthropic";
  else if (settings.provider === "openai" && providers.openai) activeMode = "openai";
  else if (settings.provider === "auto") activeMode = providers.anthropic ? "anthropic" : providers.openai ? "openai" : "local";
  const activeModel = activeMode === "anthropic" ? settings.anthropicModel : activeMode === "openai" ? settings.openaiModel : "local-extractive";
  return {
    dataBackend: env.useSupabase ? "supabase" : "demo",
    providers,
    activeMode,
    activeModel,
    embeddings: providers.openai ? "vector" : "lexical",
    demo: !env.useSupabase,
  };
}
