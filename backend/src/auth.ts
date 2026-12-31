/**
 * Better Auth: email + password accounts, sessions and login-attempt limiting,
 * stored in Neon (tables from db/migrations/0001_auth.sql).
 *
 * The backend is private. Only the frontend's server code calls it, never the browser,
 * so the frontend relays the session cookie and passes the client IP and Origin along.
 */
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import type pg from "pg";
import { z } from "zod";
import { ensureProfile } from "./db/repos/profiles.js";
import { CLIENT_IP_HEADER } from "./http.js";

export { CLIENT_IP_HEADER };

/** Same rules and copy as the frontend form, enforced again here so no client can skip them. */
export const signUpSchema = z.object({
  name: z.string().trim().min(1, "Please tell us your first name.").max(40, "Please use a shorter first name."),
  email: z.email("Please enter a valid email address.").max(254),
  password: z.string().min(8, "Your password needs at least 8 characters.").max(128, "Please use a shorter password."),
});

export type AuthOptions = { db: pg.Pool; secret: string; baseURL: string };

export function createAuth({ db, secret, baseURL }: AuthOptions) {
  return betterAuth({
    appName: "SOLA",
    database: db,
    secret,
    baseURL,
    basePath: "/api/auth",
    trustedOrigins: [new URL(baseURL).origin],
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false, // pilot decision (2026-12-20): no email provider
      minPasswordLength: 8,
      maxPasswordLength: 128,
      autoSignIn: true,
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7, // 7 days
      updateAge: 60 * 60 * 24, // refreshed at most daily while in use
    },
    rateLimit: {
      enabled: true, // on in every environment, not just production
      storage: "database",
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/sign-up/email": { window: 60, max: 5 },
      },
    },
    advanced: {
      cookiePrefix: "sola",
      database: { generateId: "uuid" },
      ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] },
      defaultCookieAttributes: { httpOnly: true, sameSite: "lax", path: "/" },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/sign-up/email") return;
        const parsed = signUpSchema.safeParse(ctx.body);
        if (!parsed.success) throw new APIError("BAD_REQUEST", { message: parsed.error.issues[0].message });
        return { context: { body: { ...ctx.body, ...parsed.data } } };
      }),
    },
    databaseHooks: {
      user: {
        create: {
          // Replaces Supabase's handle_new_user trigger. GET /api/me repairs a missing profile.
          after: async (user) => {
            await ensureProfile(db, user.id, user.name);
          },
        },
      },
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;
