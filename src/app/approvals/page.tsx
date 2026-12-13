"use client";

import Link from "next/link";
import { useState } from "react";
import { Check, X } from "lucide-react";
import { ApprovalStatusBadge, Button, Card, DemoTag, EmptyState, ErrorNote, JsonBlock, PageHeader, RiskBadge, Spinner } from "@/components/ui";
import { api, useApi } from "@/lib/client/api";
import type { ApprovalRequest } from "@/lib/domain/types";
import { formatDateTime, humanize, timeAgo } from "@/lib/format";

export default function ApprovalsPage() {
  const { data, error, reload } = useApi<{ approvals: ApprovalRequest[] }>("/api/approvals");
  const [tab, setTab] = useState<"pending" | "history">("pending");
  const approvals = data?.approvals ?? [];
  const pending = approvals.filter((a) => a.status === "pending" || a.status === "failed");
  const history = approvals.filter((a) => a.status !== "pending" && a.status !== "failed");
  const list = tab === "pending" ? pending : history;

  return (
    <div>
      <PageHeader
        title="Approvals queue"
        description="Risky actions proposed by the agent wait here. Approving executes the action once through the idempotency ledger. Rejecting closes it for good: a rejected action can never execute."
      />
      <div className="mb-4 inline-flex rounded-lg border border-line bg-white p-0.5 text-sm">
        <button type="button" onClick={() => setTab("pending")} className={`rounded-md px-3 py-1.5 ${tab === "pending" ? "bg-brand-soft font-medium text-brand" : "text-muted"}`}>
          Needs review ({pending.length})
        </button>
        <button type="button" onClick={() => setTab("history")} className={`rounded-md px-3 py-1.5 ${tab === "history" ? "bg-brand-soft font-medium text-brand" : "text-muted"}`}>
          Decided ({history.length})
        </button>
      </div>
      {error && <ErrorNote message={error} />}
      {!data && !error && <Spinner />}
      {data && list.length === 0 && <EmptyState title={tab === "pending" ? "Nothing waiting for review" : "No decisions yet"}>Ask the agent for a refund or an account change in Agent chat to create one.</EmptyState>}
      <div className="space-y-4">
        {list.map((a) => (
          <ApprovalCard key={a.id} a={a} onDecided={reload} />
        ))}
      </div>
    </div>
  );
}

function ApprovalCard({ a, onDecided }: { a: ApprovalRequest; onDecided: () => void }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<"approve" | "reject" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const actionable = a.status === "pending" || a.status === "failed";

  const decide = async (decision: "approve" | "reject") => {
    setBusy(decision);
    setError(null);
    try {
      await api(`/api/approvals/${a.id}`, { method: "POST", body: JSON.stringify({ decision, note: note || undefined, reviewer: "operator@northwind.example" }) });
      onDecided();
      window.dispatchEvent(new Event("agentops:refresh"));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card
      title={
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-mono">{a.tool}</span>
          <RiskBadge risk={a.risk} />
          <ApprovalStatusBadge status={a.status} />
          {a.isDemo && <DemoTag />}
        </span>
      }
      subtitle={`Requested ${timeAgo(a.createdAt)} · ${formatDateTime(a.createdAt)}`}
      actions={
        <Link href={`/runs?id=${a.runId}`} className="text-xs font-medium text-brand hover:underline">
          View run
        </Link>
      }
    >
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-3">
          <div>
            <div className="text-xs font-medium uppercase tracking-wide text-muted">Customer request</div>
            <p className="mt-1 rounded-lg bg-slate-50 p-3 text-sm text-ink">{a.customerRequest}</p>
          </div>
          <div>
            <div className="text-xs font-medium uppercase tracking-wide text-muted">Agent reasoning</div>
            <p className="mt-1 text-sm text-slate-700">{a.reasoning}</p>
          </div>
          <div className="text-xs text-muted">
            Idempotency key <span className="font-mono text-slate-600">{a.idempotencyKey}</span>
          </div>
        </div>
        <div className="space-y-3">
          <div>
            <div className="text-xs font-medium uppercase tracking-wide text-muted">Proposed action payload</div>
            <div className="mt-1">
              <JsonBlock value={a.payload} />
            </div>
          </div>
          {a.decidedBy && (
            <p className="text-xs text-muted">
              {humanize(a.status)} by {a.decidedBy}
              {a.decidedAt ? ` · ${formatDateTime(a.decidedAt)}` : ""}
              {a.decisionNote ? ` · "${a.decisionNote}"` : ""}
            </p>
          )}
          {a.executionResult !== undefined && (
            <div>
              <div className="text-xs font-medium uppercase tracking-wide text-muted">Execution result</div>
              <div className="mt-1">
                <JsonBlock value={a.executionResult} />
              </div>
            </div>
          )}
          {a.error && <ErrorNote message={`Execution failed: ${a.error}`} />}
        </div>
      </div>
      {actionable && (
        <div className="mt-4 flex flex-col gap-2 border-t border-line pt-4 sm:flex-row sm:items-center">
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Optional note for the audit log" className="flex-1 rounded-lg border border-line px-3 py-2 text-sm focus:border-brand focus:outline-none" />
          <div className="flex gap-2">
            <Button variant="danger" disabled={busy !== null} onClick={() => decide("reject")}>
              <X className="h-4 w-4" /> {busy === "reject" ? "Rejecting" : "Reject"}
            </Button>
            <Button variant="success" disabled={busy !== null} onClick={() => decide("approve")}>
              <Check className="h-4 w-4" /> {busy === "approve" ? "Executing" : a.status === "failed" ? "Retry execution" : "Approve and execute"}
            </Button>
          </div>
        </div>
      )}
      {error && <div className="mt-3"><ErrorNote message={error} /></div>}
    </Card>
  );
}
