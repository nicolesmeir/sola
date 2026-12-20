-- SOLA app tables, carried over from supabase/migrations/0001_init.sql.
-- Changes from the Supabase version:
--   * user_id references Better Auth's "user" table instead of auth.users.
--   * No row-level security policies tied to auth.uid(). Per-user isolation is
--     enforced by the backend: every query goes through backend/src/db/repos/*,
--     scoped to the session's user id, and covered by isolation tests. The
--     backend also connects as the restricted `sola_app` role (db/grants.sql).
--   * No handle_new_user trigger. The backend creates profiles/style_profiles
--     after sign-up (and on first /api/me if that ever failed).
--   * No storage.* policies. Photos move to Railway Buckets in a later stage.

-- ───────────────────────── profiles ─────────────────────────
create table profiles (
  id uuid primary key references "user" ("id") on delete cascade,
  display_name text,
  -- required onboarding (PRD §4.2): style → inspiration → wardrobe → review → done
  onboarding_step text not null default 'style'
    check (onboarding_step in ('style', 'inspiration', 'wardrobe', 'review', 'done')),
  created_at timestamptz not null default now()
);

-- ───────────────────────── clothing_items ─────────────────────────
create table clothing_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references "user" ("id") on delete cascade,
  image_path text not null,             -- object key: wardrobe/{user_id}/{uuid}.jpg
  name text not null default '',
  category text not null
    check (category in ('top', 'bottom', 'dress', 'outerwear', 'shoes', 'bag', 'accessory')),
  colors text[] not null default '{}',
  style_tags text[] not null default '{}',
  season text,                           -- e.g. 'all', 'warm', 'cold'
  formality text,                        -- 'casual' | 'smart-casual' | 'formal'
  ai_confidence real,
  user_corrected boolean not null default false,
  created_at timestamptz not null default now()
);
create index clothing_items_user_idx on clothing_items (user_id, created_at);

-- ───────────────────────── style_profiles ─────────────────────────
create table style_profiles (
  user_id uuid primary key references "user" ("id") on delete cascade,
  questionnaire jsonb not null default '{}'::jsonb,
  inspiration_paths text[] not null default '{}',   -- object keys: inspiration/{user_id}/{uuid}.jpg
  ai_summary jsonb,                                  -- {aesthetic, palette[], key_formulas[], summary}
  updated_at timestamptz not null default now()
);

-- ───────────────────────── chat + outfits ─────────────────────────
create table outfit_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references "user" ("id") on delete cascade,
  request_text text not null,
  status text not null default 'pending' check (status in ('pending', 'success', 'insufficient', 'error')),
  created_at timestamptz not null default now()
);
create index outfit_requests_user_idx on outfit_requests (user_id, created_at);

create table outfits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references "user" ("id") on delete cascade,
  request_id uuid not null references outfit_requests (id) on delete cascade,
  item_ids uuid[] not null,
  title text not null,
  occasion text,
  explanation text not null default '',
  collage_url text,                      -- unused in v1 (collages rendered client-side)
  selected boolean not null default false,
  selected_at timestamptz,
  created_at timestamptz not null default now()
);
create index outfits_request_idx on outfits (request_id);

create table chat_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references "user" ("id") on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  request_id uuid references outfit_requests (id) on delete set null,
  created_at timestamptz not null default now()
);
create index chat_messages_user_idx on chat_messages (user_id, created_at);

-- ───────────────────────── events (pilot metrics) ─────────────────────────
create table events (
  id bigint generated always as identity primary key,
  user_id uuid not null references "user" ("id") on delete cascade,
  name text not null,      -- item_uploaded | outfit_request_success | outfit_request_failure | outfit_selected | onboarding_completed
  props jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index events_name_idx on events (name, created_at);
