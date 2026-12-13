"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { AnswerText, Badge, Card, ConfidenceBar, DemoTag, EmptyState, ErrorNote, JsonBlock, ModeBadge, PageHeader, RiskBadge, RunStatusBadge, Spinner, ToolStatusBadge } from "@/components/ui";
import { api, useApi } from "@/lib/client/api";
import type { AgentRun, ApprovalRequest, RunStatus } from "@/lib/domain/types";
import { formatDateTime, formatMs, formatNumber, formatUsd, humanize } from "@/lib/format";

const STATUSES: (RunStatus | "all")[] = ["all", "resolved", "pending_approval", "escalated", "refused", "error"];

export default function RunsPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <RunsView />
    </Suspense>
  );
}

function RunsView() {
  const params = useSearchParams();
  const router = useRouter();
  const [kind, setKind] = useState<"chat" | "evaluation" | "all">("chat");
  const [status, setStatus] = useState<RunStatus | "all">("all");
  const query = `/api/runs?${new URLSearchParams({ ...(kind !== "all" ? { kind } : {}), ...(status !== "all" ? { status } : {}) })}`;
  const { data, error, reload, loading } = useApi<{ runs: AgentRun[] }>(query);
  const selectedId = params.get("id");
  const [detail, setDetail] = useState<{ run: AgentRun; approvals: ApprovalRequest[] } | null>(null);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    api<{ run: AgentRun; approvals: ApprovalRequest[] }>(`/api/runs/${selectedId}`).then(setDetail).catch(() => setDetail(null));
  }, [selectedId]);

  const select = (id: string) => router.replace(`/runs?id=${id}`, { scroll: false });
  const runs = useMemo(() => data?.runs ?? [], [data]);

  return (
    <div>
      <PageHeader
        title="Runs log"
        description="Every agent run with input, output, citations, tool calls, provider mode, tokens, cost, latency, status, errors and each model attempt including retries with backoff."
        actions={
          <button type="button" onClick={() => reload()} className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-2 text-sm text-ink hover:bg-slate-50">
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Refresh
          </button>
        }
      />
      <div className="mb-4 flex flex-wrap gap-2 text-sm">
        <select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} className="rounded-lg border border-line bg-white px-2 py-1.5" aria-label="Run kind">
          <option value="chat">Chat runs</option>
          <option value="evaluation">Evaluation runs</option>
          <option value="all">All runs</option>
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} className="rounded-lg border border-line bg-white px-2 py-1.5" aria-label="Status">
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {s === "all" ? "Any status" : humanize(s)}
            </option>
          ))}
        </select>
      </div>
      {error && <ErrorNote message={error} />}
      <div className="grid gap-4 xl:grid-cols-5">
        <Card className="xl:col-span-3" bodyClassName="p-0">
          {!data && !error && <div className="p-5"><Spinner /></div>}
          {data && runs.length === 0 && <div className="p-5"><EmptyState title="No runs match these filters" /></div>}
          {runs.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs text-muted">
                  <tr>
                    <th className="px-4 py-2 font-medium">When</th>
                    <th className="px-3 py-2 font-medium">Input</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="hidden px-3 py-2 font-medium 2xl:table-cell">Mode</th>
                    <th className="hidden px-3 py-2 text-right font-medium 2xl:table-cell">Tokens</th>
                    <th className="px-3 py-2 text-right font-medium">Cost</th>
                    <th className="px-4 py-2 text-right font-medium">Latency</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {runs.map((r) => (
                    <tr key={r.id} onClick={() => select(r.id)} className={`cursor-pointer hover:bg-slate-50 ${selectedId === r.id ? "bg-indigo-50/60" : ""}`}>
                      <td className="whitespace-nowrap px-4 py-2 text-xs text-muted">{formatDateTime(r.createdAt)}</td>
                      <td className="max-w-[14rem] px-3 py-2">
                        <div className="flex items-center gap-1.5">
                          {r.attempts.some((a) => !a.ok) && <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-500" aria-label="Retried" />}
                          <span className="truncate">{r.input}</span>
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        <RunStatusBadge status={r.status} />
                      </td>
                      <td className="hidden px-3 py-2 2xl:table-cell">
                        <ModeBadge mode={r.mode} />
                      </td>
                      <td className="hidden px-3 py-2 text-right tabular-nums text-xs 2xl:table-cell">{formatNumber(r.promptTokens + r.completionTokens)}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-xs">{formatUsd(r.costUsd)}</td>
                      <td className="px-4 py-2 text-right tabular-nums text-xs">{formatMs(r.latencyMs)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        <div className="xl:col-span-2">{detail ? <RunDetail run={detail.run} approvals={detail.approvals} /> : <Card title="Run detail"><p className="text-sm text-muted">Select a run to inspect it.</p></Card>}</div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 text-sm text-ink">{children}</dd>
    </div>
  );
}

function RunDetail({ run, approvals }: { run: AgentRun; approvals: ApprovalRequest[] }) {
  return (
    <Card
      title={
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs">{run.id}</span>
          {run.isDemo && <DemoTag />}
        </span>
      }
      subtitle={formatDateTime(run.createdAt)}
      className="xl:sticky xl:top-20"
    >
      <div className="max-h-[75vh] space-y-5 overflow-y-auto pr-1">
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Field label="Status"><RunStatusBadge status={run.status} /></Field>
          <Field label="Mode"><ModeBadge mode={run.mode} /></Field>
          <Field label="Model"><span className="font-mono text-xs">{run.model}</span></Field>
          <Field label="Prompt tokens">{formatNumber(run.promptTokens)}</Field>
          <Field label="Completion tokens">{formatNumber(run.completionTokens)}</Field>
          <Field label="Token source"><Badge tone={run.tokenSource === "provider" ? "green" : "slate"}>{run.tokenSource === "provider" ? "provider usage" : "estimated"}</Badge></Field>
          <Field label="Actual cost">{formatUsd(run.costUsd)}</Field>
          <Field label="Projected cost">{formatUsd(run.projectedCostUsd)}</Field>
          <Field label="Latency">{formatMs(run.latencyMs)}</Field>
          <Field label="Retrieval">{run.embeddingMode === "vector" ? "vector plus lexical" : "lexical"}</Field>
          <Field label="Kind">{run.kind}</Field>
          <Field label="Confidence"><ConfidenceBar value={run.confidence} /></Field>
        </dl>

        <section>
          <h3 className="mb-1 text-xs font-semibold text-ink">Input</h3>
          <p className="rounded-lg bg-slate-50 p-3 text-sm">{run.input}</p>
        </section>
        <section>
          <h3 className="mb-1 text-xs font-semibold text-ink">Output</h3>
          <div className="rounded-lg border border-line p-3">
            <AnswerText text={run.output} />
          </div>
        </section>
        {run.error && <ErrorNote message={`Error: ${run.error}`} />}

        <section>
          <h3 className="mb-1 text-xs font-semibold text-ink">Citations ({run.citations.length})</h3>
          {run.citations.length === 0 && <p className="text-xs text-muted">None</p>}
          <ul className="space-y-1.5">
            {run.citations.map((c) => (
              <li key={c.chunkId} className="rounded-lg border border-line p-2 text-xs">
                <span className="font-medium">[{c.marker}] {c.documentTitle}</span> <span className="text-muted">relevance {c.score.toFixed(2)}</span>
                <p className="mt-0.5 text-muted">{c.snippet}</p>
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h3 className="mb-1 text-xs font-semibold text-ink">Tool calls ({run.toolCalls.length})</h3>
          {run.toolCalls.length === 0 && <p className="text-xs text-muted">None</p>}
          <ul className="space-y-2">
            {run.toolCalls.map((tc) => (
              <li key={tc.id} className="rounded-lg border border-line p-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono font-medium">{tc.tool}</span>
                  <ToolStatusBadge status={tc.status} />
                  <RiskBadge risk={tc.risk} />
                  {tc.requiresApproval && <Badge tone="amber">approval required</Badge>}
                </div>
                <p className="mt-1 text-muted">{tc.reasoning}</p>
                {tc.error && <p className="mt-1 text-rose-700">{tc.error}</p>}
                {tc.idempotencyKey && <p className="mt-1 font-mono text-[11px] text-muted">key {tc.idempotencyKey}</p>}
                <div className="mt-1.5 grid gap-1.5">
                  <JsonBlock value={{ args: tc.args, result: tc.result ?? null }} />
                </div>
              </li>
            ))}
          </ul>
        </section>

        {approvals.length > 0 && (
          <section>
            <h3 className="mb-1 text-xs font-semibold text-ink">Approvals</h3>
            <ul className="space-y-1 text-xs">
              {approvals.map((a) => (
                <li key={a.id} className="flex items-center gap-2">
                  <span className="font-mono">{a.id}</span>
                  <Badge tone={a.status === "executed" ? "green" : a.status === "pending" ? "amber" : "slate"}>{a.status}</Badge>
                  {a.decidedBy && <span className="text-muted">by {a.decidedBy}</span>}
                </li>
              ))}
            </ul>
          </section>
        )}

        <section>
          <h3 className="mb-1 text-xs font-semibold text-ink">Attempts and retries</h3>
          {run.attempts.length === 0 && <p className="text-xs text-muted">No generation attempts (blocked before generation).</p>}
          <ol className="space-y-1">
            {run.attempts.map((a, i) => (
              <li key={i} className="flex flex-wrap items-center gap-2 text-xs">
                <span className="w-16 text-muted">Attempt {a.attempt}</span>
                <Badge tone={a.ok ? "green" : "red"}>{a.ok ? "ok" : "failed"}</Badge>
                {a.delayMs > 0 && <span className="text-muted">after {formatMs(a.delayMs)} backoff</span>}
                <span className="text-muted">{formatMs(a.durationMs)}</span>
                {a.injected && <Badge tone="violet">injected fault</Badge>}
                {a.error && <span className="text-rose-700">{a.error}</span>}
              </li>
            ))}
          </ol>
        </section>

        {run.notes.length > 0 && (
          <section>
            <h3 className="mb-1 text-xs font-semibold text-ink">Notes</h3>
            <ul className="list-inside list-disc space-y-0.5 text-xs text-muted">
              {run.notes.map((n, i) => (
                <li key={i}>{humanize(n)}</li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Card>
  );
}
