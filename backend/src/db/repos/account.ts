/**
 * Whole-account data for the Account page and account deletion. Like every repo, it takes
 * the signed-in user's id from the verified session and touches only that user's rows
 * (account.db.test.ts checks the isolation).
 */
import type { Db } from "../pool.js";

/** Every photo key the student owns: her clothing photos and her inspiration looks. */
export async function listPhotoKeys(db: Db, userId: string): Promise<string[]> {
  const { rows } = await db.query<{ key: string }>(
    `select image_path as key from clothing_items where user_id = $1
     union all
     select unnest(inspiration_paths) as key from style_profiles where user_id = $1`,
    [userId],
  );
  return rows.map((r) => r.key);
}

export type AccountSummary = { pieces: number; inspiration: number; outfits: number };

/** What deleting the account would remove, so the confirmation can say it plainly. */
export async function accountSummary(db: Db, userId: string): Promise<AccountSummary> {
  const { rows } = await db.query<{ pieces: string; inspiration: number | null; outfits: string }>(
    `select (select count(*) from clothing_items where user_id = $1) as pieces,
            (select cardinality(inspiration_paths) from style_profiles where user_id = $1) as inspiration,
            (select count(*) from outfits where user_id = $1) as outfits`,
    [userId],
  );
  const r = rows[0];
  return { pieces: Number(r?.pieces ?? 0), inspiration: r?.inspiration ?? 0, outfits: Number(r?.outfits ?? 0) };
}
