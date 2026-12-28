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

test("My Wardrobe: a 4th color keeps the 3 picked and says how to pick another; unpicking one clears it", async ({ page }) => {
  await toWardrobeStep(page);
  await files(page).setInputFiles(await pieces(2));
  await expect(cards(page)).toHaveCount(2, { timeout: 60_000 }); // slow under full-suite load
  await page.goto("/wardrobe");

  const dialog = page.getByRole("dialog", { name: "Edit piece" });
  const picker = dialog.getByRole("group", { name: "Colors (up to 3)" });
  const picked = picker.getByRole("checkbox", { checked: true });
  const notice = dialog.getByRole("status");
  const NOTICE = "You can select up to 3 colors — unselect one to pick another.";

  // Up to 3 colors: no notice.
  await page.getByRole("button", { name: "Edit Cream knit sweater" }).click();
  await expect(picked).toHaveText(["Cream"]);
  await picker.getByRole("checkbox", { name: "Navy" }).click();
  await picker.getByRole("checkbox", { name: "Camel" }).click();
  await expect(picked).toHaveText(["Cream", "Camel", "Navy"]); // on-screen order
  await expect(notice).toHaveText("");

  // A 4th: refused, the 3 stay, and the notice explains.
  await picker.getByRole("checkbox", { name: "Red", exact: true }).click();
  await expect(picker.getByRole("checkbox", { name: "Red", exact: true })).toHaveAttribute("aria-checked", "false");
  await expect(picked).toHaveText(["Cream", "Camel", "Navy"]);
  await expect(notice).toHaveText(NOTICE);

  // Unpicking one clears it, and there's room for the new color.
  await picker.getByRole("checkbox", { name: "Navy" }).click();
  await expect(notice).toHaveText("");
  await picker.getByRole("checkbox", { name: "Red", exact: true }).click();
  await expect(picked).toHaveText(["Cream", "Camel", "Red"]);
  await expect(notice).toHaveText("");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await page.reload();
  await expect(page.getByText("Top · Cream, Camel, Red")).toBeVisible();

  // The notice doesn't follow her: closing, or opening another piece, starts without it.
  await page.getByRole("button", { name: "Edit Cream knit sweater" }).click();
  await picker.getByRole("checkbox", { name: "Navy" }).click();
  await expect(notice).toHaveText(NOTICE);
  await dialog.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Edit Cream knit sweater" }).click();
  await expect(notice).toHaveText("");
  await expect(picked).toHaveText(["Cream", "Camel", "Red"]); // nothing unsaved kept either
  await picker.getByRole("checkbox", { name: "Navy" }).click();
  await expect(notice).toHaveText(NOTICE);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Edit Charcoal wide-leg trousers" }).click();
  await expect(notice).toHaveText("");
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
