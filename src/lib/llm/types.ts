import type { RetryAttempt } from "../domain/types";

export interface ToolSpec {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

/** Called for every tool the model requests. Returns the text fed back to the model. */
export type ToolHandler = (name: string, input: unknown, reasoning: string) => Promise<string>;

export interface ModelLoopInput {
  model: string;
  system: string;
  user: string;
  tools: ToolSpec[];
  temperature: number;
  onTool: ToolHandler;
  faultRate: number;
  maxIterations?: number;
}

export interface ModelLoopResult {
  text: string;
  inputTokens: number;
  outputTokens: number;
  attempts: RetryAttempt[];
  refused: boolean;
  stopReason: string;
  servedModel: string;
}

export const RETRY_DEFAULTS = { maxAttempts: 3, baseDelayMs: 400, maxDelayMs: 4000 };
