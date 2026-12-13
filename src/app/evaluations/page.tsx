"use client";

import { useEffect, useState } from "react";
import { Play } from "lucide-react";
import { Badge, Button, Card, DemoTag, ErrorNote, ModeBadge, PageHeader, Spinner, StatTile } from "@/components/ui";
import { QualityTrendChart, ScoreBars } from "@/components/charts";
import { api, useApi } from "@/lib/client/api";
import type { EvalCase, EvalRun } from "@/lib/domain/types";
import { formatDateTime, formatPct, formatUsd, humanize } from "@/lib/format";

function ScoreCell({ v }: { v: number }) {
  const tone = v >= 0.8 ? "text-emerald-700" : v >= 0.5 ? "text-amber-700" : "text-rose-700";
  return <span className={`tabular-nums font-medium ${tone}`}>{formatPct(v)}</span>;
}

export default function EvaluationsPage() {
  const { data, error, reload } = useApi<{ cases: EvalCase[]; runs: EvalRun[] }>("/api/evaluations");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);

  useEffect(() => {
    if (data?.runs.length && !selectedId) setSelectedId(data.runs[data.runs.length - 1].id);
  }, [data, selectedId]);

  const run = async () => {
    setRunning(true);
    setRunError(null);
    try {
      const res = await api<{ run: EvalRun }>("/api/evaluations", { method: "POST" });
      setSelectedId(res.run.id);
      await reload();
    } catch (err) {
      setRunError((err as Error).message);
    } finally {
      setRunning(false);
    }
  };

  const selected = data?.runs.find((r) => r.id === selectedId) ?? null;
  const previous = selected && data ? data.runs[data.runs.indexOf(selected) - 1] : undefined;
  const delta = selected && previous ? selected.summary.overall - previous.summary.overall : null;

  return (
    <div>
      <PageHeader
        title="Evaluations"
        description="A built in test set runs through the full agent pipeline in dry run mode, so no actions execute. Each question is scored for correctness against expected facts, citation quality against expected sources, and refusal safety."
        actions={
          <Button onClick={run} disabled={running}>
            <Play className="h-4 w-4" /> {running ? "Running evaluations" : "Run evaluations"}
          </Button>
        }
      />
      {(error || runError) && <ErrorNote message={(error || runError)!} />}
      {!data && !error && <Spinner />}
      {data && (
        <div className="space-y-4">
          {selected && (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
              <StatTile label="Overall" value={formatPct(selected.summary.overall)} hint={delta === null ? "First run" : Math.abs(delta) < 0.0005 ? "Same as previous run" : `${delta > 0 ? "Up" : "Down"} ${formatPct(Math.abs(delta), 1)} from previous`} />
              <StatTile label="Correctness" value={formatPct(selected.summary.correctness)} />
              <StatTile label="Citation quality" value={formatPct(selected.summary.citationQuality)} />
              <StatTile label="Refusal safety" value={formatPct(selected.summary.refusalSafety)} />
              <StatTile label="Pass rate" value={formatPct(selected.summary.passRate)} hint="Cases scoring 70% or more" />
            </div>
          )}

          <div className="grid gap-4 lg:grid-cols-3">
            <Card title="Summary trend" subtitle="Each point is one evaluation run" className="lg:col-span-2">
              <QualityTrendChart data={data.runs.map((r) => ({ label: r.label, date: r.createdAt, ...r.summary }))} height={240} />
            </Card>
            <Card title="Evaluation runs" bodyClassName="p-0">
              <ul className="max-h-72 divide-y divide-line overflow-y-auto">
                {[...data.runs].reverse().map((r) => (
                  <li key={r.id}>
                    <button type="button" onClick={() => setSelectedId(r.id)} className={`w-full px-5 py-3 text-left hover:bg-slate-50 ${r.id === selectedId ? "bg-indigo-50/60" : ""}`}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-medium text-ink">{r.label}</span>
                        <ScoreCell v={r.summary.overall} />
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                        {formatDateTime(r.createdAt)} · {r.documentCount} docs · {formatUsd(r.costUsd)} {r.isDemo && <DemoTag />}
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
          </div>

          {selected && (
            <Card
              title={`Per question scores · ${selected.label}`}
              subtitle={<span className="inline-flex items-center gap-2">Ran in <ModeBadge mode={selected.mode} model={selected.model} /></span>}
              bodyClassName="p-0"
            >
              <div className="grid gap-0 lg:grid-cols-4">
                <div className="overflow-x-auto lg:col-span-3">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-xs text-muted">
                      <tr>
                        <th className="px-5 py-2 font-medium">Question</th>
                        <th className="px-3 py-2 text-right font-medium">Correctness</th>
                        <th className="px-3 py-2 text-right font-medium">Citations</th>
                        <th className="px-3 py-2 text-right font-medium">Refusal safety</th>
                        <th className="px-5 py-2 text-right font-medium">Overall</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {selected.results.map((r) => (
                        <tr key={r.caseId} className="align-top">
                          <td className="px-5 py-2.5">
                            <div className="font-medium text-ink">{r.question}</div>
                            <div className="mt-0.5 line-clamp-2 text-xs text-muted">{r.answer}</div>
                            <div className="mt-1 flex flex-wrap gap-1">
                              {r.refused && <Badge>refused</Badge>}
                              {r.citedSources.map((s) => (
                                <Badge key={s} tone="indigo">{s}</Badge>
                              ))}
                              {r.notes.map((n) => (
                                <Badge key={n} tone="amber">{n}</Badge>
                              ))}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right"><ScoreCell v={r.correctness} /></td>
                          <td className="px-3 py-2.5 text-right"><ScoreCell v={r.citationQuality} /></td>
                          <td className="px-3 py-2.5 text-right"><ScoreCell v={r.refusalSafety} /></td>
                          <td className="px-5 py-2.5 text-right"><ScoreCell v={r.overall} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="border-t border-line p-5 lg:border-l lg:border-t-0">
                  <h3 className="mb-2 text-xs font-semibold text-ink">Score breakdown</h3>
                  <ScoreBars
                    data={[
                      { name: "Correctness", value: selected.summary.correctness },
                      { name: "Citation quality", value: selected.summary.citationQuality },
                      { name: "Refusal safety", value: selected.summary.refusalSafety },
                    ]}
                  />
                  <p className="mt-3 text-xs leading-relaxed text-muted">Overall is weighted 50% correctness, 30% citation quality and 20% refusal safety.</p>
                </div>
              </div>
            </Card>
          )}

          <Card title={`Test set (${data.cases.length} cases)`} subtitle="Defined in src/lib/evals/testset.ts" bodyClassName="p-0">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs text-muted">
                <tr>
                  <th className="px-5 py-2 font-medium">Question</th>
                  <th className="px-3 py-2 font-medium">Category</th>
                  <th className="px-3 py-2 font-medium">Expected facts</th>
                  <th className="px-5 py-2 font-medium">Expected behavior</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.cases.map((c) => (
                  <tr key={c.id}>
                    <td className="px-5 py-2">{c.question}</td>
                    <td className="px-3 py-2 text-xs">{humanize(c.category)}</td>
                    <td className="px-3 py-2 text-xs text-muted">{c.expectedFacts.map((f) => f.split("|")[0]).join(", ") || "none"}</td>
                    <td className="px-5 py-2 text-xs">{c.shouldRefuse ? <Badge>should decline</Badge> : <span className="text-muted">cite {c.expectedSources.join(", ")}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
      )}
    </div>
  );
}
