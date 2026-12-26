import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StyleSkeleton, StylistSkeleton, WardrobeSkeleton } from "./Skeleton";

const html = (c: () => React.ReactElement) => renderToStaticMarkup(createElement(c));

describe("loading skeletons", () => {
  it.each([
    ["AI Stylist", StylistSkeleton, "Loading your stylist…"],
    ["My Wardrobe", WardrobeSkeleton, "Loading your wardrobe…"],
    ["My Style", StyleSkeleton, "Loading your style profile…"],
  ])("%s: announced to screen readers, shapes hidden from them, delayed fade, pulse only with motion allowed", (_, skeleton, label) => {
    const out = html(skeleton);
    expect(out).toContain('role="status"');
    expect(out).toContain('aria-busy="true"');
    expect(out).toContain(`<span class="sr-only">${label}</span>`);
    expect(out).toContain('<div aria-hidden="true">');
    expect(out).toContain("sola-skeleton-fade");
    expect(out).toContain("motion-safe:animate-pulse");
  });

  it("the stylist's message box sits at the bottom, like the fixed message box in the chat", () => {
    const out = html(StylistSkeleton);
    expect(out).toMatch(/min-h-\[calc\(100svh-13rem\)\][^"]*flex-col/);
    const blocks = [...out.matchAll(/<div class="rounded-2xl bg-surface-container[^"]*"/g)].map((m) => m[0]);
    expect(blocks.at(-1)).toContain("mt-auto");
    expect(blocks.at(-1)).toContain("max-w-5xl");
  });
});
