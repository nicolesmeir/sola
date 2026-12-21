/**
 * Inspiration photos and the AI style summary (style_profiles). Every function takes the
 * signed-in user's id from the verified session and touches only that user's row;
 * inspiration.db.test.ts checks the isolation.
 */
import type { StyleSummary } from "../../domain/style-summary.js";
import type { Db } from "../pool.js";

export type StyleState = {
  photos: string[];
  questionnaire: Record<string, string[]>;
  summary: StyleSummary | null;
  summaryHash: string | null;
};

export async function getStyleState(db: Db, userId: string): Promise<StyleState | null> {
  const { rows } = await db.query<{
    inspiration_paths: string[];
    questionnaire: Record<string, string[]>;
    ai_summary: StyleSummary | null;
    ai_summary_hash: string | null;
  }>("select inspiration_paths, questionnaire, ai_summary, ai_summary_hash from style_profiles where user_id = $1", [userId]);
  const r = rows[0];
  return r
    ? { photos: r.inspiration_paths, questionnaire: r.questionnaire, summary: r.ai_summary, summaryHash: r.ai_summary_hash }
    : null;
}

/**
 * Adds a photo if the student has fewer than `max`. Atomic, so parallel uploads can't
 * exceed the cap. Clears the summary (it no longer describes these photos).
 * Returns false when full or when the user has no style profile.
 */
export async function addInspirationPhoto(db: Db, userId: string, key: string, max: number): Promise<boolean> {
  const { rowCount } = await db.query(
    `update style_profiles
        set inspiration_paths = array_append(inspiration_paths, $2),
            ai_summary = null, ai_summary_hash = null, ai_summary_at = null, updated_at = now()
      where user_id = $1 and cardinality(inspiration_paths) < $3`,
    [userId, key, max],
  );
  return rowCount === 1;
}

/** Removes one of the student's own photos. Returns false if it isn't hers. */
export async function removeInspirationPhoto(db: Db, userId: string, key: string): Promise<boolean> {
  const { rowCount } = await db.query(
    `update style_profiles
        set inspiration_paths = array_remove(inspiration_paths, $2),
            ai_summary = null, ai_summary_hash = null, ai_summary_at = null, updated_at = now()
      where user_id = $1 and $2 = any(inspiration_paths)`,
    [userId, key],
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
