import { beforeEach, describe, expect, it } from "vitest";
import { InvalidTransitionError, canExecute, canTransition, isTerminal, nextStatus } from "@/lib/approvals/stateMachine";
import { decideApproval } from "@/lib/approvals/service";
import { runAgent } from "@/lib/agent/agent";
import { MemoryStore } from "@/lib/store/memoryStore";
import { DEMO_CUSTOMERS, demoOrders } from "@/lib/seed/fixtures";
import { defaultSettings } from "@/lib/domain/settings";

describe("approval state machine", () => {
  it("allows the happy path", () => {
    expect(nextStatus("pending", "approve")).toBe("approved");
    expect(nextStatus("approved", "execution_succeeded")).toBe("executed");
  });

  it("allows rejection from pending only paths", () => {
    expect(nextStatus("pending", "reject")).toBe("rejected");
    expect(canTransition("approved", "reject")).toBe(false);
    expect(canTransition("executed", "reject")).toBe(false);
  });

  it("allows retry after a failed execution", () => {
    expect(nextStatus("approved", "execution_failed")).toBe("failed");
    expect(nextStatus("failed", "retry")).toBe("approved");
  });

  it("treats rejected and executed as terminal", () => {
    expect(isTerminal("rejected")).toBe(true);
    expect(isTerminal("executed")).toBe(true);
    expect(isTerminal("pending")).toBe(false);
    expect(() => nextStatus("rejected", "approve")).toThrow(InvalidTransitionError);
    expect(() => nextStatus("executed", "approve")).toThrow(InvalidTransitionError);
  });

  it("only approved can execute", () => {
    for (const s of ["pending", "rejected", "executed", "failed"] as const) expect(canExecute(s)).toBe(false);
    expect(canExecute("approved")).toBe(true);
  });
});

describe("approval service", () => {
  let repo: MemoryStore;
  beforeEach(async () => {
    repo = new MemoryStore(null);
    await repo.loadFixtures(demoOrders(), DEMO_CUSTOMERS);
    await repo.saveSettings(defaultSettings());
  });

  const proposeRefund = async () => {
    const { run, approvals } = await runAgent(repo, { question: "Please refund $50 on order 1043", customerEmail: "sam.patel@example.com", forceProvider: "local" });
    expect(run.status).toBe("pending_approval");
    expect(approvals).toHaveLength(1);
    return approvals[0];
  };

  it("creates a pending approval and does not execute the refund", async () => {
    const approval = await proposeRefund();
    expect(approval.status).toBe("pending");
    expect(approval.risk).toBe("medium");
    expect((await repo.getOrder("1043"))!.refundedAmount).toBe(0);
    expect(await repo.getLedger(approval.idempotencyKey)).toBeNull();
  });

  it("executes exactly once on approve, even when approved twice", async () => {
    const approval = await proposeRefund();
    const done = await decideApproval(repo, approval.id, { decision: "approve", actor: "tester" });
    expect(done.status).toBe("executed");
    await expect(decideApproval(repo, approval.id, { decision: "approve", actor: "tester" })).rejects.toThrow(InvalidTransitionError);
    expect((await repo.getOrder("1043"))!.refundedAmount).toBe(50);
    const run = await repo.getRun(approval.runId);
    expect(run!.status).toBe("resolved");
    expect(run!.toolCalls.find((t) => t.tool === "issue_refund")!.status).toBe("executed");
  });

  it("never executes a rejected action", async () => {
    const approval = await proposeRefund();
    const rejected = await decideApproval(repo, approval.id, { decision: "reject", actor: "tester", note: "Outside policy" });
    expect(rejected.status).toBe("rejected");
    await expect(decideApproval(repo, approval.id, { decision: "approve", actor: "tester" })).rejects.toThrow(InvalidTransitionError);
    expect((await repo.getOrder("1043"))!.refundedAmount).toBe(0);
    expect(await repo.getLedger(approval.idempotencyKey)).toBeNull();
  });

  it("blocks refunds above the policy maximum without queuing them", async () => {
    const { approvals, run } = await runAgent(repo, { question: "Refund order 1047 in full", customerEmail: "sam.patel@example.com", forceProvider: "local" });
    expect(approvals).toHaveLength(0);
    expect(run.toolCalls.find((t) => t.tool === "issue_refund")!.status).toBe("rejected");
  });

  it("tells the customer when an order has nothing left to refund", async () => {
    const order = (await repo.getOrder("1046"))!;
    await repo.updateOrder({ ...order, refundedAmount: order.total });
    const { run, approvals } = await runAgent(repo, { question: "Refund order 1046 please", forceProvider: "local" });
    expect(approvals).toHaveLength(0);
    expect(run.output).toMatch(/already been fully refunded/);
  });

  it("marks failed execution and allows a retry", async () => {
    const approval = await proposeRefund();
    // Simulate the order disappearing from the system of record.
    await repo.loadFixtures([], DEMO_CUSTOMERS);
    const failed = await decideApproval(repo, approval.id, { decision: "approve", actor: "tester" });
    expect(failed.status).toBe("failed");
    await repo.loadFixtures(demoOrders(), DEMO_CUSTOMERS);
    const retried = await decideApproval(repo, approval.id, { decision: "approve", actor: "tester" });
    expect(retried.status).toBe("executed");
    expect((await repo.getOrder("1043"))!.refundedAmount).toBe(50);
  });
});
