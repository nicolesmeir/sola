import { randomBytes } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";

/**
 * My Wardrobe's floating "Back to top" button. Uses the local fake AI and photo store (no paid API
 * call); a separate file so it doesn't touch wardrobe.spec.ts.
 */
test.skip(Boolean(process.env.E2E_BASE_URL), "uses the local fake AI and photo store");

const PASSWORD = "e2e-correct-horse-1";
const newEmail = () => `e2e.backtotop.${Date.now()}.${randomBytes(3).toString("hex")}@example.test`;
const newIp = () => `10.${[0, 0, 0].map(() => randomBytes(1)[0]).join(".")}`.replace(/\.(\d+)$/, (_, d) => `.${Math.max(1, Number(d))}`);
const SHADES = ["#f3ede2", "#36393b", "#1f1e1d", "#e9dcc3", "#c8a27a", "#6b4a33"]; // six pieces: a page worth scrolling

test.beforeEach(async ({ page, baseURL }) => {
  test.slow(); // sign-up, questionnaire and uploads
  const ip = newIp();
  await page.route(`${baseURL}/**`, (route) => route.continue({ headers: { ...route.request().headers(), "x-real-ip": ip } }));
});

const backToTop = (page: Page) => page.getByRole("button", { name: "Back to top" });
const scrollY = (page: Page) => page.evaluate(() => window.scrollY);
async function scrollTo(page: Page, y: number) {
  await page.evaluate((top) => window.scrollTo({ top, behavior: "instant" }), y);
  await expect.poll(() => scrollY(page)).toBe(y);
}

/** My Wardrobe, fully loaded (cards and photos), so scrolling isn't shifted by late content. */
async function openWardrobe(page: Page) {
  await page.goto("/wardrobe");
  await expect(page.getByRole("button", { name: /^Edit / })).toHaveCount(6);
  await expect.poll(() => page.evaluate(() => Array.from(document.images).every((i) => i.complete))).toBe(true);
}

/** Sign up, answer the questionnaire, skip the analysis, upload six pieces → still on the onboarding step. */
async function withSixPieces(page: Page) {
  await page.goto("/signup");
  await page.getByLabel("First name").fill("Maya");
  await page.getByLabel("Email").fill(newEmail());
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Begin Personal Style Setup" }).click();
  await expect(page).toHaveURL(/\/onboarding\/style$/);
  for (let i = 0; i < 4; i++) {
    await page.locator("main").locator("[role=radio], [role=checkbox]").first().click();
    await page.getByRole("button", { name: /^(Continue|Save & continue)$/ }).click();
  }
  await page.getByRole("button", { name: "Continue without analysis for now" }).click();
  await expect(page).toHaveURL(/\/onboarding\/wardrobe$/);
  const photos = await Promise.all(
    SHADES.map(async (background, i) => ({
      name: `piece-${i + 1}.jpg`,
      mimeType: "image/jpeg",
      buffer: await sharp({ create: { width: 900, height: 1200, channels: 3, background } }).jpeg().toBuffer(),
    })),
  );
  await page.locator("#wardrobe-files").setInputFiles(photos);
  await expect(page.getByRole("button", { name: /^Edit / })).toHaveCount(6, { timeout: 60_000 }); // slow under full-suite load
}

test("My Wardrobe: Back to top appears past 350px and takes her back to the top", async ({ page }, info) => {
  await withSixPieces(page);
  // Not part of the onboarding wardrobe step, only My Wardrobe.
  await scrollTo(page, 600);
  await expect(backToTop(page)).toHaveCount(0);

  await openWardrobe(page);
  expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeGreaterThan(600);

  // Hidden at the top, and still hidden a little way down.
  await expect(backToTop(page)).toHaveCount(0);
  await scrollTo(page, 200);
  await page.waitForTimeout(200);
  await expect(backToTop(page)).toHaveCount(0);

  // Past the threshold: shown, and on a phone clear of the bottom nav.
  await scrollTo(page, 600);
  await expect(backToTop(page)).toBeVisible();
  await expect(backToTop(page)).toHaveAttribute("type", "button");
  if (info.project.name === "mobile") {
    const button = (await backToTop(page).boundingBox())!;
    const nav = (await page.locator("[data-bottom-nav]").boundingBox())!;
    expect(button.y + button.height).toBeLessThanOrEqual(nav.y);
  }
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);

  // Click: back to the top, the button goes, and focus is at the top of the page (not lost).
  await backToTop(page).click();
  await expect.poll(() => scrollY(page)).toBe(0);
  await expect(backToTop(page)).toHaveCount(0);
  await expect(page.locator("main#main")).toBeFocused();

  // Reloading part-way down shows it straight away.
  await scrollTo(page, 600);
  await page.reload();
  await expect.poll(() => scrollY(page)).toBeGreaterThan(350);
  await expect(backToTop(page)).toBeVisible();
});

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  test(`My Wardrobe: Back to top scrolls ${reducedMotion === "reduce" ? "instantly with reduced motion" : "smoothly by default"}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    await withSixPieces(page);
    await openWardrobe(page);
    await scrollTo(page, 600);
    // Record how it asks the browser to scroll.
    await page.evaluate(() => {
      const original = window.scrollTo.bind(window);
      (window as unknown as { calls: unknown[] }).calls = [];
      window.scrollTo = ((options: ScrollToOptions) => {
        (window as unknown as { calls: unknown[] }).calls.push(options);
        original(options);
      }) as typeof window.scrollTo;
    });
    await backToTop(page).click();
    expect(await page.evaluate(() => (window as unknown as { calls: unknown[] }).calls)).toEqual([
      { top: 0, behavior: reducedMotion === "reduce" ? "auto" : "smooth" },
    ]);
    await expect.poll(() => scrollY(page)).toBe(0);
  });
}
