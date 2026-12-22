/**
 * Outfit requests, outfits and selections. Every function takes the signed-in user's id
 * from the verified session and touches only that user's rows (outfits.db.test.ts).
 */
import type { ValidOutfit } from "../../domain/outfits.js";
import type { Db } from "../pool.js";

export type RequestStatus = "pending" | "success" | "insufficient" | "error";
export type SavedOutfit = ValidOutfit & { id: string };

export async function createRequest(db: Db, userId: string, text: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into outfit_requests (user_id, request_text) values ($1, $2) returning id",
    [userId, text],
  );
  return rows[0].id;
}

export async function finishRequest(db: Db, userId: string, requestId: string, status: RequestStatus, weather: unknown = null) {
  await db.query("update outfit_requests set status = $3, weather = $4 where id = $2 and user_id = $1", [
    userId,
    requestId,
    status,
    weather === null ? null : JSON.stringify(weather),
  ]);
}

export async function saveOutfits(db: Db, userId: string, requestId: string, outfits: ValidOutfit[]): Promise<SavedOutfit[]> {
  const saved: SavedOutfit[] = [];
  for (const o of outfits) {
    const { rows } = await db.query<{ id: string }>(
      `insert into outfits (user_id, request_id, item_ids, title, explanation)
       select $1, $2, $3::uuid[], $4, $5
        where exists (select 1 from outfit_requests where id = $2 and user_id = $1)
       returning id`,
      [userId, requestId, o.itemIds, o.title, o.explanation],
    );
    if (rows[0]) saved.push({ ...o, id: rows[0].id });
  }
  return saved;
}

/**
 * Marks one of the student's outfits as the one she's wearing (and unmarks the others
 * from the same request). Returns how long after the request she chose, or null if the
 * outfit isn't hers.
 */
export async function selectOutfit(db: Db, userId: string, outfitId: string): Promise<{ requestId: string; seconds: number } | null> {
  const { rows } = await db.query<{ request_id: string; seconds: number }>(
    `with picked as (
       update outfits set selected = true, selected_at = now()
        where id = $2 and user_id = $1
        returning request_id
     ), others as (
       update outfits set selected = false, selected_at = null
        where user_id = $1 and request_id = (select request_id from picked) and id <> $2
     )
     select p.request_id, extract(epoch from now() - r.created_at)::int as seconds
       from picked p join outfit_requests r on r.id = p.request_id and r.user_id = $1`,
    [userId, outfitId],
  );
  return rows[0] ? { requestId: rows[0].request_id, seconds: rows[0].seconds } : null;
}
