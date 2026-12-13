"use client";

import Link from "next/link";
import { ArrowRight, CheckCircle2, Clock, DollarSign, Gauge, ShieldCheck, Sparkles } from "lucide-react";
import { Card, DemoTag, ErrorNote, ModeBadge, PageHeader, RunStatusBadge, Spinner, StatTile } from "@/components/ui";
import { CostChart, LatencyChart, QualityTrendChart, RunsOutcomeChart } from "@/components/charts";
import { useApi } from "@/lib/client/api";
import type { AgentRun } from "@/lib/domain/types";
import type { Overview } from "@/lib/metrics/overview";
import { formatMs, formatNumber, formatPct, formatUsd, timeAgo } from "@/lib/format";

export default function OverviewPage() {
  const { data, error } = useApi<Overview>("/api/overview?days=14");
  const runs = useApi<{ runs: AgentRun[] }>("/api/runs?kind=chat");

  return (
    <div>
      <div className="mb-6 overflow-hidden rounded-2xl border border-indigo-100 bg-gradient-to-br from-indigo-50 via-white to-sky-50 p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="max-w-2xl">
            <div className="mb-2 flex items-center gap-2 text-xs font-medium text-indigo-700">
              <Sparkles className="h-3.5 w-3.5" /> AgentOps Platform
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">Run AI support agents safely, with every decision on the record.</h1>
            <p className="mt-2 text-sm text-slate-600">
              Answers are grounded in your documents with citations. Risky actions such as refunds wait for a human. Every run is logged with tokens, cost, latency and outcome,
              and an evaluation suite keeps answer quality honest.
            </p>
          </div>
          <div className="flex shrink-0 flex-col gap-2 sm:flex-row md:flex-col">
            <Link href="/chat" className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700">
              Try the agent <ArrowRight className="h-4 w-4" />
            </Link>
            <Link href="/about" className="inline-flex items-center justify-center rounded-lg border border-line bg-white px-4 py-2 text-sm font-medium text-ink hover:bg-slate-50">
              Architecture and safety design
            </Link>
          </div>
        </div>
      </div>

      <PageHeader title="Overview" description={<span className="inline-flex items-center gap-2">Last 14 days of customer conversations for Northwind Outfitters <DemoTag /></span>} />

      {error && <ErrorNote message={error} />}
      {!data && !error && <Spinner />}
      {data && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <StatTile label="Total runs" value={formatNumber(data.totalRuns)} hint={`${formatNumber(data.totalTokens)} tokens`} icon={<Gauge className="h-4 w-4" />} href="/runs" />
            <StatTile label="Resolution rate" value={formatPct(data.resolutionRate)} hint="Resolved without a human" icon={<CheckCircle2 className="h-4 w-4" />} />
            <StatTile label="Average latency" value={formatMs(data.avgLatencyMs)} hint={`p95 ${formatMs(data.p95LatencyMs)}`} icon={<Clock className="h-4 w-4" />} />
            <StatTile
              label="Estimated cost"
              value={formatUsd(data.costUsd)}
              hint={`${formatUsd(data.projectedCostUsd)} projected on configured model`}
              icon={<DollarSign className="h-4 w-4" />}
            />
            <StatTile label="Pending approvals" value={data.pendingApprovals} hint="Actions waiting for a human" icon={<ShieldCheck className="h-4 w-4" />} href="/approvals" />
            <StatTile
              label="Answer quality"
              value={data.qualityScore === null ? "n/a" : formatPct(data.qualityScore)}
              hint="Latest evaluation, overall score"
              icon={<Sparkles className="h-4 w-4" />}
              href="/evaluations"
            />
          </div>

          <div className="mt-6 grid gap-4 lg:grid-cols-2">
            <Card title="Runs by outcome" subtitle="Daily chat runs">
              <RunsOutcomeChart data={data.daily} />
            </Card>
            <Card title="Answer quality trend" subtitle="Evaluation suite score per run">
              {data.evalTrend.length ? <QualityTrendChart data={data.evalTrend} /> : <p className="text-sm text-muted">No evaluations yet.</p>}
            </Card>
            <Card title="Cost per day" subtitle="Actual provider spend versus what local runs would cost on the configured model">
              <CostChart data={data.daily} />
            </Card>
            <Card title="Latency" subtitle="Average end to end run latency per day">
              <LatencyChart data={data.daily} />
            </Card>
          </div>

          <div className="mt-6 grid gap-4 lg:grid-cols-3">
            <Card title="Recent runs" className="lg:col-span-2" actions={<Link href="/runs" className="text-xs font-medium text-brand hover:underline">Open runs log</Link>} bodyClassName="p-0">
              <ul className="divide-y divide-line">
                {(runs.data?.runs ?? []).slice(0, 7).map((r) => (
                  <li key={r.id} className="flex items-center gap-3 px-5 py-3 text-sm">
                    <RunStatusBadge status={r.status} />
                    <Link href={`/runs?id=${r.id}`} className="min-w-0 flex-1 truncate text-ink hover:text-brand">
                      {r.input}
                    </Link>
                    <span className="hidden text-xs text-muted sm:inline">{formatMs(r.latencyMs)}</span>
                    <span className="text-xs text-muted">{timeAgo(r.createdAt)}</span>
                  </li>
                ))}
              </ul>
            </Card>
            <Card title="Operating mix">
              <dl className="space-y-3 text-sm">
                {Object.entries(data.statusCounts).map(([k, v]) => (
                  <div key={k} className="flex items-center justify-between">
                    <dt>
                      <RunStatusBadge status={k as AgentRun["status"]} />
                    </dt>
                    <dd className="tabular-nums text-ink">{v}</dd>
                  </div>
                ))}
                <div className="border-t border-line pt-3">
                  {Object.entries(data.modeCounts).map(([k, v]) => (
                    <div key={k} className="flex items-center justify-between py-1">
                      <ModeBadge mode={k as AgentRun["mode"]} />
                      <span className="tabular-nums">{v}</span>
                    </div>
                  ))}
                </div>
                <div className="flex items-center justify-between border-t border-line pt-3 text-muted">
                  <span>Runs that recovered with retry</span>
                  <span className="tabular-nums text-ink">{data.retriedRuns}</span>
                </div>
                <div className="flex items-center justify-between text-muted">
                  <span>Average confidence</span>
                  <span className="tabular-nums text-ink">{formatPct(data.avgConfidence)}</span>
                </div>
              </dl>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
