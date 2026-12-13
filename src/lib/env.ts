/**
 * Server side environment access. Secrets are only read here and never
 * returned to the client; the client only ever sees booleans.
 */
function read(name: string): string | undefined {
  const value = process.env[name];
  return value && value.trim().length > 0 ? value.trim() : undefined;
}

export const env = {
  get anthropicKey() {
    return read("ANTHROPIC_API_KEY");
  },
  get openaiKey() {
    return read("OPENAI_API_KEY");
  },
  get anthropicModel() {
    return read("ANTHROPIC_MODEL") ?? "claude-opus-5-5";
  },
  get openaiModel() {
    return read("OPENAI_MODEL") ?? "gpt-4.1-mini";
  },
  get openaiEmbeddingModel() {
    return read("OPENAI_EMBEDDING_MODEL") ?? "text-embedding-3-small";
  },
  get supabaseUrl() {
    return read("SUPABASE_URL");
  },
  get supabaseServiceKey() {
    return read("SUPABASE_SERVICE_ROLE_KEY");
  },
  get workspaceId() {
    return read("WORKSPACE_ID") ?? "demo-workspace";
  },
  get allowSeed() {
    return read("ALLOW_SEED") === "true";
  },
  get useSupabase() {
    return Boolean(this.supabaseUrl && this.supabaseServiceKey);
  },
};
