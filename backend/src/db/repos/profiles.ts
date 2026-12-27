/**
 * Profile, onboarding and questionnaire data. Every function takes the signed-in
 * user's id, which must come from the verified session and never from the client,
 * and touches only that user's rows. This replaces Supabase's row-level security,
 * and the isolation tests in profiles.db.test.ts guard it.
 */
import { ONBOARDING_ORDER, type OnboardingStep } from "../../domain/onboarding.js";
import type { Db } from "../pool.js";

export type Profile = { displayName: string | null; onboardingStep: OnboardingStep };

/** Creates the profile rows for a new user. Safe to call again (no-op if present). */
export async function ensureProfile(db: Db, userId: string, displayName: string | null): Promise<void> {
  await db.query(
    `with p as (
       insert into profiles (id, display_name) values ($1, $2) on conflict (id) do nothing
     )
     insert into style_profiles (user_id) values ($1) on conflict (user_id) do nothing`,
    [userId, displayName],
  );
}

/** Keeps the profile's display name in step with the account name (renamed on the Account page). */
export async function setDisplayName(db: Db, userId: string, displayName: string): Promise<void> {
  await db.query("update profiles set display_name = $2 where id = $1", [userId, displayName]);
}

export async function getProfile(db: Db, userId: string): Promise<Profile | null> {
  const { rows } = await db.query<{ display_name: string | null; onboarding_step: OnboardingStep }>(
    "select display_name, onboarding_step from profiles where id = $1",
    [userId],
  );
  return rows[0] ? { displayName: rows[0].display_name, onboardingStep: rows[0].onboarding_step } : null;
}

/**
 * Moves the user forward to `next`, never backwards. Returns the step the user is on
 * afterwards, or null if they have no profile.
 */
export async function advanceOnboarding(db: Db, userId: string, next: OnboardingStep): Promise<OnboardingStep | null> {
  await db.query(
    `update profiles set onboarding_step = $2
      where id = $1
        and array_position($3::text[], onboarding_step) < array_position($3::text[], $2::text)`,
    [userId, next, ONBOARDING_ORDER],
  );
  return (await getProfile(db, userId))?.onboardingStep ?? null;
}

export async function getQuestionnaire(db: Db, userId: string): Promise<Record<string, string[]>> {
  const { rows } = await db.query<{ questionnaire: Record<string, string[]> }>(
    "select questionnaire from style_profiles where user_id = $1",
    [userId],
  );
  return rows[0]?.questionnaire ?? {};
}

/** Saves already-validated answers. Returns false if the user has no style profile. */
export async function saveQuestionnaire(db: Db, userId: string, answers: Record<string, string[]>): Promise<boolean> {
  const { rowCount } = await db.query(
    "update style_profiles set questionnaire = $2, updated_at = now() where user_id = $1",
    [userId, JSON.stringify(answers)],
  );
  return rowCount === 1;
}

export type WeatherLocation = { city: string; lat: number; lon: number };

export async function getLocation(db: Db, userId: string): Promise<WeatherLocation | null> {
  const { rows } = await db.query<{ weather_city: string | null; weather_lat: number | null; weather_lon: number | null }>(
    "select weather_city, weather_lat, weather_lon from profiles where id = $1",
    [userId],
  );
  const r = rows[0];
  return r?.weather_city && r.weather_lat !== null && r.weather_lon !== null
    ? { city: r.weather_city, lat: r.weather_lat, lon: r.weather_lon }
    : null;
}

/** Saves (or with null, clears) the city the student chose for weather. */
export async function setLocation(db: Db, userId: string, loc: WeatherLocation | null): Promise<boolean> {
  const { rowCount } = await db.query(
    "update profiles set weather_city = $2, weather_lat = $3, weather_lon = $4 where id = $1",
    [userId, loc?.city ?? null, loc?.lat ?? null, loc?.lon ?? null],
  );
  return rowCount === 1;
}
