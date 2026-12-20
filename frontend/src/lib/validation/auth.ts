import { z } from "zod";

export const credentialsSchema = z.object({
  email: z.email("Please enter a valid email address."),
  password: z.string().min(8, "Your password needs at least 8 characters."),
});

export const signupSchema = credentialsSchema.extend({
  name: z.string().trim().min(1, "Please tell us your first name.").max(40),
});

/** Form copy the backend may echo back. Anything else from the backend is never shown. */
const OWN_MESSAGES = new Set([
  "Please tell us your first name.",
  "Please use a shorter first name.",
  "Please enter a valid email address.",
  "Your password needs at least 8 characters.",
  "Please use a shorter password.",
]);

/**
 * Maps an auth error (Better Auth error code or message, plus HTTP status) to copy that's
 * safe and friendly to show users. Unknown errors never leak their details.
 */
export function friendlyAuthError(codeOrMessage: string, status?: number) {
  if (status === 429) return "Too many attempts. Please wait a minute and try again.";
  if (/INVALID_EMAIL_OR_PASSWORD|invalid login credentials/i.test(codeOrMessage)) return "That email and password don't match.";
  if (/USER_ALREADY_EXISTS|already registered/i.test(codeOrMessage)) return "An account with this email already exists — try logging in.";
  if (/email not confirmed/i.test(codeOrMessage)) return "Please confirm your email first — check your inbox.";
  if (OWN_MESSAGES.has(codeOrMessage)) return codeOrMessage;
  return "Something went wrong. Please try again.";
}
