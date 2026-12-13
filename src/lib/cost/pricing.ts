import type { ProviderId } from "../domain/types";

/**
 * List prices in USD per one million tokens. Keep this table in sync with the
 * providers' published pricing pages; it is the only place prices live.
 */
export interface ModelPrice {
  provider: ProviderId;
  inputPerMTok: number;
  outputPerMTok: number;
}

export const MODEL_PRICES: Record<string, ModelPrice> = {
  "claude-opus-5-5": { provider: "anthropic", inputPerMTok: 4, outputPerMTok: 20 },
  "claude-sonnet-5-5": { provider: "anthropic", inputPerMTok: 2, outputPerMTok: 10 },
  "claude-haiku-5-5": { provider: "anthropic", inputPerMTok: 0.1, outputPerMTok: 0.5 },
  "gpt-4.1": { provider: "openai", inputPerMTok: 2, outputPerMTok: 8 },
  "gpt-4.1-mini": { provider: "openai", inputPerMTok: 0.4, outputPerMTok: 1.6 },
  "gpt-4o-mini": { provider: "openai", inputPerMTok: 0.15, outputPerMTok: 0.6 },
  "text-embedding-3-small": { provider: "openai", inputPerMTok: 0.02, outputPerMTok: 0 },
  "local-extractive": { provider: "local", inputPerMTok: 0, outputPerMTok: 0 },
};

/** Conservative fallback for unknown model names so cost is never silently zero. */
export const UNKNOWN_MODEL_PRICE: ModelPrice = { provider: "anthropic", inputPerMTok: 5, outputPerMTok: 25 };

export function priceFor(model: string): ModelPrice {
  return MODEL_PRICES[model] ?? UNKNOWN_MODEL_PRICE;
}

/** Cost in USD, rounded to 1e-6 to avoid floating point noise in totals. */
export function calculateCost(model: string, inputTokens: number, outputTokens: number): number {
  if (!Number.isFinite(inputTokens) || !Number.isFinite(outputTokens) || inputTokens < 0 || outputTokens < 0) {
    throw new Error("token counts must be non negative finite numbers");
  }
  const p = priceFor(model);
  const cost = (inputTokens * p.inputPerMTok + outputTokens * p.outputPerMTok) / 1_000_000;
  return Math.round(cost * 1e6) / 1e6;
}

export function sumCosts(values: number[]): number {
  return Math.round(values.reduce((s, v) => s + v, 0) * 1e6) / 1e6;
}

export function formatUsd(value: number): string {
  if (value === 0) return "$0.00";
  if (value < 0.01) return `$${value.toFixed(4)}`;
  return `$${value.toFixed(2)}`;
}
