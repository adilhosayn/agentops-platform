# AgentOps Platform

A control room for running AI customer support agents safely. A business adds its knowledge documents, the agent answers customer questions from those documents with citations, proposes tool actions such as checking an order, opening a ticket or issuing a refund, and every risky action waits for a human. Every run is logged with tokens, cost, latency and outcome, and an evaluation suite measures answer quality over time.

It runs and demos completely with **no API keys**: a seeded demo workspace (clearly labeled as demo data) and a local retrieval mode keep chat, citations, tools, approvals, logs and evaluations working end to end. Add an Anthropic or OpenAI key and the same pipeline uses the real model. No model call is ever faked.

![Overview dashboard](docs/screenshots/overview.png)

## Contents

* [Features](#features)
* [Screenshots](#screenshots)
* [Architecture](#architecture)
* [Safety design](#safety-design)
* [Quick start](#quick-start)
* [Demo mode explained](#demo-mode-explained)
* [Using real models](#using-real-models)
* [Deploying to Vercel and Supabase](#deploying-to-vercel-and-supabase)
* [Project structure](#project-structure)
* [Testing and quality checks](#testing-and-quality-checks)
* [Interview talking points](#interview-talking-points)
* [Known limitations](#known-limitations)

## Features

**Overview dashboard.** Total runs, resolution rate, average and p95 latency, actual spend and projected spend on the configured model, pending approvals, latest answer quality score, plus charts for outcomes per day, quality trend, cost and latency.

**Knowledge base.** Add documents by pasting text or uploading a `.txt` or `.md` file. See exactly which chunks were created, search the knowledge with the same ranking the agent uses, and delete documents (chunks are removed with them).

**Agent chat.** Answers come with numbered citations you can click, a confidence score, the provider mode, latency and cost, and a list of tools the agent used or proposed.

**Tools and actions.** Four tools: order lookup and ticket creation run automatically; refunds and account changes always create an approval request. Every execution goes through an idempotency ledger, so retries cannot double execute. The screen shows the tool catalog, the policy, the ledger, the demo orders system and created tickets.

**Approvals queue.** Approve or reject with an audit note. Each card shows the customer request, the proposed action, the agent's reasoning, the risk level and the exact payload. Approval executes once; rejection is terminal.

**Runs log.** Every run with input, output, citations, tool calls, mode and model, prompt and completion tokens, token source (provider usage or estimate), actual and projected cost, latency, status, errors and each attempt in the retry timeline with its backoff delay.

**Evaluations.** A built in test set of 14 questions (policy, product, safety and out of scope). One click runs it through the full agent pipeline in dry run mode. Each question is scored for correctness, citation quality and refusal safety, with a summary trend across runs.

**Settings.** Provider, model names, temperature, retrieval depth and relevance threshold, approval rules, per run cost limit, daily budget and a demo fault injection rate. Stored locally in demo mode, in Supabase in production.

**About the build.** An in app page that explains the architecture, safety design and stack for reviewers.

## Screenshots

The images below were captured from the running demo. Replace them with your own captures after customizing.

| Screen | File |
| :--- | :--- |
| Overview dashboard | `docs/screenshots/overview.png` |
| Agent chat with citations and tool proposals | `docs/screenshots/chat.png` |
| Approvals queue | `docs/screenshots/approvals.png` |
| Runs log with run detail | `docs/screenshots/runs.png` |
| Evaluations | `docs/screenshots/evaluations.png` |
| Knowledge base | `docs/screenshots/knowledge.png` |

![Agent chat](docs/screenshots/chat.png)
![Approvals queue](docs/screenshots/approvals.png)
![Runs log](docs/screenshots/runs.png)
![Evaluations](docs/screenshots/evaluations.png)

## Architecture

```
 Browser (React client pages)
   Overview · Knowledge · Chat · Tools · Approvals · Runs · Evaluations · Settings · About
        │  fetch JSON
        ▼
 Next.js API routes (Node runtime, Zod validation on every input)
        │
        ├─▶ Agent orchestrator (src/lib/agent/agent.ts)
        │     1. Guardrails: injection, third party data, abuse
        │     2. Retrieval: BM25 + IDF coverage, blended with cosine when embeddings exist
        │     3. Provider resolution: settings, available keys, cost limits
        │     4. Generation
        │          Anthropic Messages API, manual tool loop   ┐
        │          OpenAI chat completions, function calling   ├─ withRetry: exponential
        │          Local extractive answerer + rule planner   ┘   backoff, every attempt logged
        │     5. Tool handler: validate args ▶ policy ▶ approval or idempotent execute
        │     6. Citations, confidence, status, tokens, cost, latency ▶ run record
        │
        ├─▶ Approval service: state machine + compare and set + idempotent execution
        ├─▶ Evaluation runner: test set through the agent in dry run mode
        └─▶ Metrics: overview aggregates and daily series
        │
        ▼
 Repository interface (src/lib/store/types.ts)
   ├─ MemoryStore: demo store, persisted to .data/demo-store.json
   └─ SupabaseStore: Postgres + pgvector (HNSW), RLS on, service key on server only
        │
        ▼
 Systems of record behind the tools
   Demo orders, customers and tickets here; your OMS, help desk and billing in production
```

**Request lifecycle for one chat message**

1. Guardrails run first. A blocked message is logged as `refused` and never reaches retrieval or a model.
2. Retrieval ranks chunks. Lexical scoring blends IDF weighted query coverage (an absolute 0 to 1 relevance) with BM25 relative to the best hit. With OpenAI embeddings, cosine similarity is blended in, and in Supabase the vector search is pushed down to pgvector.
3. Chunks below the relevance threshold are dropped. If nothing remains, the agent declines instead of guessing and opens a ticket.
4. The provider is chosen from settings and available keys, then checked against the per run cost limit and daily budget. Over the limit, the run falls back to local mode and the log says why.
5. With a model key, the model sees numbered context and four tools. Every tool call it makes passes through the same server side handler as local mode.
6. The run is stored with everything needed to audit it later.

## Safety design

* **The model proposes, the server decides.** Tool arguments are validated with Zod, and a server side policy assigns risk and decides whether approval is required. The model cannot skip approval.
* **Human in the loop for risky actions.** Refunds and account changes always create an approval request. Refunds above the chat limit are blocked outright and routed to a manager ticket.
* **Explicit approval state machine.** `pending ▶ approved ▶ executed | failed`, `pending ▶ rejected`, `failed ▶ approved` (retry). Rejected and executed are terminal. Invalid transitions return HTTP 409.
* **Rejected means never executed.** Only `approved` can reach an executor, and the SQL schema adds a check constraint so a rejected row can never carry an execution time.
* **Idempotency keys on every action.** Keys derive from the request scope, tool name and canonical JSON arguments. The ledger primary key makes the claim atomic, so double clicks, retried HTTP requests (send an `Idempotency-Key` header) and duplicate model tool calls return the stored result instead of acting twice.
* **Compare and set decisions.** An approval only updates if its status is unchanged, so two reviewers cannot both act on the same request.
* **Recheck at execution time.** Arguments are revalidated and policy is evaluated again after approval, because data and settings can change while a request waits.
* **Grounded answers.** The model is told to cite context numbers and to say it does not have enough information otherwise. Citations are parsed and mapped back to chunks.
* **Cost guardrails.** Preflight estimate against a per run limit and a daily budget.
* **Retries with backoff.** Exponential backoff with jitter on 408, 409, 429 and 5xx. SDK retries are turned off so every attempt is recorded in the run.
* **No secrets in code or in the browser.** Keys are read on the server only; the client receives booleans. Supabase tables have row level security enabled with no public policies.

## Quick start

Requirements: Node 20 or newer.

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:3000. The demo workspace seeds itself on first request.

With Docker:

```bash
docker compose up --build
```

The demo store is kept in a named volume. To start fresh, use **Settings ▶ Reset demo workspace** or remove the volume.

Copy the environment template only if you want real models or Supabase:

```bash
cp .env.example .env.local
```

## Demo mode explained

Demo mode is active whenever Supabase credentials are absent. It is labeled in the header, in the sidebar and on every seeded record.

What happens without any keys:

* **Data.** A fictional store, Northwind Outfitters, with six policy documents, eight orders, four customers, two weeks of conversations, approvals in every state and three evaluation runs. All of it is created on first start by running the **real local agent pipeline** with backdated timestamps, so every number on the dashboard comes from actual runs.
* **Retrieval.** Lexical BM25 with IDF weighted coverage, a small stemmer and a synonym map.
* **Answers.** An extractive answerer selects the sentences that best cover the question, weighting rare terms, and attaches a citation marker to each.
* **Tools.** A transparent rule based planner detects order numbers, refund requests, account changes and requests for a human. Everything after planning (policy, approvals, idempotency, execution) is the same code path real models use.
* **Cost.** Actual spend is $0. Each run also records a projected cost: what the same prompt and answer tokens would cost on the configured model, using estimated token counts that are labeled as estimates.
* **Retries.** The fault injection setting injects labeled transient failures into the generation step so you can watch retry with backoff in the runs log. A few seeded runs used it, and one exhausted its retries to show the error path.

## Using real models

| Variable | Effect |
| :--- | :--- |
| `ANTHROPIC_API_KEY` | Answers and tool calling with Claude (default model `claude-opus-5-5`). Uses the Messages API with a manual tool loop so every call passes the approval gate. Temperature is not sent because current Claude models manage sampling themselves. |
| `OPENAI_API_KEY` | Answers and function calling with OpenAI (default `gpt-4.1-mini`), and embeddings with `text-embedding-3-small` for vector retrieval. |
| `ANTHROPIC_MODEL`, `OPENAI_MODEL`, `OPENAI_EMBEDDING_MODEL` | Default model overrides. Models can also be changed in Settings. |

With both keys, Anthropic answers and OpenAI provides embeddings. Token counts then come from provider usage and cost uses the price table in `src/lib/cost/pricing.ts`. Check that table against the providers' current pricing pages before relying on the numbers.

Seed runs always use local mode so the demo never spends money. When an OpenAI key is present, seeded documents are embedded once so vector retrieval works immediately.

## Deploying to Vercel and Supabase

1. **Create a Supabase project.** In the SQL editor, run `supabase/schema.sql`. It enables `pgvector`, creates tables for documents, chunks (with an HNSW index), runs, approvals, the action ledger, evaluations, settings and the demo commerce tables, adds the `match_chunks` function and turns on row level security.
2. **Collect credentials.** From Project Settings ▶ API, copy the project URL and the service role key. The service role key is used on the server only and must never be exposed to the browser.
3. **Import the repository in Vercel.** Framework preset: Next.js. Build command `npm run build`.
4. **Set environment variables** in Vercel: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `WORKSPACE_ID`, and optionally `ANTHROPIC_API_KEY` and `OPENAI_API_KEY`.
5. **Seed sample data (optional).** Set `ALLOW_SEED=true`, deploy, then call `POST /api/demo/reset` once (or use the Settings button). Set `ALLOW_SEED` back to `false` afterwards.
6. **Deploy.** Every screen now reads and writes Supabase.

Without Supabase variables a Vercel deployment still runs in demo mode, but serverless instances keep the demo store in memory only, so data resets when an instance is recycled. Use Supabase for anything persistent.

The `chunks.embedding` column is `vector(1536)`, which matches `text-embedding-3-small`. If you switch embedding models, change the dimension in the schema to match.

## Project structure

```
src/
  app/                    Pages (App Router) and API route handlers
    api/                  chat, documents, search, runs, approvals, tools, evaluations, settings, overview, status, demo/reset
  components/             Shell, UI primitives, charts
  lib/
    agent/                Orchestrator, guardrails, prompts, local tool planner
    approvals/            State machine and decision service
    cost/                 Price table and cost calculation
    domain/               Typed domain model, settings defaults, Zod schemas
    evals/                Test set, scoring, runner
    knowledge/            Document ingestion (chunk, embed, store)
    llm/                  Anthropic and OpenAI tool loops, embeddings, retry with backoff
    metrics/              Overview aggregation
    rag/                  Tokenizer, chunker, hybrid retrieval, extractive answerer
    seed/                 Demo documents, fixtures and seeder
    store/                Repository interface, demo store, Supabase store
    tools/                Tool catalog and policy, executors, idempotency ledger
supabase/schema.sql       Postgres + pgvector schema with RLS
tests/                    Vitest unit and integration tests
Dockerfile, docker-compose.yml
```

## Testing and quality checks

```bash
npm run typecheck
```

```bash
npm run lint
```

```bash
npm test
```

```bash
npm run build
```

Or all four in sequence:

```bash
npm run check
```

The test suite covers:

* **Chunking:** heading aware splits, size limits, sentence aligned overlap, hard splits, decimal safe sentence splitting, invalid options.
* **Retrieval scoring:** BM25 ordering, absolute coverage, synonym expansion, cosine math and normalization, hybrid ranking, extractive citations.
* **Approval state transitions:** every legal and illegal transition, terminal states, execution only from approved, approve twice executes once, rejected never executes, policy blocks, failure then retry.
* **Idempotency:** key stability under argument reordering, one execution per key, concurrent claim rejection, retry after failure, lost race handling, retried chat requests not creating duplicate tickets.
* **Cost calculation:** per million pricing, local mode, unknown models, invalid input, rounding, daily budget and per run limit fallbacks.
* **Retry, scoring and guardrails:** backoff schedule, non retryable errors, eval metrics, summary, injection and privacy detection, and a full seed integration test.

## Interview talking points

* **Why a manual tool loop instead of an SDK runner?** Every tool call must pass validation, policy, approval and idempotency on the server. A manual loop gives one choke point, and the model only ever sees whether an action executed, was queued, or was blocked.
* **Where safety actually lives.** Not in the prompt. The prompt asks the model to cite and to treat refunds as proposals, but the guarantees come from code: the policy function, the state machine, the compare and set update, the ledger primary key and a database check constraint.
* **Idempotency design.** Keys are deterministic from scope, tool and canonical arguments. The ledger distinguishes in progress, succeeded and failed, so a crash mid execution blocks duplicates while still allowing a deliberate retry. The same mechanism covers model retries, HTTP retries and double clicks.
* **Honest observability.** Each run records whether tokens came from the provider or were estimated, actual versus projected cost, and every attempt including injected faults. Demo data is generated by the real pipeline, not hand written.
* **Retrieval trade offs.** BM25 alone gives relative scores, which make refusal thresholds unreliable. Adding IDF weighted coverage gives an absolute relevance signal for the "decline instead of guess" rule. Embeddings improve recall for paraphrases and are blended rather than replacing lexical search.
* **Evaluation as a product feature.** The same agent code runs the test set in dry run mode, so evaluations measure what customers get without side effects. The seeded trend shows quality rising as the knowledge base grows, which is the story a business wants to see.
* **Graceful degradation.** No key, budget exhausted, per run limit exceeded or embedding failure all fall back to a working local path and say so in the log.
* **Production path.** One repository interface with a local store and a Supabase store, pgvector with an HNSW index, row level security, service key on the server only, Docker image built from Next.js standalone output.
* **What I would add next.** Authentication and per workspace roles for reviewers, streaming responses, a queue for long running actions, LLM graded evaluations alongside the deterministic ones, and OpenTelemetry traces.

## Known limitations

* Single workspace per deployment (selected by `WORKSPACE_ID`); there is no login or reviewer role system yet.
* The demo commerce backend stands in for real order, help desk and billing systems.
* Local mode answers are extractive, so they can include an adjacent sentence that is related but not needed.
* Price tables are static and should be checked against current provider pricing.
* The Supabase store has been written against the schema in this repo but is not exercised by the automated tests, which run against the demo store.
