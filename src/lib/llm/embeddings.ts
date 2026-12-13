import type { RetryAttempt } from "../domain/types";
import { env } from "../env";
import { getOpenAI } from "./openai";
import { withRetry } from "./retry";
import { RETRY_DEFAULTS } from "./types";

export function embeddingsAvailable(): boolean {
  return Boolean(env.openaiKey);
}

export interface EmbeddingResult {
  vectors: number[][];
  tokens: number;
  model: string;
  attempts: RetryAttempt[];
}

/** Real embeddings via OpenAI. Callers must check embeddingsAvailable() first. */
export async function embedTexts(texts: string[]): Promise<EmbeddingResult> {
  const model = env.openaiEmbeddingModel;
  const { value, attempts } = await withRetry(() => getOpenAI().embeddings.create({ model, input: texts }), RETRY_DEFAULTS);
  return {
    vectors: value.data.sort((a, b) => a.index - b.index).map((d) => d.embedding as number[]),
    tokens: value.usage?.total_tokens ?? 0,
    model,
    attempts,
  };
}
