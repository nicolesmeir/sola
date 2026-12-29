/**
 * Inspiration photos and the AI style summary (style_profiles). Every function takes the
 * signed-in user's id from the verified session and touches only that user's row;
 * inspiration.db.test.ts checks the isolation.
 */
import { analyzedLooks, type StyleSummary } from "../../domain/style-summary.js";
import type { Db } from "../pool.js";

export type StyleState = {
  photos: string[];
  /**
   * The looks the AI analyzes: every look, or, for a student who still has more than 8 from
   * before the 3–8 limit, the (up to) 8 she chose. Gallery order.
   */
  analyzed: string[];
  /** The raw choice in inspiration_selected (only used while she has more than 8 looks). */
  chosen: string[];
  questionnaire: Record<string, string[]>;
  summary: StyleSummary | null;
  summaryHash: string | null;
  /** When the saved summary was made (ISO string), or null. */
  summaryAt: string | null;
};

export async function getStyleState(db: Db, userId: string): Promise<StyleState | null> {
  const { rows } = await db.query<{
    inspiration_paths: string[];
    inspiration_selected: string[];
    questionnaire: Record<string, string[]>;
    ai_summary: StyleSummary | null;
    ai_summary_hash: string | null;
    ai_summary_at: Date | null;
  }>(
    "select inspiration_paths, inspiration_selected, questionnaire, ai_summary, ai_summary_hash, ai_summary_at from style_profiles where user_id = $1",
    [userId],
  );
  const r = rows[0];
  return r
    ? {
        photos: r.inspiration_paths,
        analyzed: analyzedLooks(r.inspiration_paths, r.inspiration_selected),
        // Gallery order, and only looks that are still in the gallery.
        chosen: r.inspiration_paths.filter((p) => r.inspiration_selected.includes(p)),
        questionnaire: r.questionnaire,
        summary: r.ai_summary,
        summaryHash: r.ai_summary_hash,
        summaryAt: r.ai_summary_at ? r.ai_summary_at.toISOString() : null,
      }
    : null;
}

/**
 * Adds a photo if the student has fewer than `max`. Atomic, so parallel uploads can't exceed
 * the cap. Every look is analyzed, so there is nothing to choose. The saved summary is kept
 * (My Style shows it as out of date until the student re-analyzes; the input hash no longer
 * matches). Returns false when full or when the user has no style profile.
 */
export async function addInspirationPhoto(db: Db, userId: string, key: string, max: number): Promise<boolean> {
  const { rowCount } = await db.query(
    `update style_profiles
        set inspiration_paths = array_append(inspiration_paths, $2),
            updated_at = now()
      where user_id = $1 and cardinality(inspiration_paths) < $3`,
    [userId, key, max],
  );
  return rowCount === 1;
}

/** Removes one of the student's own photos (summary kept, now out of date). False if it isn't hers. */
export async function removeInspirationPhoto(db: Db, userId: string, key: string): Promise<boolean> {
  const { rowCount } = await db.query(
    `update style_profiles
        set inspiration_paths = array_remove(inspiration_paths, $2),
            inspiration_selected = array_remove(inspiration_selected, $2),
            updated_at = now()
      where user_id = $1 and $2 = any(inspiration_paths)`,
    [userId, key],
  );
  return rowCount === 1;
}

/**
 * For a student with more than `max` looks (uploaded before the 3–8 limit): chooses which of
 * her own looks (at most `max`, no duplicates) the AI analyzes. Refused once she has `max` or
 * fewer, because then every look is analyzed. Returns false if the choice isn't valid
 * (nothing is changed).
 */
export async function setAnalysisSelection(db: Db, userId: string, keys: readonly string[], max: number): Promise<boolean> {
  if (new Set(keys).size !== keys.length || keys.length > max) return false;
  const { rowCount } = await db.query(
    `update style_profiles set inspiration_selected = $2::text[], updated_at = now()
      where user_id = $1 and $2::text[] <@ inspiration_paths and cardinality(inspiration_paths) > $3`,
    [userId, keys, max],
  );
  return rowCount === 1;
}

export async function saveStyleSummary(db: Db, userId: string, summary: StyleSummary, inputHash: string): Promise<boolean> {
  const { rowCount } = await db.query(
    `update style_profiles
        set ai_summary = $2, ai_summary_hash = $3, ai_summary_at = now(), updated_at = now()
      where user_id = $1`,
    [userId, JSON.stringify(summary), inputHash],
  );
  return rowCount === 1;
}
