/**
 * "Forgot your password?" for the pilot. SOLA sends no email, so the student writes to the
 * team inbox from her account's address; the team replies to that address with a temporary
 * password (backend `npm run db:reset-password`, runbook docs/PASSWORD_RESET.md).
 */
export const TEAM_EMAIL = "solaoutfits@gmail.com";

/** Same promise as other requests to the team inbox. */
export const REPLY_DAYS = 7;

export const RESET_SUBJECT = "Reset my SOLA password";
export const RESET_BODY =
  "Hi SOLA team,\n\nI forgot my password. Please reset the password for the SOLA account that uses this email address.\n\nThank you!";

/** A mailto link with the subject and message already filled in. */
export function resetRequestHref(): string {
  const q = new URLSearchParams({ subject: RESET_SUBJECT, body: RESET_BODY });
  // mailto wants %20 for spaces, not "+".
  return `mailto:${TEAM_EMAIL}?${q.toString().replace(/\+/g, "%20")}`;
}
