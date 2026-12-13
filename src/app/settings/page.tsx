"use client";

import { useEffect, useState } from "react";
import { Badge, Button, Card, ErrorNote, PageHeader, Spinner } from "@/components/ui";
import { api, useApi } from "@/lib/client/api";
import type { BackendStatus, WorkspaceSettings } from "@/lib/domain/types";
import { formatDateTime } from "@/lib/format";

const LOCAL_KEY = "agentops.settings";

function NumberField({ label, value, onChange, step = 1, min, max, hint }: { label: string; value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number; hint?: string }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium text-ink">{label}</span>
      <input type="number" value={value} step={step} min={min} max={max} onChange={(e) => onChange(Number(e.target.value))} className="w-full rounded-lg border border-line px-3 py-2 text-sm focus:border-brand focus:outline-none" />
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

export default function SettingsPage() {
  const { data, error } = useApi<{ settings: WorkspaceSettings; status: BackendStatus }>("/api/settings");
  const [form, setForm] = useState<WorkspaceSettings | null>(null);
  const [status, setStatus] = useState<BackendStatus | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);

  useEffect(() => {
    if (data) {
      setForm(data.settings);
      setStatus(data.status);
    }
  }, [data]);

  const set = <K extends keyof WorkspaceSettings>(key: K, value: WorkspaceSettings[K]) => setForm((f) => (f ? { ...f, [key]: value } : f));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    setSaveError(null);
    setMessage(null);
    try {
      const { updatedAt: _ignored, ...payload } = form;
      void _ignored;
      const res = await api<{ settings: WorkspaceSettings; status: BackendStatus }>("/api/settings", { method: "PUT", body: JSON.stringify(payload) });
      setForm(res.settings);
      setStatus(res.status);
      if (res.status.demo) window.localStorage.setItem(LOCAL_KEY, JSON.stringify(res.settings));
      setMessage(res.status.demo ? "Saved to the local demo store on this machine." : "Saved to Supabase.");
    } catch (err) {
      setSaveError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const reset = async () => {
    if (!window.confirm("Reset the demo workspace? This restores seeded documents, runs, approvals and evaluations.")) return;
    setResetting(true);
    try {
      await api("/api/demo/reset", { method: "POST" });
      window.localStorage.removeItem(LOCAL_KEY);
      window.location.reload();
    } catch (err) {
      setSaveError((err as Error).message);
      setResetting(false);
    }
  };

  if (error) return <ErrorNote message={error} />;
  if (!form || !status) return <Spinner />;

  return (
    <div>
      <PageHeader title="Settings" description={status.demo ? "In demo mode settings are stored locally: in the demo store file on this machine and mirrored in your browser." : "Settings are stored in the workspace_settings table in Supabase."} />
      <form onSubmit={save} className="grid gap-4 lg:grid-cols-2">
        <Card title="Model provider" subtitle="Real models are used only when their API key is set on the server">
          <div className="mb-4 flex flex-wrap gap-2 text-xs">
            <Badge tone={status.providers.anthropic ? "green" : "slate"}>Anthropic key {status.providers.anthropic ? "configured" : "not set"}</Badge>
            <Badge tone={status.providers.openai ? "green" : "slate"}>OpenAI key {status.providers.openai ? "configured" : "not set"}</Badge>
            <Badge tone="indigo">Active: {status.activeMode === "local" ? "local retrieval" : `${status.activeMode} · ${status.activeModel}`}</Badge>
          </div>
          <div className="space-y-3">
            <label className="block text-sm">
              <span className="mb-1 block font-medium text-ink">Provider</span>
              <select value={form.provider} onChange={(e) => set("provider", e.target.value as WorkspaceSettings["provider"])} className="w-full rounded-lg border border-line bg-white px-3 py-2 text-sm">
                <option value="auto">Auto: Anthropic, then OpenAI, then local</option>
                <option value="anthropic">Anthropic</option>
                <option value="openai">OpenAI</option>
                <option value="local">Local retrieval only (no model calls)</option>
              </select>
            </label>
            <label className="block text-sm">
              <span className="mb-1 block font-medium text-ink">Anthropic model</span>
              <input value={form.anthropicModel} onChange={(e) => set("anthropicModel", e.target.value)} className="w-full rounded-lg border border-line px-3 py-2 font-mono text-sm" />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block font-medium text-ink">OpenAI model</span>
              <input value={form.openaiModel} onChange={(e) => set("openaiModel", e.target.value)} className="w-full rounded-lg border border-line px-3 py-2 font-mono text-sm" />
            </label>
            <NumberField label="Temperature" value={form.temperature} step={0.1} min={0} max={1} onChange={(v) => set("temperature", v)} hint="Sent to OpenAI models. Current Claude models manage sampling themselves, so it is not sent to Anthropic." />
          </div>
        </Card>

        <Card title="Retrieval">
          <div className="space-y-3">
            <NumberField label="Chunks retrieved (top K)" value={form.retrievalTopK} min={1} max={10} onChange={(v) => set("retrievalTopK", v)} />
            <NumberField label="Minimum relevance" value={form.minRelevance} step={0.05} min={0} max={1} onChange={(v) => set("minRelevance", v)} hint="Chunks below this score are ignored. If nothing passes, the agent declines and escalates instead of guessing." />
          </div>
        </Card>

        <Card title="Approval rules" subtitle="Refunds and account changes always require approval">
          <div className="space-y-3">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.approvalRules.requireApprovalForTickets} onChange={(e) => set("approvalRules", { ...form.approvalRules, requireApprovalForTickets: e.target.checked })} />
              Also require approval for ticket creation
            </label>
            <NumberField label="High risk refund threshold (USD)" value={form.approvalRules.highRiskRefundUsd} min={0} onChange={(v) => set("approvalRules", { ...form.approvalRules, highRiskRefundUsd: v })} />
            <NumberField label="Maximum refund through chat (USD)" value={form.approvalRules.maxRefundUsd} min={0} onChange={(v) => set("approvalRules", { ...form.approvalRules, maxRefundUsd: v })} hint="Larger refunds are blocked by policy and never queued." />
          </div>
        </Card>

        <Card title="Cost limits and reliability">
          <div className="space-y-3">
            <NumberField label="Maximum estimated cost per run (USD)" value={form.costLimits.maxCostPerRunUsd} step={0.01} min={0} onChange={(v) => set("costLimits", { ...form.costLimits, maxCostPerRunUsd: v })} hint="Checked before the model call. Over the limit, the run falls back to local mode and says so in the log." />
            <NumberField label="Daily budget (USD)" value={form.costLimits.dailyBudgetUsd} step={0.5} min={0} onChange={(v) => set("costLimits", { ...form.costLimits, dailyBudgetUsd: v })} />
            <NumberField label="Fault injection rate (demo)" value={form.faultInjectionRate} step={0.1} min={0} max={0.9} onChange={(v) => set("faultInjectionRate", v)} hint="Injects labeled transient failures into the generation step to exercise retry with backoff. Keep at 0 in production." />
          </div>
        </Card>

        <div className="flex flex-wrap items-center gap-3 lg:col-span-2">
          <Button type="submit" disabled={saving}>{saving ? "Saving" : "Save settings"}</Button>
          {status.demo && (
            <Button type="button" variant="secondary" onClick={reset} disabled={resetting}>
              {resetting ? "Resetting" : "Reset demo workspace"}
            </Button>
          )}
          {message && <span className="text-sm text-emerald-700">{message}</span>}
          {form.updatedAt && new Date(form.updatedAt).getTime() > 0 && <span className="text-xs text-muted">Last saved {formatDateTime(form.updatedAt)}</span>}
        </div>
        {saveError && <div className="lg:col-span-2"><ErrorNote message={saveError} /></div>}
      </form>
    </div>
  );
}
