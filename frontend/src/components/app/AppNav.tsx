"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { isActive, NAV_ITEMS } from "@/lib/app/nav";

/** Desktop navigation in the header (Stitch: uppercase labels, blush underline on the active page). */
export function TopNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="hidden items-center gap-space-lg md:flex">
      {NAV_ITEMS.map((item) =>
        item.href ? (
          <Link
            key={item.label}
            href={item.href}
            aria-current={isActive(pathname, item.href) ? "page" : undefined}
            className={`label-caps pb-1 tracking-[0.18em] transition-colors duration-200 ${
              isActive(pathname, item.href)
                ? "border-b border-blush-deep text-on-surface"
                : "text-on-surface-variant hover:text-on-surface"
            }`}
          >
            {item.label}
          </Link>
        ) : (
          <span
            key={item.label}
            aria-disabled="true"
            className="label-caps inline-flex items-center gap-2 pb-1 tracking-[0.18em] text-outline"
          >
            {item.label}
            <SoonBadge />
          </span>
        ),
      )}
    </nav>
  );
}

/** Mobile navigation: the same three items as a bottom tab bar. */
export function BottomNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Main"
      data-bottom-nav
      className="fixed right-0 bottom-0 left-0 z-40 border-t border-surface-variant bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
    >
      <ul className="grid grid-cols-3">
        {NAV_ITEMS.map((item) => {
          const active = isActive(pathname, item.href);
          const content = (
            <>
              <span className="relative">
                <Icon name={item.icon} size={22} className={active ? "text-blush-ink" : ""} />
                {!item.href && (
                  <span className="absolute -top-1.5 left-4 rounded-full bg-blush-wash px-1 text-[8px] leading-[14px] font-semibold text-blush-ink">
                    Soon
                  </span>
                )}
              </span>
              <span className="text-[10px] font-semibold tracking-[0.12em] uppercase">{item.label}</span>
            </>
          );
          return (
            <li key={item.label}>
              {item.href ? (
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex h-16 flex-col items-center justify-center gap-1 ${active ? "text-on-surface" : "text-on-surface-variant"}`}
                >
                  {content}
                </Link>
              ) : (
                <span aria-disabled="true" className="flex h-16 flex-col items-center justify-center gap-1 text-outline">
                  {content}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function SoonBadge() {
  return (
    <span className="rounded-full bg-blush-wash px-1.5 py-0.5 text-[9px] font-semibold tracking-[0.08em] text-blush-ink normal-case">
      Soon
    </span>
  );
}
