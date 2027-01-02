"use server";

import { redirect } from "next/navigation";
import { backendFetch } from "@/lib/api/backend";
import { SESSION_EXPIRED_PATH } from "@/lib/onboarding/guard";
import type { Place, StylistAnswer, TodayWeather, WeatherLocation } from "@/lib/stylist/types";

/** The AI stylist. The backend checks the session, onboarding, limits and every outfit again. */
const GENERIC = "Something went wrong. Please try again.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

async function bodyOf(res: Response) {
  if (res.status === 401) redirect(SESSION_EXPIRED_PATH);
  return (await res.json().catch(() => null)) as Record<string, unknown> | null;
}

export async function askStylist(message: string): Promise<StylistAnswer> {
  const text = typeof message === "string" ? message.trim().slice(0, 500) : "";
  if (!text) return { kind: "error", message: "Tell me about your day, mood or occasion." };
  const res = await backendFetch("/api/stylist/outfits", { method: "POST", body: { message: text } }).catch(() => null);
  if (!res) return { kind: "error", message: GENERIC };
  const body = await bodyOf(res);
  if (res.ok && body) return body as unknown as StylistAnswer;
  return {
    kind: "error",
    message: typeof body?.error === "string" ? body.error : GENERIC,
    ...(body?.off === true ? { off: true } : {}),
    ...(typeof body?.requestsLeft === "number" ? { requestsLeft: body.requestsLeft } : {}),
  };
}

export async function chooseOutfit(id: string): Promise<{ ok: true } | { error: string }> {
  if (!UUID.test(id)) return { error: "Outfit not found" };
  const res = await backendFetch(`/api/outfits/${id}/select`, { method: "POST", body: {} }).catch(() => null);
  if (res?.ok) return { ok: true };
  const body = res ? await bodyOf(res) : null;
  return { error: typeof body?.error === "string" ? body.error : GENERIC };
}

export async function searchPlaces(query: string): Promise<{ places: Place[] } | { error: string }> {
  const q = typeof query === "string" ? query.trim().slice(0, 80) : "";
  if (q.length < 2) return { places: [] };
  const res = await backendFetch(`/api/weather/places?q=${encodeURIComponent(q)}`).catch(() => null);
  const body = res ? await bodyOf(res) : null;
  if (res?.ok && body) return { places: body.places as Place[] };
  return { error: typeof body?.error === "string" ? body.error : GENERIC };
}

export async function saveLocation(
  loc: WeatherLocation | null,
): Promise<{ location: WeatherLocation | null; today: TodayWeather | null } | { error: string }> {
  const res = await backendFetch("/api/profile/location", { method: "PUT", body: loc ?? { clear: true } }).catch(() => null);
  const body = res ? await bodyOf(res) : null;
  if (res?.ok && body)
    return { location: (body.location as WeatherLocation | null) ?? null, today: (body.today as TodayWeather | null) ?? null };
  return { error: typeof body?.error === "string" ? body.error : GENERIC };
}
