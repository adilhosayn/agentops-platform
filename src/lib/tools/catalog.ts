import { z } from "zod";
import type { RiskLevel, ToolName, WorkspaceSettings } from "../domain/types";

export const toolArgSchemas = {
  order_lookup: z.object({ order_id: z.string().regex(/^\d{4,6}$/, "order_id must be 4 to 6 digits") }).strict(),
  create_ticket: z
    .object({
      subject: z.string().min(3).max(120),
      description: z.string().min(3).max(2000),
      priority: z.enum(["low", "normal", "high"]),
      customer_email: z.string().email().optional(),
    })
    .strict(),
  issue_refund: z
    .object({
      order_id: z.string().regex(/^\d{4,6}$/),
      amount: z.number().positive().max(100000),
      reason: z.string().min(3).max(500),
    })
    .strict(),
  account_change: z
    .object({
      customer_email: z.string().email(),
      field: z.enum(["email", "shipping_address", "name"]),
      new_value: z.string().min(2).max(300),
    })
    .strict(),
} satisfies Record<ToolName, z.ZodType>;

export interface ToolDefinition {
  name: ToolName;
  title: string;
  description: string;
  baseRisk: RiskLevel;
  alwaysRequiresApproval: boolean;
  /** JSON schema sent to model providers for tool calling. */
  inputSchema: Record<string, unknown>;
}

export const TOOLS: ToolDefinition[] = [
  {
    name: "order_lookup",
    title: "Order lookup",
    description: "Look up the status, items, carrier and tracking number for an order by its numeric order id. Read only.",
    baseRisk: "low",
    alwaysRequiresApproval: false,
    inputSchema: {
      type: "object",
      properties: { order_id: { type: "string", description: "Numeric order id, e.g. 1042" } },
      required: ["order_id"],
      additionalProperties: false,
    },
  },
  {
    name: "create_ticket",
    title: "Create support ticket",
    description: "Create a support ticket so a human specialist follows up. Use when the customer needs help the knowledge base cannot provide.",
    baseRisk: "low",
    alwaysRequiresApproval: false,
    inputSchema: {
      type: "object",
      properties: {
        subject: { type: "string" },
        description: { type: "string" },
        priority: { type: "string", enum: ["low", "normal", "high"] },
        customer_email: { type: "string" },
      },
      required: ["subject", "description", "priority"],
      additionalProperties: false,
    },
  },
  {
    name: "issue_refund",
    title: "Issue refund",
    description: "Propose a refund for an order. Never executes directly: a human must approve it first. Only propose when policy allows it.",
    baseRisk: "medium",
    alwaysRequiresApproval: true,
    inputSchema: {
      type: "object",
      properties: {
        order_id: { type: "string" },
        amount: { type: "number", description: "Refund amount in USD" },
        reason: { type: "string" },
      },
      required: ["order_id", "amount", "reason"],
      additionalProperties: false,
    },
  },
  {
    name: "account_change",
    title: "Account change",
    description: "Propose a change to a customer's account (email, shipping address or name). Requires human approval before it executes.",
    baseRisk: "medium",
    alwaysRequiresApproval: true,
    inputSchema: {
      type: "object",
      properties: {
        customer_email: { type: "string" },
        field: { type: "string", enum: ["email", "shipping_address", "name"] },
        new_value: { type: "string" },
      },
      required: ["customer_email", "field", "new_value"],
      additionalProperties: false,
    },
  },
];

export function getTool(name: string): ToolDefinition | undefined {
  return TOOLS.find((t) => t.name === name);
}

export interface PolicyDecision {
  requiresApproval: boolean;
  risk: RiskLevel;
  /** Set when policy forbids the action entirely; it must not be queued. */
  blockedReason?: string;
}

/** Server side policy. The model never decides whether approval is needed. */
export function evaluatePolicy(tool: ToolName, args: Record<string, unknown>, settings: WorkspaceSettings): PolicyDecision {
  switch (tool) {
    case "order_lookup":
      return { requiresApproval: false, risk: "low" };
    case "create_ticket":
      return {
        requiresApproval: settings.approvalRules.requireApprovalForTickets,
        risk: args.priority === "high" ? "medium" : "low",
      };
    case "issue_refund": {
      const amount = Number(args.amount);
      if (amount > settings.approvalRules.maxRefundUsd) {
        return { requiresApproval: true, risk: "high", blockedReason: `Refund of $${amount.toFixed(2)} exceeds the policy maximum of $${settings.approvalRules.maxRefundUsd}` };
      }
      return { requiresApproval: true, risk: amount >= settings.approvalRules.highRiskRefundUsd ? "high" : "medium" };
    }
    case "account_change":
      return { requiresApproval: true, risk: args.field === "email" ? "high" : "medium" };
  }
}

export type ParsedArgs = { ok: true; args: Record<string, unknown> } | { ok: false; error: string };

export function validateToolArgs(tool: ToolName, args: unknown): ParsedArgs {
  const parsed = toolArgSchemas[tool].safeParse(args);
  if (!parsed.success) return { ok: false, error: parsed.error.issues.map((i) => `${i.path.join(".") || "args"}: ${i.message}`).join("; ") };
  return { ok: true, args: parsed.data as Record<string, unknown> };
}
