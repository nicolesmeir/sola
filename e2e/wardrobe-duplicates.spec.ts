import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";

/**
 * Duplicate wardrobe photos. Uses the local fake AI and photo store (no paid API call); a
 * separate file so it doesn't touch wardrobe.spec.ts. The backend is the judge: the browser
 * only skips a photo picked twice in one batch after it was just added.
 */
test.skip(Boolean(process.env.E2E_BASE_URL), "uses the local fake AI and photo store");

const PASSWORD = "e2e-correct-horse-1";
const newEmail = () => `e2e.dupes.${Date.now()}.${randomBytes(3).toString("hex")}@example.test`;
const newIp = () => `10.${[0, 0, 0].map(() => randomBytes(1)[0]).join(".")}`.replace(/\.(\d+)$/, (_, d) => `.${Math.max(1, Number(d))}`);

test.beforeEach(async ({ page, baseURL }) => {
  test.slow(); // sign-up, questionnaire and uploads
  const ip = newIp();
  await page.route(`${baseURL}/**`, (route) => route.continue({ headers: { ...route.request().headers(), "x-real-ip": ip } }));
});

const photo = async (background: string, name: string) => ({
  name,
  mimeType: "image/jpeg",
  buffer: await sharp({ create: { width: 900, height: 1200, channels: 3, background } }).jpeg().toBuffer(),
});
const cards = (page: Page) => page.getByRole("button", { name: /^Edit / });
const files = (page: Page) => page.locator("#wardrobe-files");
const message = (page: Page) => page.getByRole("alert").filter({ hasText: /already in My Wardrobe/ });

async function toWardrobeStep(page: Page) {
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
}

test("wardrobe: the same photo isn't added twice (onboarding and My Wardrobe); new photos still are", async ({ page }) => {
  await toWardrobeStep(page);
  const cream = await photo("#f3ede2", "cream.jpg");
  const charcoal = await photo("#36393b", "charcoal.jpg");

  // Count the upload requests: Server Action POSTs with a file (multipart), only uploads on this page.
  let uploads = 0;
  page.on("request", (r) => {
    const h = r.headers();
    if (r.method() === "POST" && h["next-action"] && h["content-type"]?.startsWith("multipart/form-data")) uploads++;
  });

  await files(page).setInputFiles(cream);
  await expect(cards(page)).toHaveCount(1, { timeout: 60_000 }); // slow under full-suite load
  await expect(message(page)).toHaveCount(0);

  // The same photo again: the backend says it's already there; nothing is added.
  await files(page).setInputFiles(cream);
  await expect(message(page)).toHaveText("That photo is already in My Wardrobe, so it wasn't added again.");
  await expect(cards(page)).toHaveCount(1);
  expect(uploads).toBe(2);

  // One batch: the cream again (refused by the backend), the charcoal (added), the charcoal again
  // (skipped in the browser: no request). One new piece, and one message for both duplicates.
  await files(page).setInputFiles([cream, charcoal, { ...charcoal, name: "charcoal-copy.jpg" }]);
  await expect(message(page)).toHaveText("2 photos are already in My Wardrobe, so they weren't added again.");
  await expect(cards(page)).toHaveCount(2);
  expect(uploads).toBe(4);

  // My Wardrobe: the same check, and the pieces are still there after a reload.
  await page.goto("/wardrobe");
  await expect(cards(page)).toHaveCount(2);
  // Wait until the page reacts: photos chosen before its code has loaded are silently ignored.
  await page.getByRole("button", { name: "Top (1)" }).click();
  await expect(page.getByRole("button", { name: "Top (1)" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "All (2)" }).click();
  await files(page).setInputFiles(charcoal);
  await expect(message(page)).toHaveText("That photo is already in My Wardrobe, so it wasn't added again.");
  await expect(cards(page)).toHaveCount(2);

  // A photo she doesn't have yet is added as usual.
  await files(page).setInputFiles(await photo("#1f1e1d", "loafers.jpg"));
  await expect(cards(page)).toHaveCount(3, { timeout: 60_000 });
  await expect(message(page)).toHaveCount(0);
});
