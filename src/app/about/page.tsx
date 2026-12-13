import type { Metadata } from "next";
import { ArrowDown, Database, FileSearch, Gavel, KeyRound, ListChecks, ShieldCheck, Sparkles, Workflow } from "lucide-react";
import { Card, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "About the build · AgentOps Platform" };

const FLOW = [
  { icon: ShieldCheck, title: "Guardrails", body: "Prompt injection, third party data and abuse checks run before retrieval or any model call." },
  { icon: FileSearch, title: "Retrieval", body: "Hybrid search: BM25 with IDF weighted coverage, blended with pgvector cosine similarity when embeddings exist." },
  { icon: Sparkles, title: "Generation", body: "Claude or OpenAI with native tool calling when a key is set. Otherwise a local extractive answerer. Every call is retried with backoff." },
  { icon: Gavel, title: "Policy gate", body: "Server side policy validates arguments, scores risk and decides approval. The model can only propose." },
  { icon: Workflow, title: "Execution", body: "Safe reads run at once. Refunds and account changes wait in the approvals queue. All execution goes through an idempotency ledger." },
  { icon: ListChecks, title: "Observability", body: "Each run stores input, output, citations, tool calls, tokens, cost, latency, attempts and status. Evaluations score quality over time." },
];

const SAFETY = [
  ["Human in the loop", "Refunds and account changes always create an approval request. Approval executes; rejection is terminal and can never execute."],
  ["Explicit state machine", "pending to approved to executed or failed, pending to rejected. Invalid transitions throw and return HTTP 409."],
  ["Idempotency everywhere", "Keys derive from request scope, tool and canonical arguments. A primary key on the ledger makes double execution impossible, even under retries or double clicks."],
  ["Compare and set decisions", "Approval updates only apply if the status is unchanged, so two reviewers cannot both act on one request."],
  ["Recheck at execution", "Arguments are revalidated and policy is evaluated again after approval, because data and settings can change while a request waits."],
  ["Grounded or silent", "Answers must cite retrieved sources. Below the relevance threshold the agent declines and opens a ticket instead of guessing."],
  ["Cost guardrails", "A preflight estimate is checked against the per run limit and the daily budget. Over the limit, the run falls back to local mode and logs why."],
  ["No secrets in the client", "Keys are read on the server only. The browser sees booleans. Supabase uses row level security with server side service access."],
];

const STACK = [
  ["Next.js 15 App Router", "Pages and API route handlers in one TypeScript codebase"],
  ["TypeScript strict", "Typed domain models shared by server and client"],
  ["Tailwind CSS 4", "Design tokens and utility styling"],
  ["Zod", "Validation for every API input and every tool argument"],
  ["Supabase with pgvector", "Production store: documents, chunks with HNSW index, runs, approvals, ledger, evaluations"],
  ["Anthropic and OpenAI SDKs", "Real answers, tool calling and embeddings when keys exist"],
  ["Recharts", "Dashboard and evaluation trend charts"],
  ["Vitest", "Unit tests for chunking, retrieval, approvals, idempotency, cost, retry and scoring"],
  ["Docker Compose", "One command local run with a persistent demo volume"],
];

export default function AboutPage() {
  return (
    <div>
      <PageHeader
        title="About the build"
        description="AgentOps Platform is a reference implementation of how a business can put an AI support agent in front of customers without giving up control. This page explains the architecture, the safety design and the stack."
      />

      <div className="grid gap-4 lg:grid-cols-5">
        <Card title="Request lifecycle" subtitle="What happens to one customer message" className="lg:col-span-2">
          <ol className="space-y-1">
            {FLOW.map((s, i) => (
              <li key={s.title}>
                <div className="flex gap-3 rounded-lg border border-line p-3">
                  <s.icon className="mt-0.5 h-5 w-5 shrink-0 text-brand" />
                  <div>
                    <div className="text-sm font-semibold text-ink">
                      {i + 1}. {s.title}
                    </div>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted">{s.body}</p>
                  </div>
                </div>
                {i < FLOW.length - 1 && <ArrowDown className="mx-auto my-0.5 h-4 w-4 text-slate-300" />}
              </li>
            ))}
          </ol>
        </Card>

        <div className="space-y-4 lg:col-span-3">
          <Card title="Architecture">
            <div className="grid gap-3 text-sm md:grid-cols-3">
              <div className="rounded-lg border border-line bg-slate-50 p-3">
                <div className="font-semibold text-ink">Browser</div>
                <p className="mt-1 text-xs text-muted">React client pages: overview, knowledge, chat, tools, approvals, runs, evaluations, settings.</p>
              </div>
              <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-3">
                <div className="font-semibold text-ink">Next.js API routes</div>
                <p className="mt-1 text-xs text-muted">Validation, agent orchestrator, policy gate, approval service, evaluation runner, metrics.</p>
              </div>
              <div className="rounded-lg border border-line bg-slate-50 p-3">
                <div className="flex items-center gap-1.5 font-semibold text-ink">
                  <Database className="h-4 w-4" /> Repository
                </div>
                <p className="mt-1 text-xs text-muted">One interface, two stores: local demo store (JSON file) or Supabase Postgres with pgvector.</p>
              </div>
            </div>
            <div className="mt-3 grid gap-3 text-sm md:grid-cols-2">
              <div className="rounded-lg border border-line p-3">
                <div className="flex items-center gap-1.5 font-semibold text-ink">
                  <KeyRound className="h-4 w-4" /> Model providers (optional)
                </div>
                <p className="mt-1 text-xs text-muted">Anthropic Messages API with a manual tool loop, or OpenAI chat completions. OpenAI embeddings for vector search.</p>
              </div>
              <div className="rounded-lg border border-line p-3">
                <div className="font-semibold text-ink">Systems of record</div>
                <p className="mt-1 text-xs text-muted">Orders, customers and tickets. Demo fixtures here; in production these executors would call your OMS, help desk and billing APIs.</p>
              </div>
            </div>
            <p className="mt-4 text-xs leading-relaxed text-muted">
              Demo mode runs with no keys: retrieval is lexical, answers are extracted sentences with citations, tools are planned by transparent rules, and cost shows $0 actual with a projection for the configured model. No model call is ever simulated.
            </p>
          </Card>

          <Card title="Safety design">
            <dl className="grid gap-3 md:grid-cols-2">
              {SAFETY.map(([t, b]) => (
                <div key={t} className="rounded-lg border border-line p-3">
                  <dt className="text-sm font-semibold text-ink">{t}</dt>
                  <dd className="mt-1 text-xs leading-relaxed text-muted">{b}</dd>
                </div>
              ))}
            </dl>
          </Card>

          <Card title="Tech stack" bodyClassName="p-0">
            <table className="w-full text-left text-sm">
              <tbody className="divide-y divide-line">
                {STACK.map(([t, b]) => (
                  <tr key={t}>
                    <td className="whitespace-nowrap px-5 py-2.5 font-medium text-ink">{t}</td>
                    <td className="px-5 py-2.5 text-muted">{b}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
      </div>
    </div>
  );
}
