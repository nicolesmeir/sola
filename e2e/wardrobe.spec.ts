import { randomBytes } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";

/**
 * Onboarding steps 3–4 (wardrobe, review) and My Wardrobe. Locally and in CI the backend runs
 * with the fake AI (tags cycle top, bottom, shoes, dress, outerwear, …) and in-memory photos:
 * no paid API call, no bucket. Untagged/manual tagging is covered by the backend DB tests.
 */
test.skip(Boolean(process.env.E2E_BASE_URL), "uses the local fake AI and photo store");

const PASSWORD = "e2e-correct-horse-1";
const newEmail = () => `e2e.wardrobe.${Date.now()}.${randomBytes(3).toString("hex")}@example.test`;
const newIp = () => `10.${[0, 0, 0].map(() => randomBytes(1)[0]).join(".")}`.replace(/\.(\d+)$/, (_, d) => `.${Math.max(1, Number(d))}`);

test.beforeEach(async ({ page, baseURL }) => {
  test.slow(); // sign-up, questionnaire and several uploads against a remote database
  const ip = newIp();
  await page.route(`${baseURL}/**`, (route) => route.continue({ headers: { ...route.request().headers(), "x-real-ip": ip } }));
});

const SHADES = ["#f3ede2", "#36393b", "#1f1e1d", "#e9dcc3", "#c8a27a", "#6b4a33"];
/** n photos starting at SHADES[from]; the fake tagger types them by color (cream top, charcoal bottom, black shoes, …). */
const pieces = (n: number, from = 0) =>
  Promise.all(
    SHADES.slice(from, from + n).map(async (background, i) => ({
      name: `piece-${i + 1}.jpg`,
      mimeType: "image/jpeg",
      buffer: await sharp({ create: { width: 900, height: 1200, channels: 3, background } }).jpeg().toBuffer(),
    })),
  );

/** Sign up, answer the questionnaire, skip the analysis → wardrobe step. */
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
  await expect(page).toHaveURL(/\/onboarding\/inspiration$/);
  await expect(page.getByText(/Continue now and come back to analyze your style any time/)).toBeVisible();
  await page.getByRole("button", { name: "Continue without analysis for now" }).click();
  await expect(page).toHaveURL(/\/onboarding\/wardrobe$/);
  await expect(page.getByRole("heading", { level: 1, name: "Build your wardrobe with ease" })).toBeVisible();
}

const files = (page: Page) => page.locator("#wardrobe-files");
const cards = (page: Page) => page.getByRole("button", { name: /^Edit / });

test("wardrobe step: 5 pieces tagged by AI → review → start styling", async ({ page }) => {
  await toWardrobeStep(page);
  // Told before any photo goes to the AI provider.
  await expect(page.getByText(/SOLA sends the photo to Anthropic, our AI provider/)).toBeVisible();
  const next = page.getByRole("button", { name: "Continue to review" });
  await expect(next).toBeDisabled();
  await expect(page.getByText("Add 5 more pieces with a type to continue.")).toBeVisible();

  await files(page).setInputFiles(await pieces(2));
  await expect(cards(page)).toHaveCount(2, { timeout: 60_000 }); // slow under full-suite load
  await expect(page.getByText("Add shoes so SOLA can put together complete outfits.")).toBeVisible();

  await files(page).setInputFiles(await pieces(3, 2));
  await expect(cards(page)).toHaveCount(5, { timeout: 60_000 }); // slow under full-suite load
  await expect(page.getByText("5 of 10 pieces")).toBeVisible();
  await expect(page.getByRole("progressbar", { name: "Wardrobe pieces added" })).toHaveAttribute("aria-valuenow", "5");
  await expect(page.getByText("Cream knit sweater")).toBeVisible();
  await expect(page.getByText(/complete outfits/)).toHaveCount(0);

  await next.click();
  await expect(page).toHaveURL(/\/onboarding\/review$/);
  await expect(page.getByRole("heading", { level: 1, name: "You're all set" })).toBeVisible();
  await expect(page.getByText(/Not analyzed yet/)).toBeVisible();
  await expect(page.getByText("Your wardrobe · 5 pieces")).toBeVisible();

  await page.getByRole("button", { name: "Start styling" }).click();
  await expect(page).toHaveURL(/\/stylist$/);
  await expect(page.getByText("Finish your style setup to unlock outfits.")).toHaveCount(0);
});

test("My Wardrobe: edit a piece, filter by type, delete a piece", async ({ page }) => {
  await toWardrobeStep(page);
  await files(page).setInputFiles(await pieces(3));
  await expect(cards(page)).toHaveCount(3, { timeout: 60_000 }); // slow under full-suite load

  await page.goto("/wardrobe");
  await expect(page.getByRole("heading", { level: 1, name: "My Wardrobe" })).toBeVisible();
  await expect(page.getByText("3 pieces in your wardrobe.")).toBeVisible();

  // Edit: rename and recolor the sweater.
  await page.getByRole("button", { name: "Edit Cream knit sweater" }).click();
  const dialog = page.getByRole("dialog", { name: "Edit piece" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("Suggested by SOLA. Change anything that's off.")).toBeVisible();
  await dialog.getByLabel("Name").fill("Ivory cashmere sweater");
  await dialog.getByRole("checkbox", { name: "Navy" }).click();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Ivory cashmere sweater")).toBeVisible();
  await expect(page.getByText("Top · Cream, Navy")).toBeVisible();

  // Filter.
  await page.getByRole("button", { name: "Shoes (1)" }).click();
  await expect(cards(page)).toHaveCount(1, { timeout: 60_000 }); // slow under full-suite load
  await page.getByRole("button", { name: "All (3)" }).click();
  await expect(cards(page)).toHaveCount(3, { timeout: 60_000 }); // slow under full-suite load

  // Delete (two taps), and it stays deleted after a reload.
  await page.getByRole("button", { name: "Edit Black loafers" }).click();
  await dialog.getByRole("button", { name: "Delete piece" }).click();
  await dialog.getByRole("button", { name: "Tap again to delete" }).click();
  await expect(cards(page)).toHaveCount(2, { timeout: 60_000 }); // slow under full-suite load
  await page.reload();
  await expect(page.getByText("2 pieces in your wardrobe.")).toBeVisible();
  await expect(page.getByText("Black loafers")).toHaveCount(0);
});

test("My Wardrobe: a piece can be typed as Scarf, right after Accessory, and filtered", async ({ page }) => {
  await toWardrobeStep(page);
  await files(page).setInputFiles(await pieces(1));
  await expect(cards(page)).toHaveCount(1, { timeout: 60_000 }); // slow under full-suite load

  await page.goto("/wardrobe");
  await page.getByRole("button", { name: "Edit Cream knit sweater" }).click();
  const dialog = page.getByRole("dialog", { name: "Edit piece" });
  const types = dialog.getByRole("group", { name: "Type" }).getByRole("radio");
  await expect(types).toHaveText(["Top", "Bottom", "Dress", "Outerwear", "Shoes", "Bag", "Accessory", "Scarf"]);
  await dialog.getByRole("radio", { name: "Scarf" }).click();
  await expect(dialog.getByRole("radio", { name: "Scarf" })).toHaveAttribute("aria-checked", "true");
  await dialog.getByLabel("Name").fill("Cream wool scarf");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();

  await expect(page.getByText("Scarf · Cream")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Scarf · Cream")).toBeVisible(); // saved, not just shown
  await page.getByRole("button", { name: "Scarf (1)" }).click();
  await expect(page.getByRole("button", { name: "Scarf (1)" })).toHaveAttribute("aria-pressed", "true");
  await expect(cards(page)).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Edit Cream wool scarf" })).toBeVisible();
});

test("My Wardrobe: closing with unsaved edits asks first; Keep editing keeps them, Discard drops them", async ({ page }) => {
  await toWardrobeStep(page);
  await files(page).setInputFiles(await pieces(1));
  await expect(cards(page)).toHaveCount(1, { timeout: 60_000 }); // slow under full-suite load
  await page.goto("/wardrobe");

  const dialog = page.getByRole("dialog", { name: "Edit piece" });
  const question = dialog.getByRole("group", { name: "Discard unsaved changes?" });
  const nameField = dialog.getByLabel("Name");
  const edit = () => page.getByRole("button", { name: "Edit Cream knit sweater" }).click();

  // No edits: ✕ and Esc close straight away, as before.
  await edit();
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
  await edit();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  // Re-picking the same colors (in another order) isn't an edit.
  await edit();
  await dialog.getByRole("checkbox", { name: "Cream" }).click();
  await dialog.getByRole("checkbox", { name: "Navy" }).click();
  await dialog.getByRole("checkbox", { name: "Navy" }).click();
  await dialog.getByRole("checkbox", { name: "Cream" }).click();
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();

  // An edit to the name, the type or the colors: closing asks, and Save and Delete step aside.
  for (const change of [
    () => nameField.fill("Soft knit sweater"),
    () => dialog.getByRole("radio", { name: "Outerwear" }).click(),
    () => dialog.getByRole("checkbox", { name: "Camel" }).click(),
  ]) {
    await edit();
    await change();
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(dialog).toBeVisible();
    await expect(question).toBeVisible();
    await expect(question.getByRole("button", { name: "Keep editing" })).toBeFocused();
    await expect(dialog.getByRole("button", { name: "Save" })).toHaveCount(0);
    await question.getByRole("button", { name: "Discard" }).click();
    await expect(dialog).toBeHidden();
  }
  await page.reload();
  await expect(page.getByText("Top · Cream")).toBeVisible(); // nothing was saved
  await expect(page.getByRole("button", { name: "Edit Cream knit sweater" })).toBeVisible();

  // Keep editing: the dialog stays, with every edit still there, and saving works as usual.
  await edit();
  await nameField.fill("Soft knit sweater");
  await dialog.getByRole("radio", { name: "Outerwear" }).click();
  await dialog.getByRole("checkbox", { name: "Camel" }).click();
  await page.keyboard.press("Escape");
  await expect(question).toBeVisible();
  await page.keyboard.press("Escape"); // a quick second Esc still doesn't throw the edits away
  await expect(dialog).toBeVisible();
  await expect(question).toBeVisible();
  // Even if the browser closes it without asking (Chrome after repeated Esc, Android's back
  // gesture), it opens again with the question and her edits.
  await question.getByRole("button", { name: "Keep editing" }).click();
  await dialog.evaluate((d: HTMLDialogElement) => d.close());
  await expect(dialog).toBeVisible();
  await expect(question).toBeVisible();
  await expect(nameField).toHaveValue("Soft knit sweater");
  await question.getByRole("button", { name: "Keep editing" }).click();
  await expect(question).toHaveCount(0);
  await expect(dialog).toBeVisible();
  await expect(nameField).toHaveValue("Soft knit sweater");
  await expect(dialog.getByRole("radio", { name: "Outerwear" })).toHaveAttribute("aria-checked", "true");
  await expect(dialog.getByRole("checkbox", { name: "Camel" })).toHaveAttribute("aria-checked", "true");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await page.reload();
  await expect(page.getByText("Outerwear · Cream, Camel")).toBeVisible();

  // After a save there's nothing unsaved: it closes straight away.
  await page.getByRole("button", { name: "Edit Soft knit sweater" }).click();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

test("wardrobe, review and My Wardrobe have no WCAG 2.0 A/AA violations", async ({ page }) => {
  test.setTimeout(180_000); // the longest flow here (5 uploads, review, My Wardrobe) against a remote database
  await toWardrobeStep(page);
  await files(page).setInputFiles(await pieces(5));
  await expect(cards(page)).toHaveCount(5, { timeout: 60_000 }); // slow under full-suite load
  const axe = () => new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect((await axe()).violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);

  await page.getByRole("button", { name: "Continue to review" }).click();
  await expect(page).toHaveURL(/\/onboarding\/review$/);
  expect((await axe()).violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);

  await page.goto("/wardrobe");
  await page.getByRole("button", { name: "Edit Cream knit sweater" }).click();
  await expect(page.getByRole("dialog", { name: "Edit piece" })).toBeVisible();
  expect((await axe()).violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
});
