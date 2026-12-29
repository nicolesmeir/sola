/**
 * What the wardrobe page tells a student after an upload that SOLA couldn't tag
 * (pure, so unit tests can import it). Same values as `Tagging` in backend/src/routes/wardrobe.ts.
 */
export type Tagging = "tagged" | "off" | "limit" | "unrecognized" | "unavailable" | "paused";

/**
 * The note for each untagged outcome. "paused" (a money-related refusal) and "unavailable"
 * (a technical failure) read the same calm way: no budgets, amounts, providers or errors.
 */
export const TAGGING_NOTE: Record<Exclude<Tagging, "tagged" | "off">, string> = {
  limit: "SOLA has reached today's automatic tagging limit, so please choose the type yourself.",
  unrecognized: "SOLA couldn't recognize a piece, so please choose its type.",
  unavailable: "Automatic tagging didn't respond, so please choose the type yourself.",
  paused:
    "Automatic clothing recognition is temporarily unavailable. You can still add your piece manually by selecting its name, type and colors.",
};
