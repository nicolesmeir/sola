import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";

/**
 * My Wardrobe's edit dialog: Enter in the Name field saves, like the Save button. Uses the local
 * fake AI and photo store (no paid API call); a separate file so it doesn't touch wardrobe.spec.ts.
 */
test.skip(Boolean(process.env.E2E_BASE_URL), "uses the local fake AI and photo store");

const PASSWORD = "e2e-correct-horse-1";
const newEmail = () => `e2e.entersave.${Date.now()}.${randomBytes(3).toString("hex")}@example.test`;
const newIp = () => `10.${[0, 0, 0].map(() => randomBytes(1)[0]).join(".")}`.replace(/\.(\d+)$/, (_, d) => `.${Math.max(1, Number(d))}`);

test.beforeEach(async ({ page, baseURL }) => {
  test.slow(); // sign-up, questionnaire and an upload
  const ip = newIp();
  await page.route(`${baseURL}/**`, (route) => route.continue({ headers: { ...route.request().headers(), "x-real-ip": ip } }));
});

/** Sign up, answer the questionnaire, skip the analysis, upload one cream photo (the fake tagger: a Cream top). */
async function withOneTop(page: Page) {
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
  const photo = await sharp({ create: { width: 900, height: 1200, channels: 3, background: "#f3ede2" } }).jpeg().toBuffer();
  await page.locator("#wardrobe-files").setInputFiles([{ name: "piece-1.jpg", mimeType: "image/jpeg", buffer: photo }]);
  await expect(page.getByRole("button", { name: /^Edit / })).toHaveCount(1, { timeout: 60_000 }); // slow under full-suite load
  await page.goto("/wardrobe");
  await page.getByRole("button", { name: "Edit Cream knit sweater", exact: true }).click();
}

const dialogOf = (page: Page) => page.getByRole("dialog", { name: "Edit piece" });
const nameField = (page: Page) => dialogOf(page).getByLabel("Name");

test("My Wardrobe: Enter in the Name field saves the piece, and it's kept after a reload", async ({ page }) => {
  await withOneTop(page);
  await nameField(page).fill("Beige blazer");
  await nameField(page).press("Enter");
  await expect(dialogOf(page)).toBeHidden();
  await expect(page.getByRole("button", { name: "Edit Beige blazer", exact: true })).toBeVisible();

  await page.reload();
  await page.getByRole("button", { name: "Edit Beige blazer", exact: true }).click();
  await expect(nameField(page)).toHaveValue("Beige blazer");
});

test("My Wardrobe: Enter while an IME is composing a word doesn't save", async ({ page }) => {
  await withOneTop(page);
  await nameField(page).fill("Beige blazer");
  // The Enter that confirms a word in a Japanese/Chinese/Korean keyboard (isComposing) is not "save".
  const enter = (isComposing: boolean) =>
    nameField(page).evaluate((el, c) => el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", isComposing: c, bubbles: true })), isComposing);
  await enter(true);
  await page.waitForTimeout(500); // give a wrong save time to happen
  await expect(dialogOf(page)).toBeVisible();
  await enter(false); // the same event without composing does save
  await expect(dialogOf(page)).toBeHidden();
  await expect(page.getByRole("button", { name: "Edit Beige blazer", exact: true })).toBeVisible();
});

test("My Wardrobe: Enter runs the same checks as Save, and a second Enter while saving sends nothing more", async ({ page }) => {
  await withOneTop(page);

  // Same checks: with no colors, Enter shows the dialog's error and keeps it open.
  await dialogOf(page).getByRole("checkbox", { name: "Cream", exact: true }).click();
  await nameField(page).press("Enter");
  // "Please choose at least one color." today; "Please pick…" with the open validation PR.
  await expect(dialogOf(page).getByRole("alert").filter({ hasText: /at least one color/ })).toBeVisible();
  await expect(dialogOf(page)).toBeVisible();
  await dialogOf(page).getByRole("checkbox", { name: "Cream", exact: true }).click();

  // Hold the save request so the second Enter lands while it's still running.
  let saves = 0;
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  await page.route("**/wardrobe", async (route) => {
    if (route.request().method() === "POST" && route.request().headers()["next-action"]) {
      saves++;
      await held;
    }
    await route.fallback();
  });
  await nameField(page).fill("Beige blazer");
  await nameField(page).press("Enter");
  await expect.poll(() => saves).toBe(1);
  await nameField(page).press("Enter");
  await page.waitForTimeout(500); // give a second request time to start
  release();
  await expect(dialogOf(page)).toBeHidden();
  expect(saves).toBe(1);
});
