import { randomBytes } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";

/**
 * My Wardrobe's search bar: filter pieces by name, type or color, clear with ✕, and a polite
 * message when nothing matches. Uses the local fake AI and photo store (no paid API call); a
 * separate file so it doesn't touch wardrobe.spec.ts.
 */
test.skip(Boolean(process.env.E2E_BASE_URL), "uses the local fake AI and photo store");

const PASSWORD = "e2e-correct-horse-1";
const newEmail = () => `e2e.search.${Date.now()}.${randomBytes(3).toString("hex")}@example.test`;
const newIp = () => `10.${[0, 0, 0].map(() => randomBytes(1)[0]).join(".")}`.replace(/\.(\d+)$/, (_, d) => `.${Math.max(1, Number(d))}`);

test.beforeEach(async ({ page, baseURL }) => {
  test.slow(); // sign-up, questionnaire and uploads
  const ip = newIp();
  await page.route(`${baseURL}/**`, (route) => route.continue({ headers: { ...route.request().headers(), "x-real-ip": ip } }));
});

// The fake tagger, by photo color: Cream knit sweater (Top, Cream), Charcoal wide-leg trousers
// (Bottom, Grey), Black loafers (Shoes, Black), Champagne slip dress (Dress, Beige).
const SHADES = ["#f3ede2", "#36393b", "#1f1e1d", "#e9dcc3"];

async function withFourPieces(page: Page) {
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
  await expect(cards(page)).toHaveCount(4, { timeout: 60_000 }); // slow under full-suite load
  await page.goto("/wardrobe");
  await expect(cards(page)).toHaveCount(4);
}

const cards = (page: Page) => page.getByRole("button", { name: /^Edit / });
const search = (page: Page) => page.getByRole("searchbox", { name: "Search your wardrobe" });
const clearX = (page: Page) => page.getByRole("search").getByRole("button", { name: "Clear search" });
const noMatch = (page: Page) => page.getByText("No pieces match your search.");
const names = (page: Page) => cards(page).evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")!.slice("Edit ".length)));

test("My Wardrobe search: filters by name, type or color as she types; ✕ brings every piece back", async ({ page }) => {
  await withFourPieces(page);
  await expect(search(page)).toHaveAttribute("placeholder", "Search by name, type, or color...");
  await expect(clearX(page)).toHaveCount(0); // no ✕ until she types

  // By name, ignoring case and surrounding spaces.
  await search(page).fill("  LOAF ");
  await expect(cards(page)).toHaveCount(1);
  expect(await names(page)).toEqual(["Black loafers"]);
  await expect(clearX(page)).toBeVisible();

  // By color: "Grey" and "Beige" are only in the pieces' colors, not their names.
  await search(page).fill("grey");
  expect(await names(page)).toEqual(["Charcoal wide-leg trousers"]);
  await search(page).fill("beige");
  expect(await names(page)).toEqual(["Champagne slip dress"]);

  // By type, and several words together.
  await search(page).fill("shoes");
  expect(await names(page)).toEqual(["Black loafers"]);
  await search(page).fill("cream top");
  expect(await names(page)).toEqual(["Cream knit sweater"]);

  // ✕: every piece back at once, the box empty and still focused, the ✕ gone.
  await clearX(page).click();
  await expect(cards(page)).toHaveCount(4);
  await expect(search(page)).toHaveValue("");
  await expect(search(page)).toBeFocused();
  await expect(clearX(page)).toHaveCount(0);
});

test("My Wardrobe search: nothing matching shows a polite message with a way back", async ({ page }) => {
  await withFourPieces(page);
  await expect(noMatch(page)).toHaveCount(0);

  await search(page).fill("sequins");
  await expect(cards(page)).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "No pieces match your search." })).toBeVisible();
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);

  // The message's own button clears the search too.
  await page.getByRole("status").getByRole("button", { name: "Clear search" }).click();
  await expect(cards(page)).toHaveCount(4);
  await expect(noMatch(page)).toHaveCount(0);
  await expect(search(page)).toHaveValue("");

  // It works with the type filter: Bottom + "loafers" matches nothing; clearing shows the bottom.
  await page.getByRole("group", { name: "Filter by type" }).getByRole("button", { name: /^Bottom/ }).click();
  await search(page).fill("loafers");
  await expect(noMatch(page)).toBeVisible();
  await clearX(page).click();
  expect(await names(page)).toEqual(["Charcoal wide-leg trousers"]);
});
