-- AgentOps Platform: Supabase schema (Postgres + pgvector)
-- Run in the Supabase SQL editor or with: psql "$DATABASE_URL" -f supabase/schema.sql
-- Column names are the snake_case form of the TypeScript domain types in src/lib/domain/types.ts.

create extension if not exists vector;

-- Knowledge -------------------------------------------------------------------

create table if not exists documents (
  id            text primary key,
  workspace_id  text not null,
  title         text not null check (char_length(title) between 1 and 200),
  source        text not null check (source in ('seed', 'paste', 'upload')),
  content       text not null,
  chunk_count   integer not null default 0,
  char_count    integer not null default 0,
  is_demo       boolean not null default false,
  created_at    timestamptz not null default now()
);
create index if not exists documents_workspace_idx on documents (workspace_id, created_at desc);

create table if not exists chunks (
  id               text primary key,
  workspace_id     text not null,
  document_id      text not null references documents (id) on delete cascade,
  document_title   text not null,
  chunk_index      integer not null,
  content          text not null,
  token_count      integer not null,
  -- 1536 dimensions matches OpenAI text-embedding-3-small. Null in lexical mode.
  embedding        vector(1536),
  embedding_model  text,
  fts              tsvector generated always as (to_tsvector('english', content)) stored
);
create index if not exists chunks_document_idx on chunks (document_id, chunk_index);
create index if not exists chunks_workspace_idx on chunks (workspace_id);
create index if not exists chunks_fts_idx on chunks using gin (fts);
create index if not exists chunks_embedding_idx on chunks using hnsw (embedding vector_cosine_ops);

-- Cosine similarity search used by SupabaseStore.vectorSearch
create or replace function match_chunks(query_embedding vector(1536), match_count int, p_workspace_id text)
returns table (chunk_id text, similarity double precision)
language sql stable as $$
  select c.id, 1 - (c.embedding <=> query_embedding) as similarity
  from chunks c
  where c.workspace_id = p_workspace_id and c.embedding is not null
  order by c.embedding <=> query_embedding
  limit match_count;
$$;

-- Runs ------------------------------------------------------------------------

create table if not exists runs (
  id                  text primary key,
  workspace_id        text not null,
  created_at          timestamptz not null default now(),
  kind                text not null check (kind in ('chat', 'evaluation')),
  input               text not null,
  output              text not null default '',
  citations           jsonb not null default '[]',
  tool_calls          jsonb not null default '[]',
  mode                text not null check (mode in ('local', 'anthropic', 'openai')),
  model               text not null,
  embedding_mode      text not null check (embedding_mode in ('vector', 'lexical')),
  prompt_tokens       integer not null default 0,
  completion_tokens   integer not null default 0,
  token_source        text not null check (token_source in ('provider', 'estimated')),
  cost_usd            double precision not null default 0,
  projected_cost_usd  double precision not null default 0,
  latency_ms          integer not null default 0,
  status              text not null check (status in ('resolved', 'pending_approval', 'escalated', 'refused', 'error')),
  confidence          double precision not null default 0,
  attempts            jsonb not null default '[]',
  notes               jsonb not null default '[]',
  error               text,
  is_demo             boolean not null default false
);
create index if not exists runs_workspace_created_idx on runs (workspace_id, created_at desc);
create index if not exists runs_status_idx on runs (workspace_id, status);

-- Approvals -------------------------------------------------------------------

create table if not exists approvals (
  id                text primary key,
  workspace_id      text not null,
  run_id            text not null references runs (id) on delete cascade,
  tool_call_id      text not null,
  tool              text not null check (tool in ('order_lookup', 'create_ticket', 'issue_refund', 'account_change')),
  payload           jsonb not null,
  reasoning         text not null,
  risk              text not null check (risk in ('low', 'medium', 'high')),
  customer_request  text not null,
  status            text not null check (status in ('pending', 'approved', 'rejected', 'executed', 'failed')),
  idempotency_key   text not null,
  created_at        timestamptz not null default now(),
  decided_at        timestamptz,
  decided_by        text,
  decision_note     text,
  executed_at       timestamptz,
  execution_result  jsonb,
  error             text,
  is_demo           boolean not null default false,
  -- A rejected approval can never carry an execution.
  constraint rejected_never_executed check (status <> 'rejected' or executed_at is null)
);
create index if not exists approvals_queue_idx on approvals (workspace_id, status, created_at desc);
create unique index if not exists approvals_idem_idx on approvals (idempotency_key);

-- Idempotency ledger: the primary key is what makes double execution impossible.
create table if not exists action_ledger (
  idempotency_key  text primary key,
  workspace_id     text not null,
  tool             text not null,
  args             jsonb not null,
  status           text not null check (status in ('in_progress', 'succeeded', 'failed')),
  result           jsonb,
  error            text,
  attempts         integer not null default 1,
  created_at       timestamptz not null default now(),
  completed_at     timestamptz
);
create index if not exists action_ledger_workspace_idx on action_ledger (workspace_id, created_at desc);

-- Evaluations -----------------------------------------------------------------

create table if not exists eval_runs (
  id              text primary key,
  workspace_id    text not null,
  created_at      timestamptz not null default now(),
  mode            text not null,
  model           text not null,
  label           text not null,
  document_count  integer not null default 0,
  results         jsonb not null,
  summary         jsonb not null,
  cost_usd        double precision not null default 0,
  is_demo         boolean not null default false
);
create index if not exists eval_runs_workspace_idx on eval_runs (workspace_id, created_at);

-- Settings and demo commerce backend ----------------------------------------

create table if not exists workspace_settings (
  workspace_id  text primary key,
  settings      jsonb not null,
  updated_at    timestamptz not null default now()
);

create table if not exists demo_orders (
  id               text not null,
  workspace_id     text not null,
  customer_email   text not null,
  items            jsonb not null,
  total            double precision not null,
  status           text not null,
  carrier          text,
  tracking_number  text,
  placed_at        timestamptz not null,
  refunded_amount  double precision not null default 0 check (refunded_amount <= total),
  primary key (workspace_id, id)
);

create table if not exists demo_customers (
  email             text not null,
  workspace_id      text not null,
  name              text not null,
  shipping_address  text not null,
  plan              text not null,
  primary key (workspace_id, email)
);

create table if not exists support_tickets (
  id              text primary key,
  workspace_id    text not null,
  subject         text not null,
  description     text not null,
  priority        text not null,
  customer_email  text,
  run_id          text,
  created_at      timestamptz not null default now()
);

-- Row level security: the app uses the service role key on the server only.
-- With RLS on and no policies, the public anon key can read nothing.
alter table documents enable row level security;
alter table chunks enable row level security;
alter table runs enable row level security;
alter table approvals enable row level security;
alter table action_ledger enable row level security;
alter table eval_runs enable row level security;
alter table workspace_settings enable row level security;
alter table demo_orders enable row level security;
alter table demo_customers enable row level security;
alter table support_tickets enable row level security;
