/** Chat scrolling rules (kept pure so unit tests can import them). */

/** Within this many pixels of the end counts as "reading the latest messages". */
export const NEAR_BOTTOM_PX = 96;

export type ScrollMetrics = { scrollTop: number; scrollHeight: number; clientHeight: number };

export function isNearBottom({ scrollTop, scrollHeight, clientHeight }: ScrollMetrics, threshold = NEAR_BOTTOM_PX): boolean {
  return scrollHeight - scrollTop - clientHeight <= threshold;
}

/**
 * What to do when a message appears. Her own message always brings the conversation to
 * the end (she just sent it). SOLA's reply only scrolls into view if she was following
 * along at the end; if she had scrolled up to read, she isn't moved and gets a button.
 */
export function onNewMessage(from: "student" | "sola", wasNearBottom: boolean): "to-end" | "to-reply" | "stay" {
  if (from === "student") return "to-end";
  return wasNearBottom ? "to-reply" : "stay";
}
