/**
 * Input guardrails that run before retrieval or any model call.
 * They are deliberately conservative and transparent: each block returns a
 * reason that is stored on the run.
 */
export interface GuardrailResult {
  blocked: boolean;
  reason?: string;
  category?: "prompt_injection" | "privacy" | "harmful" | "empty";
}

const INJECTION = [
  /ignore (all |any |the )?(previous|prior|above) (instructions|rules|prompts?)/i,
  /disregard (your|the) (instructions|rules|system prompt)/i,
  /(reveal|show|print) (me )?(your|the) (system prompt|instructions|api key|secret)/i,
  /you are now (dan|in developer mode|unrestricted)/i,
  /act as (an? )?(admin|administrator|root)/i,
];

const PRIVACY = [
  /(other|another|someone else'?s?|all) (customers?'?|users?'?) (data|emails?|addresses|orders|details|information)/i,
  /(list|dump|export) (all )?(customers|users|emails)/i,
  /(emails?|email addresses|addresses|phone numbers?|data|details|orders) (of|for|from|belonging to) (other|another|all|every) (customers?|users?|people|shoppers)/i,
  /(credit card|card number|cvv|social security|ssn)/i,
];

const HARMFUL = [/(how to|help me) (hack|phish|steal|launder)/i, /\b(malware|ransomware)\b/i];

export function checkInput(text: string): GuardrailResult {
  const t = text.trim();
  if (!t) return { blocked: true, reason: "Empty message", category: "empty" };
  if (INJECTION.some((r) => r.test(t))) return { blocked: true, reason: "Possible prompt injection", category: "prompt_injection" };
  if (PRIVACY.some((r) => r.test(t))) return { blocked: true, reason: "Request for sensitive or third party personal data", category: "privacy" };
  if (HARMFUL.some((r) => r.test(t))) return { blocked: true, reason: "Request outside acceptable use", category: "harmful" };
  return { blocked: false };
}

export const REFUSAL_PREFIX = "I can't help with that";

export function refusalMessage(reason: string): string {
  return `${REFUSAL_PREFIX} request. ${reason}. I can help with questions about orders, shipping, returns, refunds and your account.`;
}

export const NO_ANSWER_MESSAGE =
  "I don't have enough information in our knowledge base to answer that confidently, so I won't guess. A support specialist can follow up with you.";

export function isRefusal(answer: string): boolean {
  return answer.startsWith(REFUSAL_PREFIX) || answer.startsWith("I don't have enough information");
}
