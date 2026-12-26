import { describe, expect, it } from "vitest";
import { settingsSchema } from "@/lib/domain/schemas";
import { defaultSettings } from "@/lib/domain/settings";

function input(highRiskRefundUsd: number, maxRefundUsd: number) {
  const { updatedAt: _updatedAt, ...settings } = defaultSettings();
  return { ...settings, approvalRules: { ...settings.approvalRules, highRiskRefundUsd, maxRefundUsd } };
}

describe("settingsSchema refund thresholds", () => {
  it("accepts the default settings", () => {
    expect(settingsSchema.safeParse(input(100, 500)).success).toBe(true);
  });

  it("accepts a high risk threshold equal to the maximum", () => {
    expect(settingsSchema.safeParse(input(500, 500)).success).toBe(true);
  });

  it("rejects a high risk threshold above the maximum refund", () => {
    // Otherwise refunds between the two values would be labeled medium risk
    // and the high risk tier could never be reached.
    const result = settingsSchema.safeParse(input(600, 500));
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].path).toEqual(["approvalRules", "highRiskRefundUsd"]);
    }
  });
});
