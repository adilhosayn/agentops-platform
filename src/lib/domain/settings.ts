import type { WorkspaceSettings } from "./types";

export function defaultSettings(): WorkspaceSettings {
  return {
    provider: "auto",
    anthropicModel: process.env.ANTHROPIC_MODEL || "claude-opus-5-5",
    openaiModel: process.env.OPENAI_MODEL || "gpt-4.1-mini",
    temperature: 0.2,
    retrievalTopK: 4,
    minRelevance: 0.3,
    approvalRules: {
      requireApprovalForTickets: false,
      highRiskRefundUsd: 100,
      maxRefundUsd: 500,
    },
    costLimits: {
      maxCostPerRunUsd: 0.05,
      dailyBudgetUsd: 5,
    },
    faultInjectionRate: 0,
    updatedAt: new Date(0).toISOString(),
  };
}
