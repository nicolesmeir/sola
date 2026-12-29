import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";

/**
 * My Wardrobe's edit dialog: the piece name is saved without leading/trailing spaces, and a name
 * of only spaces doesn't become a name. Uses the local fake AI and photo store (no paid API call);
 * a separate file so it doesn't touch wardrobe.spec.ts.
 */
test.skip(Boolean(process.env.E2E_BASE_URL), "uses the local fake AI and photo store");

const PASSWORD = "e2e-correct-horse-1";
const newEmail = () => `e2e.trimname.${Date.now()}.${randomBytes(3).toString("hex")}@example.test`;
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
}

const dialogOf = (page: Page) => page.getByRole("dialog", { name: "Edit piece" });
const nameField = (page: Page) => dialogOf(page).getByLabel("Name");

/** Type a name, save, reload, and reopen the piece (found by its card's name). */
async function saveName(page: Page, typed: string, cardAfter: string) {
  await nameField(page).fill(typed);
  await expect(nameField(page)).toHaveValue(typed); // the spaces really are in the field
  await dialogOf(page).getByRole("button", { name: "Save" }).click();
  await expect(dialogOf(page)).toBeHidden();
  await page.reload(); // what the server stored, not what the page remembers
  await page.getByRole("button", { name: `Edit ${cardAfter}`, exact: true }).click();
}

test("My Wardrobe: spaces around a piece's name are removed when it's saved", async ({ page }) => {
  await withOneTop(page);
  await page.getByRole("button", { name: "Edit Cream knit sweater", exact: true }).click();
  await saveName(page, "  Beige blazer  ", "Beige blazer");
  await expect(nameField(page)).toHaveValue("Beige blazer"); // exact: no spaces kept at either end
});

test("My Wardrobe: a name of only spaces is never stored as a name", async ({ page }) => {
  await withOneTop(page);
  await page.getByRole("button", { name: "Edit Cream knit sweater", exact: true }).click();
  await nameField(page).fill("   ");
  await expect(nameField(page)).toHaveValue("   ");
  await dialogOf(page).getByRole("button", { name: "Save" }).click();
  // Today a name is optional, so the piece is saved with none and shows its type. Once the open
  // validation PR merges, the save is refused with its message instead. Either way, never "   ".
  const refused = dialogOf(page).getByText("Please add a name for this piece.");
  const savedWithoutName = page.getByRole("button", { name: "Edit Top", exact: true });
  await expect(refused.or(savedWithoutName)).toBeVisible();

  await page.reload(); // what the server stored
  await page.getByRole("button", { name: /^Edit / }).click();
  await expect(nameField(page)).toHaveValue(/^(|Cream knit sweater)$/);
});
