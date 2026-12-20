import { z } from "zod";

export const credentialsSchema = z.object({
  email: z.email("Please enter a valid email address."),
  password: z.string().min(8, "Your password needs at least 8 characters."),
});

export const signupSchema = credentialsSchema.extend({
  name: z.string().trim().min(1, "Please tell us your first name.").max(40),
});

/** Maps auth-provider error messages to copy that's safe and friendly to show users. */
export function friendlyAuthError(message: string) {
  if (/invalid login credentials/i.test(message)) return "That email and password don't match.";
  if (/already registered/i.test(message)) return "An account with this email already exists — try logging in.";
  if (/email not confirmed/i.test(message)) return "Please confirm your email first — check your inbox.";
  return "Something went wrong. Please try again.";
}
