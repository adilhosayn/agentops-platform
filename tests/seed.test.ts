import { describe, expect, it } from "vitest";
import { MemoryStore } from "@/lib/store/memoryStore";
import { seedDemoWorkspace } from "@/lib/seed/seed";

describe("demo seed", () => {
  it("builds a fully labeled demo workspace through the real local pipeline", async () => {
    const repo = new MemoryStore(null);
    await seedDemoWorkspace(repo);
    const [docs, runs, approvals, evals] = await Promise.all([repo.listDocuments(), repo.listRuns(), repo.listApprovals(), repo.listEvalRuns()]);
    expect(docs.length).toBe(6);
    expect(docs.every((d) => d.isDemo)).toBe(true);
    expect(runs.every((r) => r.isDemo && r.mode === "local" && r.costUsd === 0)).toBe(true);
    expect(new Set(approvals.map((a) => a.status))).toEqual(new Set(["pending", "executed", "rejected"]));
    expect(evals).toHaveLength(3);
    expect(evals[2].summary.overall).toBeGreaterThan(evals[0].summary.overall);
  }, 30_000);
});
