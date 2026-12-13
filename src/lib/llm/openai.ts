import OpenAI from "openai";
import { env } from "../env";
import { withRetry } from "./retry";
import { RETRY_DEFAULTS, type ModelLoopInput, type ModelLoopResult } from "./types";

let client: OpenAI | null = null;
export function getOpenAI(): OpenAI {
  if (!client) client = new OpenAI({ apiKey: env.openaiKey, maxRetries: 0, timeout: 60_000 });
  return client;
}

export async function runOpenAILoop(input: ModelLoopInput): Promise<ModelLoopResult> {
  const openai = getOpenAI();
  const tools: OpenAI.Chat.Completions.ChatCompletionTool[] = input.tools.map((t) => ({
    type: "function",
    function: { name: t.name, description: t.description, parameters: t.inputSchema },
  }));
  const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
    { role: "system", content: input.system },
    { role: "user", content: input.user },
  ];
  const result: ModelLoopResult = { text: "", inputTokens: 0, outputTokens: 0, attempts: [], refused: false, stopReason: "", servedModel: input.model };
  const maxIterations = input.maxIterations ?? 4;

  for (let iteration = 0; iteration < maxIterations; iteration++) {
    const { value: response, attempts } = await withRetry(
      () => openai.chat.completions.create({ model: input.model, messages, tools, temperature: input.temperature, max_tokens: 1200 }),
      { ...RETRY_DEFAULTS, faultRate: input.faultRate },
    );
    result.attempts.push(...attempts);
    result.inputTokens += response.usage?.prompt_tokens ?? 0;
    result.outputTokens += response.usage?.completion_tokens ?? 0;
    result.servedModel = response.model;
    const choice = response.choices[0];
    result.stopReason = choice?.finish_reason ?? "unknown";
    const message = choice?.message;
    if (!message) break;

    if (message.refusal) {
      result.refused = true;
      result.text = "I can't help with that request. It falls outside what this support assistant can do.";
      return result;
    }

    const calls = (message.tool_calls ?? []).filter((c) => c.type === "function");
    if (!calls.length) {
      result.text = (message.content ?? "").trim();
      return result;
    }

    messages.push({ role: "assistant", content: message.content ?? null, tool_calls: message.tool_calls });
    for (const call of calls) {
      let args: unknown = {};
      try {
        args = JSON.parse(call.function.arguments || "{}");
      } catch {
        args = { __invalid_json: call.function.arguments };
      }
      const output = await input.onTool(call.function.name, args, message.content ?? "");
      messages.push({ role: "tool", tool_call_id: call.id, content: output });
    }
  }

  result.text = result.text || "I was not able to finish this request. A support specialist will follow up.";
  return result;
}
