import type { ToolName } from "../domain/types";

/**
 * Rule based tool planner used in local mode (no model key). With a real
 * model, the model proposes tools through native tool calling instead and
 * this planner is not used. Either way, server side policy decides approval.
 */
export interface PlannedTool {
  tool: ToolName;
  args: Record<string, unknown>;
  reasoning: string;
  /** Refund amount may depend on the order lookup result. */
  dependsOnOrder?: boolean;
}

export interface Intents {
  orderId: string | null;
  wantsStatus: boolean;
  wantsRefund: boolean;
  refundAmount: number | null;
  accountChange: { field: "email" | "shipping_address" | "name"; value: string } | null;
  wantsHuman: boolean;
}

export function detectIntents(text: string): Intents {
  const t = text.toLowerCase();
  const orderMatch = text.match(/(?:order|#)\s*(?:number|no\.?|id)?\s*#?\s*(\d{4,6})\b/i);
  const amountMatch = text.match(/\$\s?(\d+(?:\.\d{1,2})?)/);
  let accountChange: Intents["accountChange"] = null;
  const change = text.match(/(?:change|update|set)\s+(?:my\s+)?(email(?: address)?|shipping address|address|name)\s+(?:to|as)\s+(.+?)(?:[.?!]\s|[.?!]?$)/i);
  if (change) {
    const rawField = change[1].toLowerCase();
    const field = rawField.startsWith("email") ? "email" : rawField === "name" ? "name" : "shipping_address";
    accountChange = { field, value: change[2].trim().replace(/[.?!]$/, "") };
  }
  return {
    orderId: orderMatch ? orderMatch[1] : null,
    wantsStatus: /(where|status|track|tracking|shipped|arriv|deliver|late|delay|eta|check)/.test(t),
    wantsRefund: /(refund|money back|reimburse|charge back|chargeback)/.test(t),
    refundAmount: amountMatch ? Number(amountMatch[1]) : null,
    accountChange,
    wantsHuman: /(human|real person|representative|speak to|talk to (a|an|someone)|complain|complaint|escalat|manager)/.test(t),
  };
}

export function planTools(text: string, customerEmail: string | null): PlannedTool[] {
  const intents = detectIntents(text);
  const plan: PlannedTool[] = [];
  if (intents.orderId && (intents.wantsStatus || intents.wantsRefund)) {
    plan.push({ tool: "order_lookup", args: { order_id: intents.orderId }, reasoning: `Customer referenced order ${intents.orderId}; look it up before answering.` });
  }
  if (intents.orderId && intents.wantsRefund) {
    plan.push({
      tool: "issue_refund",
      args: { order_id: intents.orderId, amount: intents.refundAmount ?? -1, reason: text.slice(0, 300) },
      reasoning: "Customer asked for a refund. Refunds always need human approval under policy.",
      dependsOnOrder: intents.refundAmount === null,
    });
  }
  if (intents.accountChange && customerEmail) {
    plan.push({
      tool: "account_change",
      args: { customer_email: customerEmail, field: intents.accountChange.field, new_value: intents.accountChange.value },
      reasoning: `Customer asked to change their ${intents.accountChange.field.replace("_", " ")}. Account changes need human approval.`,
    });
  }
  if (intents.wantsHuman) {
    plan.push({
      tool: "create_ticket",
      args: { subject: "Customer asked for a human", description: text.slice(0, 1000), priority: "normal", ...(customerEmail ? { customer_email: customerEmail } : {}) },
      reasoning: "Customer asked to speak with a person.",
    });
  }
  return plan;
}
