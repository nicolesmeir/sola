"use client";

import { useEffect, useId, useRef, useState } from "react";
import { LogoutButton } from "@/components/auth/LogoutButton";
import { SURVEY_URL } from "@/lib/feedback/survey";
import { Icon } from "@/components/ui/Icon";

/** Avatar button (top right, as in Stitch) opening a small account menu: who's signed in, Log out, Give feedback. */
export function AccountMenu({
  initial,
  name,
  email,
}: {
  initial: string | null;
  name: string | null;
  email?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    const onClick = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!panelRef.current?.contains(t) && !buttonRef.current?.contains(t)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    panelRef.current?.querySelector<HTMLElement>("button, a")?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [open]);

  return (
    <div className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-label="Account menu"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((o) => !o)}
        className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-on-primary transition-opacity hover:opacity-80"
      >
        {initial ? <span className="text-label-md font-medium">{initial}</span> : <Icon name="person" size={18} />}
      </button>

      {open && (
        <div
          ref={panelRef}
          id={menuId}
          className="absolute top-12 right-0 z-50 w-56 rounded-xl border border-surface-variant bg-surface-container-lowest p-2 shadow-[0_24px_48px_-12px_rgba(31,30,29,0.12)]"
        >
          {(name || email) && (
            <div className="mb-1 border-b border-surface-variant px-3 pt-2 pb-3">
              {name && <p className="font-serif text-title-editorial text-on-surface">{name}</p>}
              {/* Which account is signed in: useful on a shared or borrowed phone. Long addresses wrap. */}
              {email && (
                <p className="mt-0.5 text-body-sm text-on-surface-variant [overflow-wrap:anywhere]">{email}</p>
              )}
            </div>
          )}
          <LogoutButton
            withIcon
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-body-sm text-on-surface hover:bg-blush-wash"
          />
          <a
            href={SURVEY_URL}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setOpen(false)}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-body-sm text-on-surface hover:bg-blush-wash"
          >
            <Icon name="rate_review" size={18} /> Give feedback
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </div>
      )}
    </div>
  );
}
