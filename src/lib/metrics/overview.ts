import type { AgentRun, ApprovalRequest, EvalRun } from "../domain/types";
import { sumCosts } from "../cost/pricing";

export interface DailyPoint {
  date: string;
  runs: number;
  resolved: number;
  escalated: number;
  refused: number;
  costUsd: number;
  projectedCostUsd: number;
  avgLatencyMs: number;
  avgConfidence: number;
}

export interface Overview {
  totalRuns: number;
  resolutionRate: number;
  avgLatencyMs: number;
  p95LatencyMs: number;
  costUsd: number;
  projectedCostUsd: number;
  totalTokens: number;
  pendingApprovals: number;
  qualityScore: number | null;
  avgConfidence: number;
  retriedRuns: number;
  statusCounts: Record<string, number>;
  modeCounts: Record<string, number>;
  daily: DailyPoint[];
  evalTrend: { date: string; label: string; overall: number; correctness: number; citationQuality: number; refusalSafety: number }[];
}

const round = (v: number, d = 3) => Math.round(v * 10 ** d) / 10 ** d;

export function percentile(values: number[], p: number): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
}

export function computeOverview(allRuns: AgentRun[], approvals: ApprovalRequest[], evals: EvalRun[], days = 14, now = new Date()): Overview {
  const runs = allRuns.filter((r) => r.kind === "chat");
  const resolved = runs.filter((r) => r.status === "resolved").length;
  const statusCounts: Record<string, number> = {};
  const modeCounts: Record<string, number> = {};
  for (const r of runs) {
    statusCounts[r.status] = (statusCounts[r.status] ?? 0) + 1;
    modeCounts[r.mode] = (modeCounts[r.mode] ?? 0) + 1;
  }

  const daily: DailyPoint[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const date = new Date(now.getTime() - i * 86_400_000).toISOString().slice(0, 10);
    const dayRuns = runs.filter((r) => r.createdAt.startsWith(date));
    daily.push({
      date,
      runs: dayRuns.length,
      resolved: dayRuns.filter((r) => r.status === "resolved").length,
      escalated: dayRuns.filter((r) => r.status === "escalated" || r.status === "pending_approval").length,
      refused: dayRuns.filter((r) => r.status === "refused" || r.status === "error").length,
      costUsd: sumCosts(dayRuns.map((r) => r.costUsd)),
      projectedCostUsd: sumCosts(dayRuns.map((r) => r.projectedCostUsd)),
      avgLatencyMs: dayRuns.length ? Math.round(dayRuns.reduce((s, r) => s + r.latencyMs, 0) / dayRuns.length) : 0,
      avgConfidence: dayRuns.length ? round(dayRuns.reduce((s, r) => s + r.confidence, 0) / dayRuns.length, 2) : 0,
    });
  }

  const latest = evals.length ? evals[evals.length - 1] : null;
  return {
    totalRuns: runs.length,
    resolutionRate: runs.length ? round(resolved / runs.length) : 0,
    avgLatencyMs: runs.length ? Math.round(runs.reduce((s, r) => s + r.latencyMs, 0) / runs.length) : 0,
    p95LatencyMs: percentile(runs.map((r) => r.latencyMs), 95),
    costUsd: sumCosts(runs.map((r) => r.costUsd)),
    projectedCostUsd: sumCosts(runs.map((r) => r.projectedCostUsd)),
    totalTokens: runs.reduce((s, r) => s + r.promptTokens + r.completionTokens, 0),
    pendingApprovals: approvals.filter((a) => a.status === "pending").length,
    qualityScore: latest ? latest.summary.overall : null,
    avgConfidence: runs.length ? round(runs.reduce((s, r) => s + r.confidence, 0) / runs.length, 2) : 0,
    retriedRuns: runs.filter((r) => r.attempts.some((a) => !a.ok)).length,
    statusCounts,
    modeCounts,
    daily,
    evalTrend: evals.map((e) => ({ date: e.createdAt, label: e.label, overall: e.summary.overall, correctness: e.summary.correctness, citationQuality: e.summary.citationQuality, refusalSafety: e.summary.refusalSafety })),
  };
}
