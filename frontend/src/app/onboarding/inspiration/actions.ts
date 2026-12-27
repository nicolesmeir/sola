"use server";

import { redirect } from "next/navigation";
import { backendFetch } from "@/lib/api/backend";
import { SESSION_EXPIRED_PATH, STEP_PATH } from "@/lib/onboarding/guard";
import type { InspirationPhoto, StyleSummary } from "@/lib/types";

/**
 * Onboarding step 2. The backend checks the session, the step, every photo and the AI
 * limits again; these actions only forward and turn failures into friendly copy.
 */
const MAX_ACTION_BYTES = 4 * 1024 * 1024;
const GENERIC = "Something went wrong. Please try again.";

async function errorOf(res: Response | null): Promise<string> {
  if (!res) return GENERIC;
  if (res.status === 401) redirect(SESSION_EXPIRED_PATH);
  const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
  return typeof body?.error === "string" ? body.error : GENERIC;
}

export async function uploadInspiration(
  form: FormData,
): Promise<{ photo: InspirationPhoto; selected: boolean; upToDate: boolean } | { error: string }> {
  const file = form.get("photo");
  if (!(file instanceof File) || file.size === 0) return { error: "Please choose a photo to upload." };
  if (file.size > MAX_ACTION_BYTES) return { error: "That photo is too large. Please use a smaller one." };

  const out = new FormData();
  out.append("photo", file, "look.jpg");
  const res = await backendFetch("/api/inspiration", { method: "POST", body: out }).catch(() => null);
  if (!res?.ok) return { error: await errorOf(res) };
  const { key, url, selected, upToDate } = (await res.json()) as InspirationPhoto & { selected: boolean; upToDate: boolean };
  return { photo: { key, url }, selected, upToDate };
}

/** Choose which looks (up to 8) the AI analyzes. The backend checks they're all hers. */
export async function chooseForAnalysis(keys: string[]): Promise<{ selected: string[]; upToDate: boolean } | { error: string }> {
  if (!Array.isArray(keys) || keys.length > 15 || keys.some((k) => typeof k !== "string" || k.length > 200)) {
    return { error: "Choose up to 8 of your own looks for the analysis." };
  }
  const res = await backendFetch("/api/inspiration/selection", { method: "PUT", body: { keys } }).catch(() => null);
  if (!res?.ok) return { error: await errorOf(res) };
  return (await res.json()) as { selected: string[]; upToDate: boolean };
}

export async function removeInspiration(key: string): Promise<{ ok: true; upToDate: boolean } | { error: string }> {
  if (typeof key !== "string" || key.length > 200) return { error: "Photo not found" };
  const res = await backendFetch("/api/inspiration", { method: "DELETE", body: { key } }).catch(() => null);
  if (!res?.ok) return { error: await errorOf(res) };
  const { upToDate } = (await res.json()) as { upToDate: boolean };
  return { ok: true, upToDate };
}

export type AnalyzeResult =
  | { summary: StyleSummary; reused: boolean; analysesLeft: number }
  | { error: string; analysesLeft?: number };

export async function analyzeStyle(): Promise<AnalyzeResult> {
  const res = await backendFetch("/api/onboarding/inspiration/analyze", { method: "POST", body: {} }).catch(() => null);
  if (res?.ok) return (await res.json()) as AnalyzeResult;
  if (!res) return { error: GENERIC };
  if (res.status === 401) redirect(SESSION_EXPIRED_PATH);
  const body = (await res.json().catch(() => null)) as { error?: unknown; analysesLeft?: unknown } | null;
  return {
    error: typeof body?.error === "string" ? body.error : GENERIC,
    ...(typeof body?.analysesLeft === "number" ? { analysesLeft: body.analysesLeft } : {}),
  };
}

/** Form action (works before the page hydrates), used with useActionState. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- useActionState passes the previous state
export async function completeInspiration(_prev: { error: string } | null): Promise<{ error: string } | null> {
  const res = await backendFetch("/api/onboarding/inspiration/complete", { method: "POST", body: {} }).catch(() => null);
  if (!res?.ok) return { error: await errorOf(res) };
  redirect(STEP_PATH.wardrobe);
}
