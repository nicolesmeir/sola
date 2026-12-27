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
import { listPhotoKeys } from "./db/repos/account.js";
import { ensureProfile, setDisplayName } from "./db/repos/profiles.js";
import { CLIENT_IP_HEADER } from "./http.js";
import type { PhotoStorage } from "./storage/photos.js";

export { CLIENT_IP_HEADER };

/** Same rules and copy as the frontend form, enforced again here so no client can skip them. */
export const signUpSchema = z.object({
  name: z.string().trim().min(1, "Please tell us your first name.").max(40, "Please use a shorter first name."),
  email: z.email("Please enter a valid email address.").max(254),
  password: z.string().min(8, "Your password needs at least 8 characters.").max(128, "Please use a shorter password."),
});

/** Account page: renaming changes the first name only (no picture or other fields). */
export const renameSchema = z.strictObject({ name: signUpSchema.shape.name });

/** Account page: deleting always needs the password, never only a recent session. */
export const deleteAccountSchema = z.strictObject({
  password: z.string().min(1, "Please type your password to confirm.").max(128, "Please use a shorter password."),
});

/** Account page: the new password follows the sign-up rules, and other devices are signed out. */
export const changePasswordSchema = z.strictObject({
  currentPassword: z.string().min(1, "Please type your current password.").max(128, "Please use a shorter password."),
  newPassword: signUpSchema.shape.password,
});

export type AuthOptions = {
  db: pg.Pool;
  secret: string;
  baseURL: string;
  /** Where the student's photos live, so deleting her account deletes them too. */
  storage: PhotoStorage;
};

/** Validates a request body for an Account endpoint, with the form's own error copy. */
function validated<T extends z.ZodType>(schema: T, body: unknown): z.infer<T> {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new APIError("BAD_REQUEST", { message: parsed.error.issues[0].message });
  return parsed.data;
}

export function createAuth({ db, secret, baseURL, storage }: AuthOptions) {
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
        // Account page: these check the password, so they get the same limit as sign-in.
        "/change-password": { window: 60, max: 5 },
        "/delete-user": { window: 60, max: 5 },
        "/update-user": { window: 60, max: 10 },
      },
    },
    user: {
      deleteUser: {
        enabled: true,
        // Photos first: if the bucket can't delete them, the account stays and she can try again,
        // so no photo is ever left behind without an account. The rows go by "on delete cascade".
        beforeDelete: async (user) => {
          try {
            for (const key of await listPhotoKeys(db, user.id)) await storage.delete(key);
          } catch {
            throw new APIError("INTERNAL_SERVER_ERROR", { message: "We couldn't delete your photos. Please try again." });
          }
        },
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
        switch (ctx.path) {
          case "/sign-up/email":
            return { context: { body: { ...ctx.body, ...validated(signUpSchema, ctx.body) } } };
          case "/update-user":
            return { context: { body: validated(renameSchema, ctx.body) } };
          case "/change-password":
            return { context: { body: { ...validated(changePasswordSchema, ctx.body), revokeOtherSessions: true } } };
          case "/delete-user":
            return { context: { body: validated(deleteAccountSchema, ctx.body) } };
          case "/delete-user/callback":
          case "/change-email":
            // Email links and email changes aren't part of the pilot (no email provider).
            throw new APIError("NOT_FOUND", { message: "Not found" });
        }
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
        update: {
          // Renaming on the Account page: the app shows the profile's display name.
          after: async (user) => {
            if (user.name) await setDisplayName(db, user.id, user.name);
          },
        },
      },
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;
