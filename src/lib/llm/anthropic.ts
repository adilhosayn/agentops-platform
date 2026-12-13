import Anthropic from "@anthropic-ai/sdk";
import { env } from "../env";
import { withRetry } from "./retry";
import { RETRY_DEFAULTS, type ModelLoopInput, type ModelLoopResult } from "./types";

/** Models that accept server side refusal fallbacks and the effort control. */
const SUPPORTS_FALLBACKS = /^claude-(opus-5-5|sonnet-5-5|opus-5|fable-5)/;
const SUPPORTS_EFFORT = /^claude-(opus|sonnet|haiku|fable)-(5|4-[6-9])/;

let client: Anthropic | null = null;
function getClient(): Anthropic {
  // SDK retries are disabled so our own backoff can record every attempt in the run log.
  if (!client) client = new Anthropic({ apiKey: env.anthropicKey, maxRetries: 0, timeout: 60_000 });
  return client;
}

function textOf(content: Anthropic.Beta.Messages.BetaContentBlock[]): string {
  return content
    .filter((b): b is Anthropic.Beta.Messages.BetaTextBlock => b.type === "text")
    .map((b) => b.text)
    .join("")
    .trim();
}

/**
 * Manual tool use loop (rather than the SDK tool runner) because every tool
 * call must pass through server side policy, idempotency and human approval.
 * Temperature is not sent: current Claude models manage sampling themselves.
 */
export async function runAnthropicLoop(input: ModelLoopInput): Promise<ModelLoopResult> {
  const anthropic = getClient();
  const tools: Anthropic.Beta.Messages.BetaTool[] = input.tools.map((t) => ({
    name: t.name,
    description: t.description,
    input_schema: t.inputSchema as Anthropic.Beta.Messages.BetaTool.InputSchema,
    strict: true,
  }));
  const messages: Anthropic.Beta.Messages.BetaMessageParam[] = [{ role: "user", content: input.user }];
  const result: ModelLoopResult = { text: "", inputTokens: 0, outputTokens: 0, attempts: [], refused: false, stopReason: "", servedModel: input.model };
  const maxIterations = input.maxIterations ?? 4;

  for (let iteration = 0; iteration < maxIterations; iteration++) {
    const params: Anthropic.Beta.Messages.MessageCreateParamsNonStreaming = {
      model: input.model,
      max_tokens: 4096,
      system: input.system,
      tools,
      tool_choice: { type: "auto" },
      messages,
    };
    if (SUPPORTS_EFFORT.test(input.model)) params.output_config = { effort: "low" };
    if (SUPPORTS_FALLBACKS.test(input.model)) {
      params.betas = ["server-side-fallback-2026-07-01"];
      params.fallbacks = "default";
    }

    const { value: response, attempts } = await withRetry(() => anthropic.beta.messages.create(params), {
      ...RETRY_DEFAULTS,
      faultRate: input.faultRate,
    });
    result.attempts.push(...attempts);
    result.inputTokens += response.usage.input_tokens;
    result.outputTokens += response.usage.output_tokens;
    result.stopReason = response.stop_reason ?? "unknown";
    result.servedModel = response.model;

    if (response.stop_reason === "refusal") {
      result.refused = true;
      result.text = "I can't help with that request. It falls outside what this support assistant can do.";
      return result;
    }

    const toolUses = response.content.filter((b): b is Anthropic.Beta.Messages.BetaToolUseBlock => b.type === "tool_use");
    if (response.stop_reason !== "tool_use" || toolUses.length === 0) {
      result.text = textOf(response.content);
      return result;
    }

    // Echo the full assistant content back unchanged (thinking blocks included).
    messages.push({ role: "assistant", content: response.content });
    const reasoning = textOf(response.content);
    const toolResults: Anthropic.Beta.Messages.BetaToolResultBlockParam[] = [];
    for (const use of toolUses) {
      const output = await input.onTool(use.name, use.input, reasoning);
      toolResults.push({ type: "tool_result", tool_use_id: use.id, content: output });
    }
    // All results for one assistant turn go back in a single user message.
    messages.push({ role: "user", content: toolResults });
  }

  result.text = result.text || "I was not able to finish this request. A support specialist will follow up.";
  return result;
}
