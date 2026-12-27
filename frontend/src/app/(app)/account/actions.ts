"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { backendFetch, clearAuthCookies, relayAuthCookies } from "@/lib/api/backend";
import { changePasswordSchema, deleteAccountSchema, friendlyAccountError, renameSchema } from "@/lib/account/forms";

export type AccountFormState = { error?: string; saved?: boolean } | undefined;

/** Calls a Better Auth endpoint on the backend. Returns friendly copy on failure, or null. */
async function authCall(path: string, body: unknown): Promise<string | null> {
  let res: Response;
  try {
    res = await backendFetch(path, { method: "POST", body });
  } catch {
    return "SOLA is waking up. Please try again in a moment.";
  }
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { code?: string; message?: string };
    return friendlyAccountError(err.code, err.message, res.status);
  }
  await relayAuthCookies(res);
  return null;
}

export async function renameAccount(_prev: AccountFormState, form: FormData): Promise<AccountFormState> {
  const parsed = renameSchema.safeParse({ name: form.get("name") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const error = await authCall("/api/auth/update-user", parsed.data);
  if (error) return { error };
  revalidatePath("/", "layout"); // the avatar and menu show the new name
  return { saved: true };
}

export async function changePassword(_prev: AccountFormState, form: FormData): Promise<AccountFormState> {
  const parsed = changePasswordSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { currentPassword, newPassword } = parsed.data;
  // The backend signs out her other devices and gives this one a new session cookie.
  const error = await authCall("/api/auth/change-password", { currentPassword, newPassword });
  return error ? { error } : { saved: true };
}

export async function deleteAccount(_prev: AccountFormState, form: FormData): Promise<AccountFormState> {
  const parsed = deleteAccountSchema.safeParse({ password: form.get("password") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const error = await authCall("/api/auth/delete-user", parsed.data);
  if (error) return { error };
  await clearAuthCookies(); // the account is gone either way: never leave a session cookie behind
  redirect("/goodbye");
}
