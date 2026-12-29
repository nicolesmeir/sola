/**
 * Team-handled password reset (pilot). SOLA sends no email, so a student who forgot her
 * password writes to the team inbox from her account's email address. A team member runs
 *
 *   npm run db:reset-password -w backend -- student@example.com
 *
 * which sets a one-off temporary password, signs her out everywhere, and prints the
 * password once, for the reply to that same address. Runbook: docs/PASSWORD_RESET.md.
 *
 * Better Auth does the hashing and writing (its own hash format and tables), so a reset
 * account signs in exactly like any other.
 */
import { randomInt } from "node:crypto";
import { z } from "zod";
import type { Auth } from "./auth.js";

/** No 0/o, 1/l/i: the password is read from an email and typed on a phone. */
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

/** e.g. "sola-k7mq-3xtd-wp9e": 12 random characters (about 59 bits), easy to type. */
export function temporaryPassword(pick: (max: number) => number = randomInt): string {
  const group = () => Array.from({ length: 4 }, () => ALPHABET[pick(ALPHABET.length)]).join("");
  return `sola-${group()}-${group()}-${group()}`;
}

/** Better Auth stores emails in lowercase. Returns null for anything that isn't an email. */
export function normalizeEmail(raw: string | undefined): string | null {
  const email = raw?.trim().toLowerCase() ?? "";
  return z.email().max(254).safeParse(email).success ? email : null;
}

export type ResetResult =
  | { status: "reset"; password: string; sessionsEnded: number }
  | { status: "not-found" }
  | { status: "no-password-login" };

/** Gives the account a new password and ends all of its sessions. Touches no other account. */
export async function resetPassword(auth: Auth, email: string, password = temporaryPassword()): Promise<ResetResult> {
  const ctx = await auth.$context;
  const found = await ctx.internalAdapter.findUserByEmail(email, { includeAccounts: true });
  if (!found) return { status: "not-found" };
  if (!found.accounts.some((a) => a.providerId === "credential")) return { status: "no-password-login" };

  await ctx.internalAdapter.updatePassword(found.user.id, await ctx.password.hash(password));
  // Whoever is signed in now (maybe not her) is signed out.
  const sessions = await ctx.internalAdapter.listSessions(found.user.id);
  if (sessions.length) await ctx.internalAdapter.deleteSessions(sessions.map((s) => s.token));
  return { status: "reset", password, sessionsEnded: sessions.length };
}
