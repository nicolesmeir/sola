-- 1. Persistent AI budget (user decision 2026-12-26): every Claude call is recorded with
-- its cost in micro-dollars. Before a call the backend reserves the call's worst case
-- under a lock and refuses it if the total would pass AI_TOTAL_BUDGET_USD; after the call
-- the row is settled to the real cost (from the response's token usage), or deleted if
-- no answer came back (not billed). Survives restarts and redeploys; no user data.
create table ai_spend (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  feature text not null check (feature in ('analysis', 'tag', 'outfits')),
  model text not null,
  test boolean not null default false,              -- fake-AI runs, kept apart
  reserved_microusd bigint not null check (reserved_microusd >= 0),
  input_tokens integer check (input_tokens >= 0),
  output_tokens integer check (output_tokens >= 0),
  cost_microusd bigint check (cost_microusd >= 0),  -- null while the call is running
  settled_at timestamptz
);
create index ai_spend_test_idx on ai_spend (test);

-- 2. Inspiration: up to 15 looks in the gallery, of which the student chooses up to 8 for
-- the AI analysis (the rest are kept but not sent). Existing students had at most 8 looks,
-- so all of them start selected and their saved analyses stay up to date.
alter table style_profiles add column inspiration_selected text[] not null default '{}';
update style_profiles set inspiration_selected = inspiration_paths[1:8];
