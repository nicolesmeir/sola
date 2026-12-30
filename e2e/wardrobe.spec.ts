import { randomBytes } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type Route } from "@playwright/test";
import sharp from "sharp";
import { canUseTestDb, clearPieceType, makePieceUntagged } from "./helpers/db";

/**
 * Onboarding steps 3–4 (wardrobe, review) and My Wardrobe. Locally and in CI the backend runs
 * with the fake AI (tags cycle top, bottom, shoes, dress, trench coat, …) and in-memory photos:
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
  const email = newEmail();
  await page.goto("/signup");
  await page.getByLabel("First name").fill("Maya");
  await page.getByLabel("Email").fill(email);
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
  return email;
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

  // Delete asks first ("Delete this piece?"), and it stays deleted after a reload.
  await page.getByRole("button", { name: "Edit Black loafers" }).click();
  await dialog.getByRole("button", { name: "Delete piece" }).click();
  await dialog.getByRole("group", { name: "Delete this piece?" }).getByRole("button", { name: "Delete", exact: true }).click();
  await expect(dialog).toBeHidden();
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
  await expect(types).toHaveText(["Top", "Bottom", "Dress", "Outerwear", "Trench Coat", "Blazer", "Jacket", "Shoes", "Bag", "Accessory", "Scarf"]);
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

test("My Wardrobe: Save explains a missing name, type or color under that field, and each message clears once it's fixed", async ({ page }) => {
  const email = await toWardrobeStep(page);
  await files(page).setInputFiles(await pieces(1));
  await expect(cards(page)).toHaveCount(1, { timeout: 60_000 }); // slow under full-suite load

  await page.goto("/wardrobe");
  await page.getByRole("button", { name: "Edit Cream knit sweater" }).click();
  const dialog = page.getByRole("dialog", { name: "Edit piece" });
  const nameField = dialog.getByLabel("Name");
  const nameError = dialog.getByText("Please add a name for this piece.");
  const typeError = dialog.getByText("Please choose a type.");
  const colorError = dialog.getByText("Please pick at least one color.");
  await expect(dialog.getByRole("alert")).toHaveText(["", "", ""]); // nothing shown before she tries to save

  // No name and no color: two messages, each under its own field; the dialog stays open.
  await nameField.fill("   ");
  await dialog.getByRole("checkbox", { name: "Cream" }).click();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(nameError).toBeVisible();
  await expect(colorError).toBeVisible();
  await expect(typeError).toHaveCount(0);
  await expect(nameField).toBeFocused(); // taken to the first field that needs her
  await expect(nameField).toHaveAttribute("aria-invalid", "true");
  await expect(nameField).toHaveAttribute("aria-describedby", "edit-name-error");
  await expect(dialog.getByRole("group", { name: "Colors (up to 3)" })).toHaveAttribute("aria-describedby", "edit-colors-error");
  await expect(dialog.locator("#edit-name-error")).toHaveText("Please add a name for this piece.");
  await expect(dialog.locator("#edit-colors-error")).toHaveText("Please pick at least one color.");

  // Each message goes as soon as that field is filled, without saving again.
  await nameField.fill("Soft knit sweater");
  await expect(nameError).toHaveCount(0);
  await expect(nameField).not.toHaveAttribute("aria-invalid");
  await expect(colorError).toBeVisible();
  await dialog.getByRole("checkbox", { name: "Camel" }).click();
  await expect(colorError).toHaveCount(0);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Top · Camel")).toBeVisible();

  // A piece without a type (as when AI tagging is off): the message sits under Type.
  test.skip(!canUseTestDb(), "needs the local test database to clear a piece's type");
  await clearPieceType(email, "Soft knit sweater");
  await page.reload();
  await page.getByRole("button", { name: "Edit Soft knit sweater" }).click();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(typeError).toBeVisible();
  await expect(dialog.locator("#edit-type-error")).toHaveText("Please choose a type.");
  await expect(dialog.getByRole("group", { name: "Type" })).toHaveAttribute("aria-describedby", "edit-type-error");
  await expect(nameError).toHaveCount(0);
  await expect(colorError).toHaveCount(0);
  await expect(dialog.getByRole("radio", { name: "Top" })).toBeFocused();
  await dialog.getByRole("radio", { name: "Bottom" }).click();
  await expect(typeError).toHaveCount(0);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await page.reload();
  await expect(page.getByText("Bottom · Camel")).toBeVisible();
});

test("My Wardrobe: an unnamed piece (AI tagging off) stays visible and usable; the quick type menu still works; Enter shows the same messages; naming it saves", async ({ page }) => {
  test.skip(!canUseTestDb(), "needs the local test database to make a piece untagged");
  const email = await toWardrobeStep(page);
  await files(page).setInputFiles(await pieces(2));
  await expect(cards(page)).toHaveCount(2, { timeout: 60_000 }); // slow under full-suite load

  // Onboarding: the untagged piece shows as "New piece", and its quick type menu (no dialog, no name needed) works.
  await makePieceUntagged(email, "Cream knit sweater");
  await page.reload();
  await expect(page.getByRole("button", { name: "Edit New piece" })).toBeVisible();
  await page.getByRole("combobox", { name: "Type of this piece" }).selectOption({ label: "Top" });
  await expect(page.getByRole("button", { name: "Edit Top" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Edit Top" })).toBeVisible(); // saved without a name

  // My Wardrobe: still on the grid (titled by its type), and the Top filter finds it.
  await page.goto("/wardrobe");
  await expect(cards(page)).toHaveCount(2);
  await page.getByRole("button", { name: "Top (1)" }).click();
  await expect(cards(page)).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Edit Top" })).toBeVisible();

  // Opened: Save says what's missing and puts her in the Name field.
  await page.getByRole("button", { name: "Edit Top" }).click();
  const dialog = page.getByRole("dialog", { name: "Edit piece" });
  const nameField = dialog.getByLabel("Name");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.locator("#edit-name-error")).toHaveText("Please add a name for this piece.");
  await expect(dialog.locator("#edit-colors-error")).toHaveText("Please pick at least one color.");
  await expect(nameField).toBeFocused();

  // Enter in Name (#75) runs the same checks: the name message goes, the color one stays, nothing is saved.
  await nameField.fill("Soft knit sweater");
  await nameField.press("Enter");
  await expect(dialog).toBeVisible();
  await expect(dialog.locator("#edit-name-error")).toHaveText("");
  await expect(dialog.locator("#edit-colors-error")).toHaveText("Please pick at least one color.");

  // With a color, Enter saves it: "Piece saved", the new name on the card, and it stays after a reload.
  await dialog.getByRole("checkbox", { name: "Cream" }).click();
  await expect(dialog.locator("#edit-colors-error")).toHaveText("");
  await nameField.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("status").filter({ hasText: "Piece saved" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Edit Soft knit sweater" })).toBeVisible();
  await expect(page.getByText("Top · Cream")).toBeVisible();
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

test("My Wardrobe: Delete piece asks first; Cancel keeps the piece, Delete removes it", async ({ page }) => {
  await toWardrobeStep(page);
  await files(page).setInputFiles(await pieces(2));
  await expect(cards(page)).toHaveCount(2, { timeout: 60_000 }); // slow under full-suite load
  await page.goto("/wardrobe");
  const dialog = page.getByRole("dialog", { name: "Edit piece" });
  const question = dialog.getByRole("group", { name: "Delete this piece?" });

  // The first tap only asks: nothing is deleted, Save steps aside, and focus lands on the safe choice.
  await page.getByRole("button", { name: "Edit Cream knit sweater" }).click();
  await expect(question).toHaveCount(0);
  await dialog.getByRole("button", { name: "Delete piece" }).click();
  await expect(question).toBeVisible();
  await expect(question.getByRole("button", { name: "Cancel" })).toBeFocused();
  await expect(question.getByRole("button", { name: "Delete", exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Save" })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Delete piece" })).toHaveCount(0);
  await page.reload();
  await expect(cards(page)).toHaveCount(2); // still there

  // Cancel: back to the normal footer, piece kept.
  await page.getByRole("button", { name: "Edit Cream knit sweater" }).click();
  await dialog.getByRole("button", { name: "Delete piece" }).click();
  await question.getByRole("button", { name: "Cancel" }).click();
  await expect(question).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Delete piece" })).toBeFocused();
  await expect(dialog.getByRole("button", { name: "Save" })).toBeVisible();

  // A question left open doesn't follow her: closing, or opening another piece, starts fresh.
  await dialog.getByRole("button", { name: "Delete piece" }).click();
  await expect(question).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: "Edit Cream knit sweater" }).click();
  await expect(question).toHaveCount(0);
  await dialog.getByRole("button", { name: "Delete piece" }).click();
  await dialog.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Edit Charcoal wide-leg trousers" }).click();
  await expect(question).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Delete piece" })).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(cards(page)).toHaveCount(2);

  // Delete: gone, the dialog closes, and it stays gone after a reload.
  await page.getByRole("button", { name: "Edit Cream knit sweater" }).click();
  await dialog.getByRole("button", { name: "Delete piece" }).click();
  await question.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(cards(page)).toHaveCount(1);
  await page.reload();
  await expect(page.getByText("Cream knit sweater")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Edit Charcoal wide-leg trousers" })).toBeVisible();
});

test("My Wardrobe: the Delete question goes through the one-at-a-time guard: one request, locked while deleting, bounded at 20 s; Piece deleted only after it succeeds", async ({ page }) => {
  await toWardrobeStep(page);
  await files(page).setInputFiles(await pieces(1));
  await expect(cards(page)).toHaveCount(1, { timeout: 60_000 }); // slow under full-suite load

  // A controllable clock (it keeps ticking normally until we jump ahead), installed before My Wardrobe loads.
  await page.clock.install();
  await page.goto("/wardrobe");

  // The dialog's delete (a Server Action POST) is held and never answered, until the "network" drops it.
  const held: Route[] = [];
  let hang = true;
  await page.route("**/wardrobe", async (route) => {
    const req = route.request();
    if (req.method() !== "POST" || !req.headers()["next-action"] || !hang) return route.fallback();
    held.push(route);
  });

  const dialog = page.getByRole("dialog", { name: "Edit piece" });
  const question = dialog.getByRole("group", { name: "Delete this piece?" });
  const confirm = question.getByRole("button", { name: /^(Delete|Deleting…)$/ });
  const deleted = page.getByRole("status").filter({ hasText: "Piece deleted" });

  // Cancel never deletes and never says "Piece deleted".
  await page.getByRole("button", { name: "Edit Cream knit sweater" }).click();
  await dialog.getByRole("button", { name: "Delete piece" }).click();
  await question.getByRole("button", { name: "Cancel" }).click();
  await expect(question).toHaveCount(0);
  expect(held).toHaveLength(0);
  await expect(deleted).toHaveCount(0);

  // Two taps on Delete in the same instant send one request; everything waits while it runs.
  await dialog.getByRole("button", { name: "Delete piece" }).click();
  await confirm.evaluate((b: HTMLButtonElement) => {
    b.click();
    b.click();
  });
  await expect(confirm).toHaveAccessibleName("Deleting…");
  await expect(confirm).toBeDisabled();
  await expect(confirm).toHaveAttribute("aria-busy", "true");
  await expect(question.getByRole("button", { name: "Cancel" })).toBeDisabled();
  await expect(dialog.getByRole("button", { name: "Close" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  await page.clock.fastForward(19_000);
  await expect(confirm).toHaveAccessibleName("Deleting…");
  expect(held).toHaveLength(1);

  // After 20 s without an answer: a message, and the dialog works again. Nothing was deleted.
  await page.clock.fastForward(1_000);
  await expect(dialog.getByRole("alert").filter({ hasText: /\S/ })).toHaveText("We couldn't delete this piece. Please try again."); // the one message shown (field messages are empty)
  await expect(confirm).toHaveAccessibleName("Delete");
  await expect(confirm).toBeEnabled();
  await expect(dialog.getByRole("button", { name: "Close" })).toBeEnabled();
  await expect(deleted).toHaveCount(0);

  // The stuck request finally fails (as a dropped connection does); Delete again goes through.
  hang = false;
  for (const route of held) await route.abort("connectionreset");
  await confirm.click();
  await expect(dialog).toBeHidden();
  await expect(deleted).toBeVisible();
  await expect(cards(page)).toHaveCount(0);
  expect(held).toHaveLength(1);
});

test("My Wardrobe: Save shows Saving… and waits; a double-click sends one request; a failed save can be retried", async ({ page }) => {
  await toWardrobeStep(page);
  await files(page).setInputFiles(await pieces(1));
  await expect(cards(page)).toHaveCount(1, { timeout: 60_000 }); // slow under full-suite load
  await page.goto("/wardrobe");

  // The dialog's save goes out as a Server Action (a POST with a Next-Action header): hold it, count it, or fail it.
  let saves = 0;
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  let mode: "hold" | "fail" | "pass" = "hold";
  await page.route("**/wardrobe", async (route) => {
    const req = route.request();
    if (req.method() !== "POST" || !req.headers()["next-action"]) return route.continue();
    saves++;
    if (mode === "fail") return route.abort("connectionreset");
    if (mode === "hold") await held;
    return route.continue();
  });

  const dialog = page.getByRole("dialog", { name: "Edit piece" });
  const save = dialog.getByRole("button", { name: /^(Save|Saving…)$/ });
  await page.getByRole("button", { name: "Edit Cream knit sweater" }).click();
  await dialog.getByLabel("Name").fill("Soft knit sweater");

  // Two clicks in the same instant, before React can redraw the button as disabled.
  await save.evaluate((b: HTMLButtonElement) => {
    b.click();
    b.click();
  });
  await expect(save).toHaveText("Saving…");
  await expect(save).toBeDisabled();
  await expect(save).toHaveAttribute("aria-busy", "true");
  await expect(dialog.getByRole("button", { name: "Delete piece" })).toBeDisabled();
  await expect(dialog.getByRole("button", { name: "Close" })).toBeDisabled();
  await page.keyboard.press("Escape"); // waits too
  await expect(dialog).toBeVisible();
  await save.click({ force: true }); // a third try while it's saving
  await page.waitForTimeout(300);
  expect(saves).toBe(1);

  release();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Soft knit sweater")).toBeVisible();
  expect(saves).toBe(1);

  // A save that fails (connection dropped): a message, and Save is ready to try again.
  mode = "fail";
  await page.getByRole("button", { name: "Edit Soft knit sweater" }).click();
  await dialog.getByLabel("Name").fill("Ivory knit sweater");
  await save.click();
  await expect(dialog.getByText("We couldn't save this piece. Please try again.")).toBeVisible();
  await expect(save).toHaveText("Save");
  await expect(save).toBeEnabled();
  await expect(save).not.toHaveAttribute("aria-busy", "true");
  await expect(dialog.getByRole("button", { name: "Close" })).toBeEnabled();

  mode = "pass";
  await save.click();
  await expect(dialog).toBeHidden();
  await page.reload();
  await expect(page.getByText("Ivory knit sweater")).toBeVisible();
  expect(saves).toBe(3);
});

test("My Wardrobe: a save that never answers ends in a message after 20 s, and the dialog can be closed again", async ({ page }) => {
  await toWardrobeStep(page);
  await files(page).setInputFiles(await pieces(1));
  await expect(cards(page)).toHaveCount(1, { timeout: 60_000 }); // slow under full-suite load

  // A controllable clock (it keeps ticking normally until we jump ahead), installed before My Wardrobe loads.
  await page.clock.install();
  await page.goto("/wardrobe");

  // The dialog's save (a Server Action POST) is held and never answered, until the "network" drops it.
  const held: Route[] = [];
  let hang = true;
  await page.route("**/wardrobe", async (route) => {
    const req = route.request();
    if (req.method() !== "POST" || !req.headers()["next-action"] || !hang) return route.fallback();
    held.push(route);
  });

  const dialog = page.getByRole("dialog", { name: "Edit piece" });
  const save = dialog.getByRole("button", { name: /^(Save|Saving…)$/ });
  const close = dialog.getByRole("button", { name: "Close" });
  await page.getByRole("button", { name: "Edit Cream knit sweater" }).click();
  await dialog.getByLabel("Name").fill("Soft knit sweater");
  await save.click();

  // Locked only while the request is in flight…
  await expect(save).toHaveText("Saving…");
  await expect(close).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  await page.clock.fastForward(19_000);
  await expect(save).toHaveText("Saving…");
  await expect(close).toBeDisabled();
  expect(held).toHaveLength(1);

  // …and after 20 s without an answer she gets a message, and everything works again.
  await page.clock.fastForward(1_000);
  await expect(dialog.getByRole("alert").filter({ hasText: /\S/ })).toHaveText("We couldn't save this piece. Please try again."); // the one message shown (field messages are empty)
  await expect(save).toHaveText("Save");
  await expect(save).toBeEnabled();
  await expect(save).not.toHaveAttribute("aria-busy", "true");
  await expect(close).toBeEnabled();
  await expect(dialog.getByLabel("Name")).toHaveValue("Soft knit sweater"); // her edit is kept
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "Edit Cream knit sweater" })).toBeVisible(); // nothing was saved

  // The stuck request finally fails (as a dropped connection does), and the same save then goes through.
  hang = false;
  for (const route of held) await route.abort("connectionreset");
  await page.getByRole("button", { name: "Edit Cream knit sweater" }).click();
  await dialog.getByLabel("Name").fill("Soft knit sweater");
  await save.click();
  await expect(dialog).toBeHidden();
  await page.reload();
  await expect(page.getByText("Soft knit sweater")).toBeVisible();
  expect(held).toHaveLength(1);
});

test("My Wardrobe: Trench Coat, Blazer and Jacket come right after Outerwear, in the pills, the type menu and the filters", async ({ page }) => {
  const email = await toWardrobeStep(page);
  await files(page).setInputFiles([...(await pieces(2)), ...(await pieces(1, 4))]); // sweater, trousers, camel trench coat
  await expect(cards(page)).toHaveCount(3, { timeout: 60_000 }); // slow under full-suite load

  // The fake AI files the camel trench coat under Trench Coat, with its own filter.
  await page.goto("/wardrobe");
  await expect(page.getByText("Trench Coat · Camel")).toBeVisible();
  await page.getByRole("button", { name: "Trench Coat (1)" }).click();
  await expect(page.getByRole("button", { name: "Trench Coat (1)" })).toHaveAttribute("aria-pressed", "true");
  await expect(cards(page)).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Edit Camel trench coat" })).toBeVisible();
  await page.getByRole("button", { name: /^All/ }).click();

  // Edit dialog: the pills in the approved order; save the sweater as a Blazer.
  await page.getByRole("button", { name: "Edit Cream knit sweater" }).click();
  const dialog = page.getByRole("dialog", { name: "Edit piece" });
  const types = dialog.getByRole("group", { name: "Type" }).getByRole("radio");
  for (const [i, type] of ["Outerwear", "Trench Coat", "Blazer", "Jacket", "Shoes"].entries()) await expect(types.nth(3 + i)).toHaveText(type);
  await dialog.getByRole("radio", { name: "Blazer" }).click();
  await expect(dialog.getByRole("radio", { name: "Blazer" })).toHaveAttribute("aria-checked", "true");
  await dialog.getByLabel("Name").fill("Cream wool blazer");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await page.reload();
  await expect(page.getByText("Blazer · Cream")).toBeVisible(); // saved, not just shown

  // A piece without a type (as when AI tagging is off): pick Jacket from the card's menu.
  test.skip(!canUseTestDb(), "needs the local test database to clear a piece's type");
  await clearPieceType(email, "Charcoal wide-leg trousers");
  await page.reload();
  const menu = page.getByRole("combobox", { name: "Type of this piece" });
  await expect(menu.locator("option")).toHaveText([
    "Choose type…", "Top", "Bottom", "Dress", "Outerwear", "Trench Coat", "Blazer", "Jacket", "Shoes", "Bag", "Accessory", "Scarf",
  ]);
  await menu.selectOption({ label: "Jacket" });
  await expect(page.getByText(/^Jacket · /)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/^Jacket · /)).toBeVisible();

  // Each new type has its own filter, showing only its piece.
  for (const [type, piece] of [["Trench Coat", "Camel trench coat"], ["Blazer", "Cream wool blazer"], ["Jacket", "Charcoal wide-leg trousers"]]) {
    await page.getByRole("button", { name: `${type} (1)` }).click();
    await expect(page.getByRole("button", { name: `${type} (1)` })).toHaveAttribute("aria-pressed", "true");
    await expect(cards(page)).toHaveCount(1);
    await expect(page.getByRole("button", { name: `Edit ${piece}` })).toBeVisible();
  }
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
