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
 * SOLA's reply in the preview. Outfit generation isn't built yet, and it will require a
 * finished onboarding, so SOLA never invents an outfit here.
 */
export function stylistReply(onboardingDone: boolean) {
  return onboardingDone
    ? "Outfit suggestions are coming next: SOLA will style you from your own wardrobe once outfit generation is ready."
    : "Let's finish your style setup first: then I can style you from your own wardrobe.";
}
