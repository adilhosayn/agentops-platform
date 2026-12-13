import { describe, expect, it } from "vitest";
import { UNKNOWN_MODEL_PRICE, calculateCost, formatUsd, priceFor, sumCosts } from "@/lib/cost/pricing";
import { resolveProvider } from "@/lib/agent/agent";
import { defaultSettings } from "@/lib/domain/settings";

describe("calculateCost", () => {
  it("prices input and output tokens per million", () => {
    expect(calculateCost("claude-opus-5-5", 1_000_000, 0)).toBe(4);
    expect(calculateCost("claude-opus-5-5", 0, 1_000_000)).toBe(20);
    expect(calculateCost("claude-haiku-5-5", 2000, 500)).toBeCloseTo(0.00045, 8);
    expect(calculateCost("gpt-4.1-mini", 1000, 1000)).toBeCloseTo(0.002, 8);
  });

  it("is zero for local mode", () => {
    expect(calculateCost("local-extractive", 5000, 500)).toBe(0);
  });

  it("uses a conservative default for unknown models", () => {
    expect(priceFor("mystery-model")).toBe(UNKNOWN_MODEL_PRICE);
    expect(calculateCost("mystery-model", 1_000_000, 0)).toBe(UNKNOWN_MODEL_PRICE.inputPerMTok);
  });

  it("rejects invalid token counts", () => {
    expect(() => calculateCost("claude-opus-5-5", -1, 0)).toThrow();
    expect(() => calculateCost("claude-opus-5-5", Number.NaN, 0)).toThrow();
  });

  it("sums without floating point drift", () => {
    expect(sumCosts([0.1, 0.2])).toBe(0.3);
    expect(formatUsd(0)).toBe("$0.00");
    expect(formatUsd(0.00123)).toBe("$0.0012");
    expect(formatUsd(1.5)).toBe("$1.50");
  });
});

describe("cost limits in provider resolution", () => {
  it("falls back to local without keys", () => {
    const prev = { a: process.env.ANTHROPIC_API_KEY, o: process.env.OPENAI_API_KEY };
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.OPENAI_API_KEY;
    expect(resolveProvider(defaultSettings(), 0, 1000).mode).toBe("local");
    process.env.ANTHROPIC_API_KEY = prev.a ?? "";
    process.env.OPENAI_API_KEY = prev.o ?? "";
  });

  it("enforces daily budget and per run limit when a key exists", () => {
    const prev = process.env.ANTHROPIC_API_KEY;
    process.env.ANTHROPIC_API_KEY = "test-key-not-used";
    const s = defaultSettings();
    expect(resolveProvider(s, 0, 1000).mode).toBe("anthropic");
    const overBudget = resolveProvider(s, s.costLimits.dailyBudgetUsd, 1000);
    expect(overBudget.mode).toBe("local");
    expect(overBudget.notes[0]).toMatch(/Daily budget/);
    const tooBig = resolveProvider({ ...s, costLimits: { ...s.costLimits, maxCostPerRunUsd: 0.001 } }, 0, 50_000);
    expect(tooBig.mode).toBe("local");
    expect(tooBig.notes[0]).toMatch(/per run limit/);
    process.env.ANTHROPIC_API_KEY = prev ?? "";
  });
});
