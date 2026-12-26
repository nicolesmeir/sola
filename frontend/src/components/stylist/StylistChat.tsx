"use client";

import Link from "next/link";
import { useId, useRef, useState, useSyncExternalStore } from "react";
import { askStylist, chooseOutfit } from "@/app/(app)/stylist/actions";
import { Icon } from "@/components/ui/Icon";
import { greetingFor, OCCASIONS, stylistReply } from "@/lib/stylist/copy";
import { weatherLine } from "@/lib/stylist/weather";
import type { DayWeather, Outfit, StylistStatus } from "@/lib/stylist/types";
import { LocationPicker } from "./LocationPicker";
import { OutfitCard } from "./OutfitCard";

const noSubscription = () => () => {};

type Message =
  | { id: number; from: "student"; text: string; time: string }
  | { id: number; from: "sola"; kind: "pending" }
  | { id: number; from: "sola"; kind: "text"; text: string; link?: { href: string; label: string } }
  | { id: number; from: "sola"; kind: "outfits"; text: string; requestId: string; weather: DayWeather | null; outfits: Outfit[] };

type Props = {
  name: string | null;
  onboardingDone: boolean;
  /** Where "Continue setup" goes (the student's current onboarding step). */
  setupHref: string;
  /** Stylist status (only once onboarding is done). */
  status: StylistStatus | null;
};

/**
 * AI Stylist (Stitch `sola_ai_stylist_homepage_simplified` + `outfit_recommendations_simplified`).
 * Students write naturally; the chips are shortcuts. Before onboarding is finished it's a
 * preview with a Continue setup prompt. Outfits only ever use the student's own pieces.
 */
export function StylistChat({ name, onboardingDone, setupHref, status }: Props) {
  // Time of day comes from the student's own clock; the server render says "Hello".
  const greeting = useSyncExternalStore(noSubscription, () => greetingFor(new Date().getHours()), () => "Hello");
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [left, setLeft] = useState(status?.requestsLeft ?? null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const inputId = useId();
  const nextId = useRef(0);
  const today = useSyncExternalStore(noSubscription, () => new Date().toISOString().slice(0, 10), () => "");

  const now = () => new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!text || busy) return;
    setDraft("");
    const studentMsg: Message = { id: nextId.current++, from: "student", text, time: now() };
    if (!onboardingDone) {
      setMessages((m) => [...m, studentMsg, { id: nextId.current++, from: "sola", kind: "text", text: stylistReply(), link: { href: setupHref, label: "Continue setup" } }]);
      return;
    }
    const pendingId = nextId.current++;
    setMessages((m) => [...m, studentMsg, { id: pendingId, from: "sola", kind: "pending" }]);
    setBusy(true);
    const res = await askStylist(text);
    setBusy(false);
    if ("requestsLeft" in res && typeof res.requestsLeft === "number") setLeft(res.requestsLeft);
    const reply: Message =
      res.kind === "outfits"
        ? { id: pendingId, from: "sola", kind: "outfits", text: res.message, requestId: res.requestId, weather: res.weather, outfits: res.outfits }
        : res.kind === "insufficient"
          ? { id: pendingId, from: "sola", kind: "text", text: res.message, link: { href: "/wardrobe", label: "Go to My Wardrobe" } }
          : { id: pendingId, from: "sola", kind: "text", text: res.message };
    setMessages((m) => m.map((x) => (x.id === pendingId ? reply : x)));
  }

  async function select(requestId: string, outfitId: string) {
    const res = await chooseOutfit(outfitId);
    if ("ok" in res) setSelected((s) => ({ ...s, [requestId]: outfitId }));
  }

  return (
    <div className="mx-auto flex min-h-[calc(100svh-13rem)] w-full max-w-5xl flex-col justify-between px-margin-mobile py-space-xl lg:px-margin">
      <header className="mb-space-xl flex flex-col items-center space-y-space-md text-center">
        <p className="label-caps inline-flex items-center gap-2 rounded-full border border-blush bg-blush-wash px-3 py-1 tracking-[0.2em] text-on-surface-variant">
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-blush-deep" />
          AI Stylist
        </p>
        <h1 className="max-w-2xl font-serif text-headline-lg-mobile tracking-tight md:text-headline-lg">
          {greeting}
          {name ? `, ${name}` : ""}. What are we dressing for today?
        </h1>
        <div className="flex flex-wrap items-center justify-center gap-space-sm pt-space-xs">
          {OCCASIONS.map((o) => (
            <button
              key={o.label}
              type="button"
              onClick={() => {
                setDraft(o.prompt);
                inputRef.current?.focus();
              }}
              className="group flex items-center gap-2 rounded-full border border-blush bg-surface-container-lowest px-space-md py-2.5 text-label-md text-on-surface shadow-sm transition-colors duration-300 hover:border-blush-deep hover:bg-blush-wash"
            >
              {o.label}
              <Icon name="north_east" size={16} className="text-blush-deep transition-transform group-hover:translate-x-0.5" />
            </button>
          ))}
        </div>
        {onboardingDone && status && (
          <div className="w-full space-y-2 pt-space-xs">
            <LocationPicker initial={status.location} />
            {!status.available && (
              <p className="text-body-sm text-on-surface-variant">
                <Icon name="info" size={14} className="mr-1 align-[-2px]" />
                SOLA&apos;s stylist isn&apos;t switched on yet. Your wardrobe and style are saved and ready for when it is.
              </p>
            )}
          </div>
        )}
      </header>

      <div aria-live="polite" className="mb-space-xl flex flex-1 flex-col justify-end space-y-space-lg">
        {messages.map((m) =>
          m.from === "student" ? (
            <div key={m.id} className="flex flex-col items-end pl-12 sm:pl-24">
              <div className="mb-1.5 flex items-center gap-2 pr-2">
                <span className="label-caps tracking-widest text-on-surface-variant">{name ?? "You"}</span>
                <span className="text-body-sm text-outline">{m.time}</span>
              </div>
              <div className="max-w-xl rounded-2xl rounded-tr-xs bg-surface-container-high px-space-lg py-space-md text-on-surface shadow-sm">
                <p className="text-body-lg leading-relaxed whitespace-pre-wrap">{m.text}</p>
              </div>
            </div>
          ) : (
            <div key={m.id} className="flex flex-col items-start">
              <div className="mb-1.5 flex items-center gap-2.5 pl-2">
                <span aria-hidden="true" className="flex h-4 w-4 items-center justify-center rounded-full bg-primary">
                  <span className="h-1.5 w-1.5 rounded-full bg-surface-bright" />
                </span>
                <span className="label-caps tracking-widest text-on-surface">SOLA</span>
                <span className="text-body-sm text-outline">Just now</span>
              </div>
              {m.kind === "pending" ? (
                <div className="rounded-2xl rounded-tl-xs bg-surface-container-lowest px-space-lg py-space-md text-body-md text-on-surface-variant shadow-md">
                  <span className="inline-flex items-center gap-2">
                    <Icon name="auto_awesome" size={16} className="animate-pulse text-blush-deep" /> Styling you from your wardrobe…
                  </span>
                </div>
              ) : m.kind === "text" ? (
                <div className="w-full max-w-2xl space-y-space-md rounded-2xl rounded-tl-xs bg-surface-container-lowest p-space-lg text-on-surface shadow-md">
                  <p className="text-body-lg leading-relaxed">{m.text}</p>
                  {m.link && (
                    <Link
                      href={m.link.href}
                      className="label-caps inline-flex h-11 items-center gap-2 rounded-full bg-primary-container px-6 text-surface-bright transition-colors hover:bg-[#363432]"
                    >
                      {m.link.label} <Icon name="arrow_forward" size={16} />
                    </Link>
                  )}
                </div>
              ) : (
                <div className="w-full space-y-space-md">
                  <div className="max-w-2xl rounded-2xl rounded-tl-xs bg-surface-container-lowest p-space-lg shadow-md">
                    <p className="text-body-lg leading-relaxed">{m.text}</p>
                    {m.weather && (
                      <p className="mt-3 flex flex-wrap items-center gap-x-2 text-body-sm text-on-surface-variant">
                        <Icon name="partly_cloudy_day" size={16} className="text-blush-deep" />
                        {weatherLine(m.weather, today)}
                        <span aria-hidden="true">·</span>
                        <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
                          Weather data by Open-Meteo.com
                        </a>
                      </p>
                    )}
                  </div>
                  <div className={`grid gap-4 ${m.outfits.length === 1 ? "max-w-sm" : m.outfits.length === 2 ? "sm:grid-cols-2" : "sm:grid-cols-2 lg:grid-cols-3"}`}>
                    {m.outfits.map((o) => (
                      <OutfitCard
                        key={o.id}
                        outfit={o}
                        selected={selected[m.requestId] === o.id}
                        disabled={false}
                        onSelect={() => void select(m.requestId, o.id)}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          ),
        )}
      </div>

      <form onSubmit={send} className="flex items-end gap-3 rounded-2xl bg-surface-container-lowest p-2 pl-5 shadow-[0_24px_48px_-12px_rgba(31,30,29,0.10)]">
        <label htmlFor={inputId} className="sr-only">
          Describe your day, mood, or occasion
        </label>
        <textarea
          ref={inputRef}
          id={inputId}
          rows={1}
          maxLength={500}
          enterKeyHint="send"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) void send(e);
          }}
          placeholder="Describe your day, mood, or occasion…"
          className="max-h-40 min-h-11 flex-1 resize-none bg-transparent py-2.5 text-body-md outline-none placeholder:text-outline"
        />
        <button
          type="submit"
          aria-label="Send"
          disabled={!draft.trim() || busy}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary text-on-primary transition-opacity disabled:opacity-40"
        >
          <Icon name="arrow_upward" size={20} />
        </button>
      </form>
      {onboardingDone && left !== null && <p className="mt-2 text-center text-[0.75rem] text-on-surface-variant">{left} outfit requests left today</p>}
      {onboardingDone && status?.available && (
        <p className="mx-auto mt-2 max-w-2xl text-center text-[0.75rem] text-on-surface-variant">
          To create outfits, SOLA sends your message, your wardrobe&apos;s names, types and colors (not your photos), your style
          answers and summary, and your city and its weather to Anthropic, our AI provider (Claude).{" "}
          <a href="https://www.anthropic.com/legal/privacy" target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
            Anthropic&apos;s privacy policy
          </a>
        </p>
      )}
    </div>
  );
}
