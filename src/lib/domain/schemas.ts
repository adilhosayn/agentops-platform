import { z } from "zod";

/** Server side validation for every API input. */

export const MAX_DOCUMENT_CHARS = 200_000;

export const createDocumentSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(200),
  content: z.string().trim().min(20, "Content must be at least 20 characters").max(MAX_DOCUMENT_CHARS, "Document is too large"),
  source: z.enum(["paste", "upload"]),
  filename: z
    .string()
    .regex(/\.(md|markdown|txt)$/i, "Only .txt and .md files are supported")
    .optional(),
});

export const chatSchema = z.object({
  question: z.string().trim().min(1, "Question is required").max(2000),
  customerEmail: z.string().trim().email().optional().or(z.literal("").transform(() => undefined)),
});

export const decisionSchema = z.object({
  decision: z.enum(["approve", "reject"]),
  note: z.string().trim().max(500).optional(),
  reviewer: z.string().trim().min(1).max(120).optional(),
});

export const settingsSchema = z.object({
  provider: z.enum(["auto", "local", "anthropic", "openai"]),
  anthropicModel: z.string().trim().min(1).max(100).regex(/^[a-z0-9.\-]+$/i),
  openaiModel: z.string().trim().min(1).max(100).regex(/^[a-z0-9.\-]+$/i),
  temperature: z.number().min(0).max(1),
  retrievalTopK: z.number().int().min(1).max(10),
  minRelevance: z.number().min(0).max(1),
  approvalRules: z
    .object({
      requireApprovalForTickets: z.boolean(),
      highRiskRefundUsd: z.number().min(0).max(100000),
      maxRefundUsd: z.number().min(0).max(100000),
    })
    .refine((rules) => rules.highRiskRefundUsd <= rules.maxRefundUsd, {
      path: ["highRiskRefundUsd"],
      message: "High risk refund threshold cannot be above the maximum refund",
    }),
  costLimits: z.object({
    maxCostPerRunUsd: z.number().min(0).max(10),
    dailyBudgetUsd: z.number().min(0).max(10000),
  }),
  faultInjectionRate: z.number().min(0).max(0.9),
});

export const searchSchema = z.object({ q: z.string().trim().min(1).max(500) });
