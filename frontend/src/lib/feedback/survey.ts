/**
 * The pilot's satisfaction survey (Google Form in the team account solaoutfits@gmail.com,
 * with the team members as editors). Anonymous: no name, email or Google sign-in. It measures
 * two pilot targets the app can't log: satisfaction (>= 80% rate 4/5+) and the minutes a student
 * reports before and with SOLA (for "time saved"). See docs/PILOT_SURVEY.md.
 */
export const SURVEY_URL =
  "https://docs.google.com/forms/d/e/1FAIpQLScg4dtvH4gRdmTynXdpvDpbeus1MqXiw3LMw3IKkGZQtvO6CQ/viewform";

/** Only a Google Forms address over https may be linked as the survey. */
export function isSurveyUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && u.hostname === "docs.google.com" && /^\/forms\/d\/e\/[\w-]+\/viewform$/.test(u.pathname);
  } catch {
    return false;
  }
}
