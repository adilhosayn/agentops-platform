import { describe, expect, it, vi } from "vitest";
import { ConcurrentExecutionError, deriveIdempotencyKey, executeIdempotent } from "@/lib/tools/idempotency";
import { MemoryStore } from "@/lib/store/memoryStore";
import { canonicalJson } from "@/lib/ids";
import { runAgent } from "@/lib/agent/agent";
import { DEMO_CUSTOMERS, demoOrders } from "@/lib/seed/fixtures";

describe("deriveIdempotencyKey", () => {
  it("is stable regardless of argument key order", () => {
    const a = deriveIdempotencyKey("run_1", "issue_refund", { order_id: "1", amount: 5 });
    const b = deriveIdempotencyKey("run_1", "issue_refund", { amount: 5, order_id: "1" });
    expect(a).toBe(b);
    expect(canonicalJson({ b: 1, a: [2, { d: 1, c: 2 }] })).toBe('{"a":[2,{"c":2,"d":1}],"b":1}');
  });

  it("differs by scope, tool and arguments", () => {
    const base = deriveIdempotencyKey("run_1", "issue_refund", { order_id: "1", amount: 5 });
    expect(deriveIdempotencyKey("run_2", "issue_refund", { order_id: "1", amount: 5 })).not.toBe(base);
    expect(deriveIdempotencyKey("run_1", "issue_refund", { order_id: "1", amount: 6 })).not.toBe(base);
    expect(deriveIdempotencyKey("run_1", "create_ticket", { order_id: "1", amount: 5 })).not.toBe(base);
  });
});

describe("executeIdempotent", () => {
  it("runs the action once and returns the stored result on retry", async () => {
    const repo = new MemoryStore(null);
    const fn = vi.fn(async () => ({ refund_id: "r1" }));
    const first = await executeIdempotent(repo, "k1", "issue_refund", {}, fn);
    const second = await executeIdempotent(repo, "k1", "issue_refund", {}, fn);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(first.deduplicated).toBe(false);
    expect(second.deduplicated).toBe(true);
    expect(second.result).toEqual({ refund_id: "r1" });
  });

  it("rejects concurrent execution of the same key", async () => {
    const repo = new MemoryStore(null);
    let release!: () => void;
    const slow = () => new Promise<string>((resolve) => (release = () => resolve("done")));
    const inFlight = executeIdempotent(repo, "k2", "create_ticket", {}, slow);
    await expect(executeIdempotent(repo, "k2", "create_ticket", {}, async () => "again")).rejects.toThrow(ConcurrentExecutionError);
    release();
    expect((await inFlight).result).toBe("done");
  });

  it("allows a retry after failure and counts attempts", async () => {
    const repo = new MemoryStore(null);
    await expect(executeIdempotent(repo, "k3", "create_ticket", {}, async () => { throw new Error("boom"); })).rejects.toThrow("boom");
    expect((await repo.getLedger("k3"))!.status).toBe("failed");
    const ok = await executeIdempotent(repo, "k3", "create_ticket", {}, async () => "ok");
    expect(ok.result).toBe("ok");
    expect(ok.entry.attempts).toBe(2);
  });

  it("defers to the winner when the claim is lost", async () => {
    const repo = new MemoryStore(null);
    const port = {
      getLedger: vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce({ idempotencyKey: "k4", tool: "create_ticket", args: {}, status: "succeeded", result: "winner", createdAt: "", attempts: 1 }),
      claimLedger: vi.fn().mockResolvedValue(false),
      updateLedger: repo.updateLedger.bind(repo),
    };
    const fn = vi.fn();
    const out = await executeIdempotent(port, "k4", "create_ticket", {}, fn);
    expect(fn).not.toHaveBeenCalled();
    expect(out.result).toBe("winner");
  });
});

describe("agent request idempotency", () => {
  it("a retried chat request with the same key does not create a second ticket", async () => {
    const repo = new MemoryStore(null);
    await repo.loadFixtures(demoOrders(), DEMO_CUSTOMERS);
    const req = { question: "I want to talk to a human please", requestKey: "client-req-1", forceProvider: "local" as const };
    await runAgent(repo, req);
    const second = await runAgent(repo, req);
    expect((await repo.listTickets()).length).toBe(1);
    expect(second.run.toolCalls[0].status).toBe("deduplicated");
  });
});
