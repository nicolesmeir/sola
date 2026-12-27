import { expect, test, type Page } from "@playwright/test";

/**
 * Seasonal (New Year): the welcome page's "Happy New Year" pill and its small spark burst.
 * Sparks are decorative only: hidden from screen readers, never block taps, never make the
 * page scroll sideways, and none at all with reduced motion. Remove with the pill after the season.
 */
const pill = (page: Page) => page.getByText("Happy New Year", { exact: true });
const runningAnimations = (page: Page) => page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length);

test("with motion allowed, the pill bursts once on load, hidden from screen readers and taps", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  await expect(pill(page)).toBeVisible();
  const layer = pill(page).locator("xpath=preceding-sibling::span[@aria-hidden='true']");
  await expect(layer.locator("span")).toHaveCount(16);
  await expect(layer).toHaveClass(/pointer-events-none/);
  await expect.poll(() => runningAnimations(page)).toBeGreaterThan(0);

  // Sample the whole burst: the page never scrolls sideways, and the burst ends in under 2 s.
  const { maxOverflow, stillRunning } = await page.evaluate(async () => {
    let maxOverflow = 0;
    const end = performance.now() + 2000;
    while (performance.now() < end) {
      maxOverflow = Math.max(maxOverflow, document.documentElement.scrollWidth - document.documentElement.clientWidth);
      await new Promise((r) => requestAnimationFrame(r));
    }
    return { maxOverflow, stillRunning: document.getAnimations().filter((a) => a.playState === "running").length };
  });
  expect(maxOverflow).toBe(0);
  expect(stillRunning).toBe(0);

  // The main actions still work right next to the sparks.
  await expect(page.getByRole("link", { name: "Log in" })).toBeVisible();
});

test("hovering or tapping the pill plays the burst again", async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  await expect(pill(page)).toBeVisible();
  await expect.poll(() => runningAnimations(page), { timeout: 5000 }).toBe(0); // the first burst is over
  if (isMobile) await pill(page).tap();
  else await pill(page).hover();
  await expect.poll(() => runningAnimations(page)).toBeGreaterThan(0);
});

test("with reduced motion, the pill shows no sparks and nothing animates", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(pill(page)).toBeVisible();
  await pill(page).click();
  await expect(pill(page).locator("xpath=preceding-sibling::span")).toHaveCount(0);
  expect(await runningAnimations(page)).toBe(0);
});
