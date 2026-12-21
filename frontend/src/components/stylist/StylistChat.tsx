"use client";

import Link from "next/link";
import { useId, useRef, useState, useSyncExternalStore } from "react";
import { Icon } from "@/components/ui/Icon";
import { greetingFor, OCCASIONS, stylistReply } from "@/lib/stylist/copy";

const noSubscription = () => () => {};

type Message = { id: number; from: "student" | "sola"; text: string; time: string };

type Props = {
  name: string | null;
  onboardingDone: boolean;
  /** Where "Continue setup" goes (the student's current onboarding step). */
  setupHref: string;
};

/**
 * AI Stylist home (Stitch `sola_ai_stylist_homepage_simplified`). Outfit generation isn't
 * built yet: SOLA answers honestly and never invents items. Nothing is sent or stored.
 */
export function StylistChat({ name, onboardingDone, setupHref }: Props) {
  // Time of day comes from the student's own clock; the server render says "Hello".
  const greeting = useSyncExternalStore(
    noSubscription,
    () => greetingFor(new Date().getHours()),
    () => "Hello",
  );
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const inputId = useId();
  const nextId = useRef(0);

  const now = () => new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  function send(e: React.FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    const time = now();
    setMessages((m) => [
      ...m,
      { id: nextId.current++, from: "student", text, time },
      { id: nextId.current++, from: "sola", text: stylistReply(onboardingDone), time },
    ]);
    setDraft("");
  }

  return (
    <div className="mx-auto flex min-h-[calc(100svh-13rem)] w-full max-w-4xl flex-col justify-between px-margin-mobile py-space-xl lg:px-margin">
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
            <div key={m.id} className="flex flex-col items-start pr-12 sm:pr-24">
              <div className="mb-1.5 flex items-center gap-2.5 pl-2">
                <span aria-hidden="true" className="flex h-4 w-4 items-center justify-center rounded-full bg-primary">
                  <span className="h-1.5 w-1.5 rounded-full bg-surface-bright" />
                </span>
                <span className="label-caps tracking-widest text-on-surface">SOLA</span>
                <span className="text-body-sm text-outline">Just now</span>
              </div>
              <div className="w-full max-w-2xl space-y-space-md rounded-2xl rounded-tl-xs bg-surface-container-lowest p-space-lg text-on-surface shadow-md">
                <p className="text-body-lg leading-relaxed">{m.text}</p>
                {!onboardingDone && (
                  <Link
                    href={setupHref}
                    className="label-caps inline-flex h-11 items-center gap-2 rounded-full bg-primary-container px-6 text-surface-bright transition-colors hover:bg-[#363432]"
                  >
                    Continue setup <Icon name="arrow_forward" size={16} />
                  </Link>
                )}
              </div>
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
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) send(e);
          }}
          placeholder="Describe your day, mood, or occasion…"
          className="max-h-40 min-h-11 flex-1 resize-none bg-transparent py-2.5 text-body-md outline-none placeholder:text-outline"
        />
        <button
          type="submit"
          aria-label="Send"
          disabled={!draft.trim()}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary text-on-primary transition-opacity disabled:opacity-40"
        >
          <Icon name="arrow_upward" size={20} />
        </button>
      </form>
    </div>
  );
}
