-- Least-privilege access for the backend's runtime role (`sola_app` by default;
-- the migration runner sets `sola.app_role`, so tests can use a throwaway role).
-- Re-applied after every migration run (idempotent), so a role created later, or a
-- table added by a later migration, always ends up with exactly these rights.
-- Skipped when the role doesn't exist (e.g. a fresh database before
-- `npm run db:create-app-role -w backend`).
--
-- The role can read and write rows. It cannot create, alter or drop anything,
-- cannot read pilot events or the metric views, and cannot touch schema_migrations.
do $$
declare
  s text := current_schema();
  r text := coalesce(nullif(current_setting('sola.app_role', true), ''), 'sola_app');
begin
  if not exists (select 1 from pg_roles where rolname = r) then
    raise notice 'role % does not exist; skipping grants', r;
    return;
  end if;

  execute format('grant usage on schema %I to %I', s, r);
  execute format('revoke create on schema %I from %I', s, r);

  -- Start from nothing, then grant exactly what the app needs.
  execute format('revoke all on all tables in schema %I from %I', s, r);
  execute format('revoke all on all sequences in schema %I from %I', s, r);

  -- Better Auth tables
  execute format('grant select, insert, update, delete on %I."user", %I."session", %I."account", %I."verification", %I."rateLimit" to %I', s, s, s, s, s, r);

  -- App tables
  execute format('grant select, insert, update, delete on %I.profiles, %I.clothing_items, %I.style_profiles, %I.outfit_requests, %I.outfits, %I.chat_messages to %I', s, s, s, s, s, s, r);

  -- AI style analysis: daily usage counters and per-user locks (spending safeguards)
  execute format('grant select, insert, update, delete on %I.ai_usage_daily, %I.ai_analysis_locks to %I', s, s, r);

  -- Persistent AI budget ledger (reserve → settle or release)
  execute format('grant select, insert, update, delete on %I.ai_spend to %I', s, r);

  -- Pilot events: write-only (the identity column needs its sequence)
  execute format('grant insert on %I.events to %I', s, r);
  execute format('grant usage on all sequences in schema %I to %I', s, r);
end
$$;
