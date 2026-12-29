import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";

/**
 * My Wardrobe's "Piece saved" / "Piece deleted" toast. Uses the local fake AI and photo store (no
 * paid API call); a separate file so it doesn't touch wardrobe.spec.ts. The page's clock is faked
 * so the 2.5-second timing is checked exactly, not with real waits.
 */
test.skip(Boolean(process.env.E2E_BASE_URL), "uses the local fake AI and photo store");

const PASSWORD = "e2e-correct-horse-1";
const newEmail = () => `e2e.toast.${Date.now()}.${randomBytes(3).toString("hex")}@example.test`;
const newIp = () => `10.${[0, 0, 0].map(() => randomBytes(1)[0]).join(".")}`.replace(/\.(\d+)$/, (_, d) => `.${Math.max(1, Number(d))}`);

test.beforeEach(async ({ page, baseURL }) => {
  test.slow(); // sign-up, questionnaire and uploads
  const ip = newIp();
  await page.route(`${baseURL}/**`, (route) => route.continue({ headers: { ...route.request().headers(), "x-real-ip": ip } }));
});

/** Sign up, answer the questionnaire, skip the analysis, upload a cream top and charcoal trousers (fake tagger). */
async function withTwoPieces(page: Page) {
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
    ["#f3ede2", "#36393b"].map(async (background, i) => ({
      name: `piece-${i + 1}.jpg`,
      mimeType: "image/jpeg",
      buffer: await sharp({ create: { width: 900, height: 1200, channels: 3, background } }).jpeg().toBuffer(),
    })),
  );
  await page.locator("#wardrobe-files").setInputFiles(photos);
  await expect(page.getByRole("button", { name: /^Edit / })).toHaveCount(2, { timeout: 60_000 }); // slow under full-suite load
}

const toast = (page: Page, text: string) => page.getByRole("status").filter({ hasText: text });
const dialogOf = (page: Page) => page.getByRole("dialog", { name: "Edit piece" });
async function deleteIn(page: Page) {
  await dialogOf(page).getByRole("button", { name: "Delete piece" }).click();
  // Today a second tap; with the inline "Delete this piece?" question (open PR), its Delete button.
  await dialogOf(page).getByRole("button", { name: /^(Tap again to delete|Delete)$/ }).click();
}

test("My Wardrobe: saving shows \"Piece saved\" for 2.5 s; deleting shows \"Piece deleted\"; a new one restarts the timer", async ({ page }) => {
  await withTwoPieces(page);
  await page.clock.install();
  await page.goto("/wardrobe");
  await expect(page.getByRole("status").filter({ hasText: /Piece (saved|deleted)/ })).toHaveCount(0);

  // Save: shown once the dialog closes, still there just before 2.5 s, gone right after.
  await page.getByRole("button", { name: "Edit Cream knit sweater" }).click();
  await dialogOf(page).getByLabel("Name").fill("Soft knit sweater");
  await dialogOf(page).getByRole("button", { name: "Save" }).click();
  await expect(dialogOf(page)).toBeHidden();
  await expect(toast(page, "Piece saved")).toBeVisible();
  await page.clock.runFor(2_400);
  await expect(toast(page, "Piece saved")).toBeVisible();
  await page.clock.runFor(200);
  await expect(toast(page, "Piece saved")).toHaveCount(0);

  // Save, then delete 1.5 s later: "Piece deleted" replaces it and gets its own full 2.5 s.
  await page.getByRole("button", { name: "Edit Soft knit sweater" }).click();
  await dialogOf(page).getByRole("radio", { name: "Outerwear" }).click();
  await dialogOf(page).getByRole("button", { name: "Save" }).click();
  await expect(toast(page, "Piece saved")).toBeVisible();
  await page.clock.runFor(1_500);
  await page.getByRole("button", { name: "Edit Charcoal wide-leg trousers" }).click();
  await deleteIn(page);
  await expect(dialogOf(page)).toBeHidden();
  await expect(toast(page, "Piece deleted")).toBeVisible();
  await expect(toast(page, "Piece saved")).toHaveCount(0);
  await page.clock.runFor(1_500); // 3 s after the save: the save's timer must not hide it
  await expect(toast(page, "Piece deleted")).toBeVisible();
  await page.clock.runFor(1_100);
  await expect(toast(page, "Piece deleted")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Edit / })).toHaveCount(1);
});

test("My Wardrobe: a save or delete that fails shows its error and no success toast", async ({ page }) => {
  await withTwoPieces(page);
  await page.goto("/wardrobe");

  // She edits the sweater here, while it's deleted in another tab.
  await page.getByRole("button", { name: "Edit Cream knit sweater" }).click();
  await dialogOf(page).getByLabel("Name").fill("Soft knit sweater");
  const other = await page.context().newPage();
  await other.goto("/wardrobe");
  await other.getByRole("button", { name: "Edit Cream knit sweater" }).click();
  await deleteIn(other);
  await expect(other.getByRole("button", { name: /^Edit / })).toHaveCount(1);
  await other.close();

  await dialogOf(page).getByRole("button", { name: "Save" }).click();
  await expect(dialogOf(page).getByRole("alert").filter({ hasText: /\S/ })).toBeVisible(); // the non-empty one
  await expect(dialogOf(page)).toBeVisible();
  await expect(page.getByText("Piece saved")).toHaveCount(0);

  await deleteIn(page);
  await expect(dialogOf(page).getByRole("alert").filter({ hasText: /\S/ })).toBeVisible(); // the non-empty one
  await expect(dialogOf(page)).toBeVisible();
  await expect(page.getByText("Piece deleted")).toHaveCount(0);
});
