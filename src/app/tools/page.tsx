"use client";

import { Lock, Zap } from "lucide-react";
import { Badge, Card, DemoTag, ErrorNote, PageHeader, RiskBadge, Spinner } from "@/components/ui";
import { useApi } from "@/lib/client/api";
import type { ActionLedgerEntry, DemoOrder, RiskLevel, SupportTicket, WorkspaceSettings } from "@/lib/domain/types";
import { formatDateTime, formatUsd, timeAgo } from "@/lib/format";

interface ToolsResponse {
  tools: { name: string; title: string; description: string; baseRisk: RiskLevel; requiresApproval: boolean; inputSchema: Record<string, unknown> }[];
  ledger: ActionLedgerEntry[];
  tickets: SupportTicket[];
  orders: DemoOrder[];
  rules: WorkspaceSettings["approvalRules"];
}

export default function ToolsPage() {
  const { data, error } = useApi<ToolsResponse>("/api/tools");
  return (
    <div>
      <PageHeader
        title="Tools and actions"
        description="Every tool call passes server side validation and policy. Low risk reads run automatically. Refunds and account changes always create an approval request and only execute after a human approves. Each execution is keyed so retries can never run an action twice."
      />
      {error && <ErrorNote message={error} />}
      {!data && !error && <Spinner />}
      {data && (
        <div className="space-y-4">
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {data.tools.map((t) => (
              <div key={t.name} className="rounded-xl border border-line bg-white p-4 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs text-muted">{t.name}</span>
                  {t.requiresApproval ? <Lock className="h-4 w-4 text-amber-600" aria-label="Requires approval" /> : <Zap className="h-4 w-4 text-emerald-600" aria-label="Runs automatically" />}
                </div>
                <h3 className="mt-1 text-sm font-semibold text-ink">{t.title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-muted">{t.description}</p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <RiskBadge risk={t.baseRisk} />
                  {t.requiresApproval ? <Badge tone="amber">human approval</Badge> : <Badge tone="green">automatic</Badge>}
                </div>
              </div>
            ))}
          </div>

          <Card title="Approval policy" subtitle="Enforced on the server. The model can propose actions but never decides whether approval is needed.">
            <ul className="grid gap-2 text-sm text-slate-700 md:grid-cols-2">
              <li>Refunds always require approval. Refunds of {formatUsd(data.rules.highRiskRefundUsd)} or more are marked high risk.</li>
              <li>Refunds above {formatUsd(data.rules.maxRefundUsd)} are blocked by policy and never queued.</li>
              <li>Account changes always require approval. Email changes are high risk.</li>
              <li>Ticket creation {data.rules.requireApprovalForTickets ? "requires approval (changed in settings)." : "runs automatically."}</li>
              <li>Arguments are revalidated and policy is rechecked at execution time, after approval.</li>
              <li>Rejected actions never reach an executor. The database also forbids a rejected row with an execution time.</li>
            </ul>
          </Card>

          <Card title="Action ledger" subtitle="Idempotency keys for every executed action. A repeated key returns the stored result instead of executing again." bodyClassName="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs text-muted">
                  <tr>
                    <th className="px-5 py-2 font-medium">Idempotency key</th>
                    <th className="px-3 py-2 font-medium">Tool</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 font-medium">Attempts</th>
                    <th className="px-3 py-2 font-medium">Arguments</th>
                    <th className="px-3 py-2 font-medium">When</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {data.ledger.map((l) => (
                    <tr key={l.idempotencyKey}>
                      <td className="px-5 py-2 font-mono text-xs text-slate-600">{l.idempotencyKey}</td>
                      <td className="px-3 py-2 font-mono text-xs">{l.tool}</td>
                      <td className="px-3 py-2">
                        <Badge tone={l.status === "succeeded" ? "green" : l.status === "failed" ? "red" : "amber"}>{l.status}</Badge>
                      </td>
                      <td className="px-3 py-2 tabular-nums">{l.attempts}</td>
                      <td className="max-w-xs truncate px-3 py-2 font-mono text-xs text-muted" title={JSON.stringify(l.args)}>
                        {JSON.stringify(l.args)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-xs text-muted">{timeAgo(l.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card title={<span className="inline-flex items-center gap-2">Orders system <DemoTag /></span>} subtitle="Sample commerce backend the tools act on" bodyClassName="p-0">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs text-muted">
                  <tr>
                    <th className="px-5 py-2 font-medium">Order</th>
                    <th className="px-3 py-2 font-medium">Customer</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 text-right font-medium">Total</th>
                    <th className="px-5 py-2 text-right font-medium">Refunded</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {data.orders.map((o) => (
                    <tr key={o.id}>
                      <td className="px-5 py-2 font-mono text-xs">#{o.id}</td>
                      <td className="truncate px-3 py-2 text-xs text-muted">{o.customerEmail}</td>
                      <td className="px-3 py-2 text-xs">{o.status}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatUsd(o.total)}</td>
                      <td className="px-5 py-2 text-right tabular-nums">{o.refundedAmount ? formatUsd(o.refundedAmount) : "none"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
            <Card title="Support tickets" subtitle="Created by the agent for escalations" bodyClassName="p-0">
              <ul className="max-h-96 divide-y divide-line overflow-y-auto">
                {data.tickets.length === 0 && <li className="px-5 py-4 text-sm text-muted">No tickets yet.</li>}
                {data.tickets.map((t) => (
                  <li key={t.id} className="px-5 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-ink">{t.subject}</span>
                      <Badge tone={t.priority === "high" ? "red" : "slate"}>{t.priority}</Badge>
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-xs text-muted">{t.description}</p>
                    <p className="mt-1 font-mono text-[11px] text-muted">
                      {t.id} · {formatDateTime(t.createdAt)}
                    </p>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
