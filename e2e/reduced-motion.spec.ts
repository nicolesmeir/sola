import { expect, test, type Page } from "@playwright/test";

/**
 * With "reduce motion" on, globals.css turns every animation off. Content that normally
 * fades in must then be shown straight away, not left at opacity 0. Checked against the
 * real compiled stylesheet on a public page.
 */
const styleOf = (page: Page, className: string) =>
  page.evaluate((cls) => {
    const el = document.createElement("div");
    el.className = cls;
    el.textContent = "Loading…";
    document.body.append(el);
    const s = getComputedStyle(el);
    return { opacity: s.opacity, animation: s.animationName };
  }, className);

test.describe("reduced motion", () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/login");
  });

  test("the waiting message is visible straight away", async ({ page }) => {
    expect((await styleOf(page, "sola-delayed-fade")).opacity).toBe("1");
  });

  test("loading skeletons stay visible, and still (no pulse)", async ({ page }) => {
    expect((await styleOf(page, "sola-skeleton-fade")).opacity).toBe("1");
    expect((await styleOf(page, "rounded-2xl bg-surface-container motion-safe:animate-pulse")).animation).toBe("none");
  });
});

test("with motion allowed, skeletons keep their delayed fade-in", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/login");
  expect((await styleOf(page, "sola-skeleton-fade")).animation).toBe("sola-fade-in");
});
