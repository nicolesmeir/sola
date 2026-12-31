/** Pilot-metric events (CLAUDE.md "Pilot metrics"). The app role can write them but not read them. */
import type { Db } from "../pool.js";

export const EVENT_NAMES = [
  "item_uploaded",
  "outfit_request_success",
  "outfit_request_failure",
  "outfit_selected",
  "onboarding_completed",
] as const;
export type EventName = (typeof EVENT_NAMES)[number];

export async function recordEvent(db: Db, userId: string, name: EventName, props: Record<string, unknown> = {}) {
  await db.query("insert into events (user_id, name, props) values ($1, $2, $3)", [userId, name, JSON.stringify(props)]);
}
