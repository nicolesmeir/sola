-- Onboarding step 2: AI style analysis of inspiration photos, with spending safeguards.
--
-- ai_usage_daily: one counter per scope per UTC day. Scope is 'global' or 'user:<uuid>'.
-- The backend reserves a slot atomically (insert … on conflict do update … where count <
-- limit), for the user (2/day) and globally (AI_GLOBAL_DAILY_LIMIT), before calling Claude.
create table ai_usage_daily (
  scope text not null check (scope = 'global' or scope ~ '^user:[0-9a-f-]{36}$'),
  day date not null,
  count integer not null default 0 check (count >= 0),
  primary key (scope, day)
);

-- ai_analysis_locks: at most one analysis per user at a time (double clicks, two tabs).
-- A plain row works through Neon's connection pooler, unlike session advisory locks.
create table ai_analysis_locks (
  user_id uuid primary key references "user" ("id") on delete cascade,
  started_at timestamptz not null default now()
);

-- The saved analysis is reused (no Claude call, no daily slot) while its input is unchanged:
-- SHA-256 of the photo keys + questionnaire answers + prompt version.
alter table style_profiles
  add column ai_summary_hash text,
  add column ai_summary_at timestamptz;
