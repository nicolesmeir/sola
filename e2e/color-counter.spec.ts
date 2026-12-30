import { randomBytes } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";

/**
 * My Wardrobe's edit dialog: the "0/3 … 3/3" counter beside COLORS (UP TO 3). Uses the local fake
 * AI and photo store (no paid API call); a separate file so it doesn't touch wardrobe.spec.ts.
 */
test.skip(Boolean(process.env.E2E_BASE_URL), "uses the local fake AI and photo store");

const PASSWORD = "e2e-correct-horse-1";
const newEmail = () => `e2e.colorcount.${Date.now()}.${randomBytes(3).toString("hex")}@example.test`;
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

test("My Wardrobe: the colors label counts picks live, 0/3 to 3/3, and says it to screen readers", async ({ page }) => {
  await withOneTop(page);
  await page.getByRole("button", { name: "Edit Cream knit sweater" }).click();
  const dialog = page.getByRole("dialog", { name: "Edit piece" });
  // The group keeps its plain name; the count is seen beside it and heard from the live line.
  const picker = dialog.getByRole("group", { name: "Colors (up to 3)", exact: true });
  const legend = picker.locator("legend");
  const spoken = dialog.locator("[aria-live=polite]").filter({ hasText: "colors selected" });
  const tap = (name: string) => picker.getByRole("checkbox", { name, exact: true }).click();

  await expect(legend).toHaveText("Colors (up to 3)1/3"); // opens with the tagged Cream
  await expect(spoken).toHaveText("1 of 3 colors selected");

  await tap("Cream");
  await expect(legend).toHaveText("Colors (up to 3)0/3");
  await expect(spoken).toHaveText("0 of 3 colors selected");
  for (const [color, n] of [["Navy", 1], ["Camel", 2], ["Red", 3]] as const) {
    await tap(color);
    await expect(legend).toHaveText(`Colors (up to 3)${n}/3`);
    await expect(spoken).toHaveText(`${n} of 3 colors selected`);
  }
  await tap("Olive"); // a 4th is refused, as before, so the count stays
  await expect(legend).toHaveText("Colors (up to 3)3/3");
  await tap("Navy");
  await expect(legend).toHaveText("Colors (up to 3)2/3");
  await expect(spoken).toHaveText("2 of 3 colors selected");

  const results = await new AxeBuilder({ page }).include("dialog").withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);

  // A fresh open counts what's saved, not what was tapped before closing.
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: "Edit Cream knit sweater" }).click();
  await expect(legend).toHaveText("Colors (up to 3)1/3");
});
