# AgentOps Platform

AgentOps Platform is a learning and portfolio project that explores how a business could run an AI customer support agent without losing control of it. It was built by Adil Hussain.

It is a demo, not a finished product. It is not deployed anywhere, it has no login, and it should not be treated as production ready. The [Limits](#limits) section explains what has and has not been tested.

![Overview dashboard](docs/screenshots/overview.png)

## Contents

* [Purpose](#purpose)
* [The problem](#the-problem)
* [The approach](#the-approach)
* [Limits](#limits)
* [Running it locally](#running-it-locally)
* [Tests and checks](#tests-and-checks)
* [What each screen does](#what-each-screen-does)
* [Screenshots](#screenshots)
* [How it works](#how-it-works)
* [Using real model providers](#using-real-model-providers)
* [Supabase (untested)](#supabase-untested)
* [Project structure](#project-structure)

## Purpose

The goal was to build something small but complete that shows the boring, important parts of putting an AI agent in front of customers: keeping answers tied to real documents, stopping the agent from taking risky actions on its own, and recording enough about each run to understand what happened afterwards.

## The problem

A support agent that only chats is easy to build. Things get harder once it can act. If an agent can issue refunds or change a customer's account, a few questions come up straight away:

* How do you know an answer came from your own policies and not from the model's imagination?
* Who decides whether a refund is allowed, the model or your rules?
* What stops the same refund from going out twice when a request is retried or a button is clicked twice?
* How do you see what the agent did, what it cost and how long it took?
* How do you tell whether answer quality is getting better or worse as the documents change?

## The approach

The app is a single Next.js project with a small set of screens and API routes. In short:

* **Answers cite their sources.** The agent searches the knowledge documents first and attaches numbered citations to its answer. If nothing relevant is found, it says so and opens a ticket instead of guessing.
* **The model proposes, the server decides.** Every tool call is checked on the server. Order lookups and tickets run straight away. Refunds and account changes are never run by the agent; they go into an approval queue for a person to approve or reject.
* **Actions run at most once.** Every action gets an idempotency key, and a ledger records it, so a retry returns the stored result instead of acting again.
* **Every run is logged.** Each run stores the question, answer, citations, tool calls, tokens, cost, latency, outcome and each retry attempt.
* **Quality is measured.** A built in set of 14 test questions can be run against the agent, and each answer is scored for correctness, citations and safe refusals.

## Limits

Please read this before relying on anything in the repo.

* **The default demo needs no API keys.** With no keys set, the app uses a local search and answer mode that picks sentences from the documents. No model is called in this mode, and nothing pretends to be a model.
* **Real model providers need keys.** Anthropic and OpenAI are only used when `ANTHROPIC_API_KEY` or `OPENAI_API_KEY` is set. Those code paths have not been run against the real APIs as part of this repo's checks, so expect to do some debugging the first time.
* **The Supabase path is untested.** The Supabase store and `supabase/schema.sql` were written for a Postgres plus pgvector setup, but they have not been run against a real Supabase project. All automated tests use the local demo store.
* **The app is not deployed.** There is no live demo. Everything described here was checked by running it locally.
* **Write endpoints can change data.** There is no authentication. Anyone who can reach the server can call the API routes that write data:
  * `POST /api/chat` creates runs, tickets and approval requests, and spends money on model calls when keys are set
  * `POST /api/documents` and `DELETE /api/documents/{id}` add and remove knowledge
  * `POST /api/approvals/{id}` approves or rejects actions, which runs refunds and account changes against the demo data
  * `PUT /api/settings` changes approval rules and cost limits
  * `POST /api/evaluations` runs the evaluation set
  * `POST /api/demo/reset` wipes and reseeds the demo workspace (blocked on Supabase unless `ALLOW_SEED=true`)

  Do not expose this app publicly, and do not connect it to real systems or real customer data, without adding proper authentication, access control and a security review.
* **The data is fake.** The store, customers, orders and conversations are made up and labeled as demo data. The "orders" and "refunds" only change records inside the demo store.
* **Docker is lightly tested.** A `Dockerfile` and `docker-compose.yml` are included. The image was built and started once during development, but in a build environment that needed extra proxy settings, so the files as committed have not been verified end to end.
* **Prices are hand written.** Model prices live in `src/lib/cost/pricing.ts` and were not checked against the providers' current pricing pages. Cost numbers are estimates.
* **Local answers are rough.** The no key mode is extractive, so answers can include a nearby sentence that is related but not needed.
* **One workspace only.** There are no users, roles or multiple workspaces.

## Running it locally

You need Node 20 or newer (from `engines` in `package.json`).

```bash
npm install
```

```bash
npm run dev
```

Then open http://localhost:3000. The demo workspace seeds itself on the first request and is saved to `.data/demo-store.json`. To start over, use the reset button on the Settings screen, or stop the server and delete that file.

To run the production build instead:

```bash
npm run build
```

```bash
npm start
```

An environment template is included. You only need it for real model keys or Supabase:

```bash
cp .env.example .env.local
```

## Tests and checks

These scripts come from `package.json`:

```bash
npm test
```

```bash
npm run typecheck
```

```bash
npm run lint
```

```bash
npm run build
```

Or run all four in order:

```bash
npm run check
```

The tests use Vitest and live in `tests/`. They cover document chunking, search scoring, approval state changes, idempotency, cost calculation, retries, evaluation scoring, guardrails, settings validation and a full seed of the demo workspace. They run against the local demo store only.

## What each screen does

**Overview.** Run counts, resolution rate, latency, spend, pending approvals and the latest evaluation score, with charts over time.

**Knowledge base.** Paste text or upload a `.txt` or `.md` file, see the chunks it was split into, search them, and delete documents.

**Agent chat.** Ask a question as a customer. The answer shows citations, a confidence score, the mode used, latency, cost and any tools the agent ran or proposed.

**Tools and actions.** The four tools, the rules for each, the idempotency ledger, the demo orders and the tickets that were created.

**Approvals.** Pending refunds and account changes, with the customer request, the proposed action, the risk level and the exact payload. A reviewer can approve or reject with a note. Rejected actions never run.

**Runs log.** Every run with its inputs, outputs, citations, tool calls, tokens, cost, latency, status, errors and retry attempts.

**Evaluations.** Runs the 14 question test set through the agent without side effects and shows scores per question and over time.

**Settings.** Provider, models, temperature, search settings, approval rules, cost limits and a fault injection rate for testing retries. Saved in the local demo store.

**About.** A short in app explanation of how the project is put together.

## Screenshots

These were captured from the app running locally in demo mode, with no API keys.

![Agent chat](docs/screenshots/chat.png)
![Approvals queue](docs/screenshots/approvals.png)
![Runs log](docs/screenshots/runs.png)
![Evaluations](docs/screenshots/evaluations.png)
![Knowledge base](docs/screenshots/knowledge.png)

## How it works

```
Browser pages
   |  fetch JSON
   v
Next.js API routes  (inputs checked with Zod)
   |
   +--> Agent (src/lib/agent/agent.ts)
   |      1. Guardrails: prompt injection, other people's data, abuse
   |      2. Search: BM25 keyword ranking, plus embeddings if an OpenAI key is set
   |      3. Pick a provider from settings, keys and cost limits
   |      4. Answer with Anthropic, OpenAI or the local extractive mode
   |      5. Check each tool call: validate, apply policy, then run it or queue it for approval
   |      6. Save the run with citations, tokens, cost, latency and status
   |
   +--> Approvals: state machine, compare and set updates, run once execution
   +--> Evaluations: test set through the agent in dry run mode
   |
   v
Repository interface (src/lib/store/types.ts)
   * Demo store: in memory, saved to .data/demo-store.json  (used by default and by all tests)
   * Supabase store: Postgres plus pgvector  (written, not tested)
```

A few details that matter for safety:

* **Policy lives in code, not in the prompt.** Tool arguments are validated and a server side policy decides the risk level and whether approval is needed. Refunds above the configured maximum are blocked and sent to a manager ticket.
* **Approval states are strict.** An approval can go from pending to approved or rejected, and from approved to executed or failed. A failed action can be retried. Rejected and executed are final, and an invalid change returns HTTP 409.
* **Decisions use compare and set.** An approval only updates if its status has not changed, so two reviewers cannot both act on it.
* **Policy is checked again at execution.** Settings or data can change while a request waits, so the arguments and policy are checked again after approval.
* **Retries back off.** Model calls retry with exponential backoff on 408, 409, 429 and 5xx responses, and every attempt is recorded.
* **Keys stay on the server.** The browser only learns whether a key is configured.

## Using real model providers

Untested against the real APIs, as noted in [Limits](#limits).

| Variable | What it does |
| :--- | :--- |
| `ANTHROPIC_API_KEY` | Uses Claude for answers and tool calls. The default model is `claude-opus-5-5`. |
| `OPENAI_API_KEY` | Uses OpenAI for answers when it is chosen in Settings or when no Anthropic key is set, and `text-embedding-3-small` for embeddings. |
| `ANTHROPIC_MODEL`, `OPENAI_MODEL`, `OPENAI_EMBEDDING_MODEL` | Default model names. They can also be changed on the Settings screen. |

The seeded demo data is always created in local mode so it never spends money. With real keys, every chat message and evaluation run makes paid API calls, limited by the per run cost limit and daily budget in Settings.

## Supabase (untested)

The repo includes a Supabase store and `supabase/schema.sql`, which enables pgvector, creates the tables, adds a `match_chunks` search function and turns on row level security. The app switches to it when `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are set. None of this has been run against a real Supabase project, so treat it as a starting point. The service role key bypasses row level security, so it must only ever be used on the server, and the authentication warning in [Limits](#limits) applies even more here.

## Project structure

```
src/
  app/                Pages and API routes
  components/         Layout, UI pieces and charts
  lib/
    agent/            Agent, guardrails, prompts, local tool planner
    approvals/        Approval state machine and decisions
    cost/             Price table and cost calculation
    domain/           Types, default settings, Zod schemas
    evals/            Test set, scoring and runner
    knowledge/        Document ingestion
    llm/              Anthropic and OpenAI clients, embeddings, retries
    metrics/          Overview numbers
    rag/              Tokenizer, chunking, search, extractive answers
    seed/             Demo documents and fixtures
    store/            Repository interface, demo store, Supabase store
    tools/            Tool catalog, policy, executors, idempotency
supabase/schema.sql   Postgres and pgvector schema
tests/                Vitest tests
Dockerfile, docker-compose.yml
```
