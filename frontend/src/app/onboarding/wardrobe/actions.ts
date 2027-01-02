"use server";

import { redirect } from "next/navigation";
import { backendFetch } from "@/lib/api/backend";
import { SESSION_EXPIRED_PATH, STEP_PATH } from "@/lib/onboarding/guard";
import type { WardrobeItem } from "@/lib/wardrobe/options";
import { DUPLICATE_PHOTO } from "@/lib/wardrobe/photo-hash";
import type { Tagging } from "@/lib/wardrobe/tagging";

/**
 * Wardrobe (onboarding step 3 and My Wardrobe), review (step 4), and skipping the style
 * analysis. The backend checks the session, the step and every value again; these only
 * forward and turn failures into friendly copy.
 */
const MAX_ACTION_BYTES = 4 * 1024 * 1024;
const GENERIC = "Something went wrong. Please try again.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

async function failureOf(res: Response | null): Promise<{ error: string; code?: string }> {
  if (!res) return { error: GENERIC };
  if (res.status === 401) redirect(SESSION_EXPIRED_PATH);
  const body = (await res.json().catch(() => null)) as { error?: unknown; code?: unknown } | null;
  return { error: typeof body?.error === "string" ? body.error : GENERIC, ...(typeof body?.code === "string" ? { code: body.code } : {}) };
}

const errorOf = async (res: Response | null) => (await failureOf(res)).error;

export type { Tagging };

/** `duplicate: true` when the backend says this photo is already in her wardrobe. */
export async function uploadPiece(form: FormData): Promise<{ item: WardrobeItem; tagging: Tagging } | { error: string; duplicate?: true }> {
  const file = form.get("photo");
  if (!(file instanceof File) || file.size === 0) return { error: "Please choose a photo to upload." };
  if (file.size > MAX_ACTION_BYTES) return { error: "That photo is too large. Please use a smaller one." };
  const out = new FormData();
  out.append("photo", file, "piece.jpg");
  const res = await backendFetch("/api/wardrobe", { method: "POST", body: out }).catch(() => null);
  if (!res?.ok) {
    const { error, code } = await failureOf(res);
    return code === DUPLICATE_PHOTO ? { error, duplicate: true } : { error };
  }
  return (await res.json()) as { item: WardrobeItem; tagging: Tagging };
}

export type PiecePatch = { category?: string; colors?: string[]; name?: string };

export async function updatePiece(id: string, patch: PiecePatch): Promise<{ item: WardrobeItem } | { error: string }> {
  if (!UUID.test(id)) return { error: "Item not found" };
  const res = await backendFetch(`/api/wardrobe/${id}`, { method: "PATCH", body: patch }).catch(() => null);
  if (!res?.ok) return { error: await errorOf(res) };
  return (await res.json()) as { item: WardrobeItem };
}

export async function deletePiece(id: string): Promise<{ ok: true } | { error: string }> {
  if (!UUID.test(id)) return { error: "Item not found" };
  const res = await backendFetch(`/api/wardrobe/${id}`, { method: "DELETE" }).catch(() => null);
  return res?.ok ? { ok: true } : { error: await errorOf(res) };
}

/* Form actions (work before the page hydrates), used with useActionState. */

// eslint-disable-next-line @typescript-eslint/no-unused-vars -- useActionState passes the previous state
export async function completeWardrobe(_prev: { error: string } | null): Promise<{ error: string } | null> {
  const res = await backendFetch("/api/onboarding/wardrobe/complete", { method: "POST", body: {} }).catch(() => null);
  if (!res?.ok) return { error: await errorOf(res) };
  redirect(STEP_PATH.review);
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars -- useActionState passes the previous state
export async function completeReview(_prev: { error: string } | null): Promise<{ error: string } | null> {
  const res = await backendFetch("/api/onboarding/review/complete", { method: "POST", body: {} }).catch(() => null);
  if (!res?.ok) return { error: await errorOf(res) };
  redirect(STEP_PATH.done);
}

/** "Continue without analysis for now": step 2 → wardrobe, without a style summary. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- useActionState passes the previous state
export async function skipAnalysis(_prev: { error: string } | null): Promise<{ error: string } | null> {
  const res = await backendFetch("/api/onboarding/inspiration/complete", { method: "POST", body: { skipAnalysis: true } }).catch(
    () => null,
  );
  if (!res?.ok) return { error: await errorOf(res) };
  redirect(STEP_PATH.wardrobe);
}
