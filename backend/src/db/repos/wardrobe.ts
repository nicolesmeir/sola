/**
 * Wardrobe items (clothing_items). Every function takes the signed-in user's id from the
 * verified session and touches only that user's rows; wardrobe.db.test.ts checks isolation.
 */
import type { Category, StoredColor } from "../../domain/wardrobe.js";
import type { Db } from "../pool.js";
import type { TxDb } from "./ai-usage.js";

export type WardrobeItem = {
  id: string;
  imagePath: string;
  name: string;
  category: Category | null;
  colors: StoredColor[];
  aiTagged: boolean;
  userCorrected: boolean;
};

type Row = {
  id: string;
  image_path: string;
  name: string;
  category: Category | null;
  colors: StoredColor[];
  ai_tagged: boolean;
  user_corrected: boolean;
};

const COLUMNS = "id, image_path, name, category, colors, ai_tagged, user_corrected";
const toItem = (r: Row): WardrobeItem => ({
  id: r.id,
  imagePath: r.image_path,
  name: r.name,
  category: r.category,
  colors: r.colors,
  aiTagged: r.ai_tagged,
  userCorrected: r.user_corrected,
});

export async function listItems(db: Db, userId: string): Promise<WardrobeItem[]> {
  const { rows } = await db.query<Row>(`select ${COLUMNS} from clothing_items where user_id = $1 order by created_at, id`, [userId]);
  return rows.map(toItem);
}

export async function countItems(db: Db, userId: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>("select count(*)::int as n from clothing_items where user_id = $1", [userId]);
  return rows[0].n;
}

export type NewItem = { imagePath: string; category: Category | null; colors: StoredColor[]; name: string; aiTagged: boolean };

/**
 * Adds an item while the student has fewer than `max` (a soft cap: two simultaneous
 * uploads at the limit could both land). Returns null when full.
 */
export async function addItem(db: TxDb, userId: string, item: NewItem, max: number): Promise<WardrobeItem | null> {
  // The count and the insert run under a per-student lock (released at commit), so
  // simultaneous uploads at 99 pieces can't go past the cap. A transaction-level advisory
  // lock works through Neon's pooler and needs no extra grants.
  const client = await db.connect();
  try {
    await client.query("begin");
    await client.query("select pg_advisory_xact_lock(hashtextextended('sola:wardrobe:' || $1::text, 0))", [userId]);
    const { rows } = await client.query<Row>(
      `insert into clothing_items (user_id, image_path, category, colors, name, ai_tagged)
       select $1, $2, $3, $4, $5, $6
        where (select count(*) from clothing_items where user_id = $1) < $7
       returning ${COLUMNS}`,
      [userId, item.imagePath, item.category, item.colors, item.name, item.aiTagged, max],
    );
    await client.query("commit");
    return rows[0] ? toItem(rows[0]) : null;
  } catch (err) {
    await client.query("rollback").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export type ItemPatch = Partial<{ category: Category; colors: StoredColor[]; name: string }>;

/**
 * The student edits an item. If AI had tagged it, the item is marked user_corrected (the
 * pilot can see how often tags needed fixing). Returns null if it isn't hers.
 */
export async function updateItem(db: Db, userId: string, id: string, patch: ItemPatch): Promise<WardrobeItem | null> {
  const { rows } = await db.query<Row>(
    `update clothing_items
        set category = coalesce($3, category),
            colors = coalesce($4, colors),
            name = coalesce($5, name),
            user_corrected = user_corrected or ai_tagged
      where id = $2 and user_id = $1
      returning ${COLUMNS}`,
    [userId, id, patch.category ?? null, patch.colors ?? null, patch.name ?? null],
  );
  return rows[0] ? toItem(rows[0]) : null;
}

/** Deletes one of the student's items. Returns its photo key, or null if it isn't hers. */
export async function deleteItem(db: Db, userId: string, id: string): Promise<string | null> {
  const { rows } = await db.query<{ image_path: string }>(
    "delete from clothing_items where id = $2 and user_id = $1 returning image_path",
    [userId, id],
  );
  return rows[0]?.image_path ?? null;
}
