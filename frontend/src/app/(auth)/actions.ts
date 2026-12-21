"use server";

import { redirect } from "next/navigation";
import { backendFetch, clearAuthCookies, relayAuthCookies } from "@/lib/api/backend";
import {
  credentialsSchema,
  friendlyAuthError as friendly,
  signupSchema,
} from "@/lib/validation/auth";

/**
 * `values` re-fills the form after a failed attempt (React 19 resets forms when an action
 * finishes). Only non-secret fields are echoed back, never the password.
 */
export type AuthState = { error?: string; info?: string; values?: { email?: string; name?: string } } | undefined;

/** The typed email/name, trimmed and length-capped, for re-filling the form. */
function keep(form: FormData, fields: ("email" | "name")[]) {
  const values: { email?: string; name?: string } = {};
  for (const f of fields) {
    const v = form.get(f);
    if (typeof v === "string") values[f] = v.trim().slice(0, f === "email" ? 254 : 40);
  }
  return values;
}

/** Calls a Better Auth endpoint on the backend; returns friendly error copy, or null on success. */
async function authCall(path: string, body: unknown): Promise<string | null> {
  let res: Response;
  try {
    res = await backendFetch(path, { method: "POST", body });
  } catch {
    return friendly("backend unavailable");
  }
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { code?: string; message?: string };
    // Known error codes first (wrong password, duplicate email), then the form's own copy.
    const generic = friendly("");
    const byCode = friendly(err.code ?? "", res.status);
    return byCode !== generic ? byCode : friendly(err.message ?? "", res.status);
  }
  await relayAuthCookies(res);
  return null;
}

export async function signUp(_prev: AuthState, form: FormData): Promise<AuthState> {
  const values = keep(form, ["name", "email"]);
  const parsed = signupSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message, values };

  const error = await authCall("/api/auth/sign-up/email", parsed.data);
  if (error) return { error, values };
  redirect("/onboarding/style");
}

export async function logIn(_prev: AuthState, form: FormData): Promise<AuthState> {
  const values = keep(form, ["email"]);
  const parsed = credentialsSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message, values };

  const error = await authCall("/api/auth/sign-in/email", parsed.data);
  if (error) return { error, values };
  redirect("/stylist");
}

export async function logOut() {
  // End the session on the server, then always clear the browser's cookie.
  await backendFetch("/api/auth/sign-out", { method: "POST", body: {} }).catch(() => null);
  await clearAuthCookies();
  redirect("/");
}
