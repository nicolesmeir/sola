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

  // Only the message is announced: its Clear search button sits just outside the live region.
  await expect(page.getByRole("status").getByRole("button")).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "No pieces match your search." })).toHaveText("No pieces match your search.");

  // The message's own button clears the search too.
  await page.getByText("Clear search", { exact: true }).click();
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

const photo = async (background: string) => ({
  name: "new.jpg",
  mimeType: "image/jpeg",
  buffer: await sharp({ create: { width: 900, height: 1200, channels: 3, background } }).jpeg().toBuffer(),
});
const typeFilter = (page: Page, name: RegExp) => page.getByRole("group", { name: "Filter by type" }).getByRole("button", { name });

test("My Wardrobe search: words match from their start, plural types work", async ({ page }) => {
  await withFourPieces(page);
  await search(page).fill("loa");
  expect(await names(page)).toEqual(["Black loafers"]);
  await search(page).fill("oafers"); // inside a word, not its start
  await expect(noMatch(page)).toBeVisible();
  await search(page).fill("dresses");
  expect(await names(page)).toEqual(["Champagne slip dress"]);
  await search(page).fill("tops");
  expect(await names(page)).toEqual(["Cream knit sweater"]);
});

test("My Wardrobe search: a new upload clears the search and the type filter so it's visible; a failed one doesn't", async ({ page }) => {
  await withFourPieces(page);
  const files = page.locator("#wardrobe-files");

  // A failed upload (not a real photo, so SOLA refuses it): the search and the filter stay.
  await typeFilter(page, /^Shoes/).click();
  await search(page).fill("loafers");
  await files.setInputFiles({ name: "broken.jpg", mimeType: "image/jpeg", buffer: Buffer.from("not a photo") });
  await expect(page.getByRole("alert").first()).toBeVisible({ timeout: 30_000 });
  await expect(search(page)).toHaveValue("loafers");
  await expect(typeFilter(page, /^Shoes/)).toHaveAttribute("aria-pressed", "true");
  expect(await names(page)).toEqual(["Black loafers"]);

  // A successful upload (the fake AI tags a brown tote, which matches neither): back to All, search cleared.
  await files.setInputFiles(await photo("#6b4a33"));
  await expect(search(page)).toHaveValue("", { timeout: 60_000 });
  await expect(typeFilter(page, /^All/)).toHaveAttribute("aria-pressed", "true");
  await expect(cards(page)).toHaveCount(5);
  await expect(page.getByRole("button", { name: "Edit Brown leather tote" })).toBeVisible();
});

test("My Wardrobe search: the box uses 16 px text on phones (no iPhone zoom) and 15 px from tablets up", async ({ page, isMobile }) => {
  await withFourPieces(page);
  const size = await search(page).evaluate((el) => getComputedStyle(el).fontSize);
  const width = page.viewportSize()!.width;
  expect(size).toBe(width < 768 ? "16px" : "15px");
  if (isMobile) expect(size).toBe("16px");
});
