import clsx from "clsx";
import type { ReactNode } from "react";
import type { ApprovalStatus, ProviderId, RiskLevel, RunStatus, ToolCallStatus } from "@/lib/domain/types";
import { humanize } from "@/lib/format";

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-ink">{title}</h1>
        {description && <p className="mt-1 max-w-3xl text-sm text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ title, subtitle, actions, children, className, bodyClassName }: { title?: ReactNode; subtitle?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; bodyClassName?: string }) {
  return (
    <section className={clsx("rounded-xl border border-line bg-white shadow-sm", className)}>
      {(title || actions) && (
        <header className="flex items-start justify-between gap-3 border-b border-line px-5 py-3.5">
          <div>
            {title && <h2 className="text-sm font-semibold text-ink">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
          </div>
          {actions}
        </header>
      )}
      <div className={clsx("p-5", bodyClassName)}>{children}</div>
    </section>
  );
}

type Tone = "slate" | "green" | "amber" | "red" | "blue" | "violet" | "indigo";
const TONES: Record<Tone, string> = {
  slate: "bg-slate-100 text-slate-700 ring-slate-200",
  green: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  amber: "bg-amber-50 text-amber-800 ring-amber-200",
  red: "bg-rose-50 text-rose-700 ring-rose-200",
  blue: "bg-sky-50 text-sky-700 ring-sky-200",
  violet: "bg-violet-50 text-violet-700 ring-violet-200",
  indigo: "bg-indigo-50 text-indigo-700 ring-indigo-200",
};

export function Badge({ tone = "slate", children, title }: { tone?: Tone; children: ReactNode; title?: string }) {
  return (
    <span title={title} className={clsx("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset", TONES[tone])}>
      {children}
    </span>
  );
}

export function DemoTag() {
  return (
    <Badge tone="violet" title="Seeded sample data for the demo workspace">
      Demo
    </Badge>
  );
}

const RUN_TONE: Record<RunStatus, Tone> = { resolved: "green", pending_approval: "amber", escalated: "blue", refused: "slate", error: "red" };
export function RunStatusBadge({ status }: { status: RunStatus }) {
  return <Badge tone={RUN_TONE[status]}>{humanize(status)}</Badge>;
}

const APPROVAL_TONE: Record<ApprovalStatus, Tone> = { pending: "amber", approved: "blue", executed: "green", rejected: "slate", failed: "red" };
export function ApprovalStatusBadge({ status }: { status: ApprovalStatus }) {
  return <Badge tone={APPROVAL_TONE[status]}>{status}</Badge>;
}

const TOOL_TONE: Record<ToolCallStatus, Tone> = { executed: "green", deduplicated: "blue", pending_approval: "amber", rejected: "slate", failed: "red", skipped: "slate" };
export function ToolStatusBadge({ status }: { status: ToolCallStatus }) {
  return <Badge tone={TOOL_TONE[status]}>{humanize(status)}</Badge>;
}

const RISK_TONE: Record<RiskLevel, Tone> = { low: "green", medium: "amber", high: "red" };
export function RiskBadge({ risk }: { risk: RiskLevel }) {
  return <Badge tone={RISK_TONE[risk]}>{risk} risk</Badge>;
}

export function ModeBadge({ mode, model }: { mode: ProviderId; model?: string }) {
  const tone: Tone = mode === "local" ? "slate" : mode === "anthropic" ? "indigo" : "blue";
  const label = mode === "local" ? "Local retrieval" : mode === "anthropic" ? "Anthropic" : "OpenAI";
  return (
    <Badge tone={tone} title={model}>
      {label}
      {model && mode !== "local" ? ` · ${model}` : ""}
    </Badge>
  );
}

export function Button({ children, variant = "primary", size = "md", className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "danger" | "ghost" | "success"; size?: "sm" | "md" }) {
  return (
    <button
      {...props}
      className={clsx(
        "inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50",
        size === "sm" ? "px-2.5 py-1.5 text-xs" : "px-3.5 py-2 text-sm",
        variant === "primary" && "bg-brand text-white hover:bg-indigo-700",
        variant === "secondary" && "border border-line bg-white text-ink hover:bg-slate-50",
        variant === "danger" && "border border-rose-200 bg-white text-rose-700 hover:bg-rose-50",
        variant === "success" && "bg-emerald-600 text-white hover:bg-emerald-700",
        variant === "ghost" && "text-muted hover:bg-slate-100 hover:text-ink",
        className,
      )}
    >
      {children}
    </button>
  );
}

export function StatTile({ label, value, hint, href, icon }: { label: string; value: ReactNode; hint?: ReactNode; href?: string; icon?: ReactNode }) {
  const body = (
    <div className="h-full rounded-xl border border-line bg-white p-4 shadow-sm transition hover:border-slate-300">
      <div className="flex items-center justify-between text-xs font-medium text-muted">
        <span>{label}</span>
        {icon}
      </div>
      <div className="mt-2 text-2xl font-semibold tracking-tight text-ink tabular-nums">{value}</div>
      {hint && <div className="mt-1 text-xs text-muted">{hint}</div>}
    </div>
  );
  return href ? (
    <a href={href} className="block">
      {body}
    </a>
  ) : (
    body
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-line px-6 py-10 text-center">
      <p className="text-sm font-medium text-ink">{title}</p>
      {children && <div className="mt-1 text-sm text-muted">{children}</div>}
    </div>
  );
}

export function Spinner({ label = "Loading" }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 text-sm text-muted" role="status">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-brand" />
      {label}
    </div>
  );
}

export function ErrorNote({ message }: { message: string }) {
  return <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{message}</div>;
}

export function ConfidenceBar({ value }: { value: number }) {
  const pct = Math.round(value * 100);
  const color = value >= 0.7 ? "bg-emerald-500" : value >= 0.4 ? "bg-amber-500" : "bg-rose-500";
  return (
    <div className="flex items-center gap-2" title={`Confidence ${pct}%`}>
      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-200">
        <div className={clsx("h-full rounded-full", color)} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs tabular-nums text-muted">{pct}%</span>
    </div>
  );
}

export function JsonBlock({ value }: { value: unknown }) {
  return <pre className="json-block max-h-64 overflow-auto rounded-lg bg-slate-50 p-3 text-slate-700 ring-1 ring-line">{JSON.stringify(value, null, 2)}</pre>;
}

/** Renders [n] citation markers as small superscript chips. */
export function AnswerText({ text, onCite }: { text: string; onCite?: (marker: number) => void }) {
  const parts = text.split(/(\[\d{1,2}\])/g);
  return (
    <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink">
      {parts.map((p, i) => {
        const m = p.match(/^\[(\d{1,2})\]$/);
        if (!m) return <span key={i}>{p}</span>;
        return (
          <button
            key={i}
            type="button"
            onClick={() => onCite?.(Number(m[1]))}
            className="mx-0.5 inline-flex -translate-y-1 items-center rounded bg-indigo-100 px-1 text-[10px] font-semibold text-indigo-700 hover:bg-indigo-200"
            aria-label={`Source ${m[1]}`}
          >
            {m[1]}
          </button>
        );
      })}
    </p>
  );
}
