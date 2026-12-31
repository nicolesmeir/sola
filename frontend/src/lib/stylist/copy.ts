/** Stylist page copy and pure helpers (unit-tested). */

/** Starter prompts from the Stitch screen. Each fills the message box with a ready sentence. */
export const OCCASIONS = [
  { label: "University", prompt: "I have classes on campus today. Something comfortable but put-together." },
  { label: "Dinner", prompt: "I'm going out for dinner tonight. Something elegant but relaxed." },
  { label: "Casual Day", prompt: "It's a casual day. Something easy and comfortable that still feels like me." },
] as const;

/** "Good morning" / "Good afternoon" / "Good evening" for the student's local hour. */
export function greetingFor(hour: number) {
  if (hour >= 5 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 18) return "Good afternoon";
  return "Good evening";
}

/**
 * SOLA's reply in the preview (onboarding not finished). Outfit generation requires a
 * finished onboarding (checked by the backend), so SOLA never invents an outfit here.
 */
export function stylistReply() {
  return "Let's finish your style setup first: then I can style you from your own wardrobe.";
}
