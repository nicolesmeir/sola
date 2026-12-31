-- Onboarding step 3 + My Wardrobe, and separate AI usage counters.

-- Usage counters per feature, and test (fake AI) runs kept apart from live students:
--   [test:][tag:](global | user:<uuid>)
-- 'global' / 'user:<uuid>' stay the live style-analysis counters from 0004.
alter table ai_usage_daily drop constraint ai_usage_daily_scope_check;
alter table ai_usage_daily add constraint ai_usage_daily_scope_check
  check (scope ~ '^(test:)?(tag:)?(global|user:[0-9a-f-]{36})$');

-- A piece can be saved before it has a type (AI tagging off, limit reached, or not
-- recognized): the student picks it. Items without a type don't count towards setup.
alter table clothing_items alter column category drop not null;

-- True when the type/colors/name came from AI tagging (and the student kept them).
alter table clothing_items add column ai_tagged boolean not null default false;
