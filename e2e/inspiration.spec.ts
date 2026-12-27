import { randomBytes } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";

/**
 * Onboarding step 2: inspiration upload + AI style analysis. Locally and in CI the backend
 * runs with AI_FAKE=1 and STORAGE_FAKE=1 (playwright.config.ts): no paid API call, no bucket.
 * Against a deployed URL these specs skip (analysis is off there until the key is set).
 */
test.skip(Boolean(process.env.E2E_BASE_URL), "uses the local fake AI and photo store");

const PASSWORD = "e2e-correct-horse-1";
const newEmail = () => `e2e.inspo.${Date.now()}.${randomBytes(3).toString("hex")}@example.test`;
const newIp = () => `10.${[0, 0, 0].map(() => randomBytes(1)[0]).join(".")}`.replace(/\.(\d+)$/, (_, d) => `.${Math.max(1, Number(d))}`);

test.beforeEach(async ({ page, baseURL }) => {
  // Long flows (sign-up, questionnaire, several uploads) against a remote database.
  test.slow();
  const ip = newIp();
  await page.route(`${baseURL}/**`, (route) => route.continue({ headers: { ...route.request().headers(), "x-real-ip": ip } }));
});

const COLORS = ["#c8a27a", "#36393b", "#f3ede2", "#e8b4b8", "#7a8b6f", "#1f2a44", "#d9c2a7", "#a24951", "#ffffff"];
/** n distinct plain-colour "looks" (more than COLORS: generated shades). */
const shade = (i: number) => COLORS[i] ?? `#${(0x203040 + i * 0x0a0b0c).toString(16).slice(-6)}`;
async function looks(n: number) {
  return Promise.all(
    Array.from({ length: n }, (_, i) => shade(i)).map(async (background, i) => ({
      name: `look-${i + 1}.jpg`,
      mimeType: "image/jpeg",
      buffer: await sharp({ create: { width: 900, height: 1200, channels: 3, background } }).jpeg().toBuffer(),
    })),
  );
}

/** A fresh student who has answered the questionnaire (lands on step 2). */
async function toInspirationStep(page: Page) {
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
  await expect(page.getByRole("heading", { level: 1, name: "Show SOLA Your Style" })).toBeVisible();
}

const fileInput = (page: Page) => page.locator("#inspiration-files");

test("upload looks → analyze (fake AI) → style summary → continue to the wardrobe step", async ({ page }) => {
  await toInspirationStep(page);
  await expect(page.getByText(/sends the looks you chose for the analysis and your style answers to Anthropic/)).toBeVisible();
  const analyze = page.getByRole("button", { name: "Analyze my style" });
  await expect(analyze).toBeDisabled();

  await fileInput(page).setInputFiles(await looks(3));
  await expect(page.getByRole("img", { name: /^Inspiration look \d$/ })).toHaveCount(3);
  await expect(page.getByText("2 analyses left today")).toBeVisible();

  await analyze.click();
  await expect(page.getByText("Quiet Luxury & Soft Tailoring")).toBeVisible();
  await expect(page.getByText("Analysis complete")).toBeVisible();

  // Reload: the saved summary is shown again, nothing re-analyzed.
  await page.reload();
  await expect(page.getByText("Quiet Luxury & Soft Tailoring")).toBeVisible();

  await page.getByRole("button", { name: "Continue to wardrobe setup" }).click();
  await expect(page).toHaveURL(/\/onboarding\/wardrobe$/);
  await expect(page.getByRole("heading", { level: 1, name: "Build your wardrobe with ease" })).toBeVisible();
});

test("removing a look clears the summary; up to 15 looks, of which the student chooses 8 for analysis", async ({ page }) => {
  await toInspirationStep(page);
  await fileInput(page).setInputFiles(await looks(3));
  await expect(page.getByRole("img", { name: /^Inspiration look/ })).toHaveCount(3);
  await expect(page.getByText("3 looks selected · Choose 3–8 for analysis.")).toBeVisible();
  await page.getByRole("button", { name: "Analyze my style" }).click();
  await expect(page.getByText("Analysis complete")).toBeVisible();

  await page.getByRole("button", { name: "Remove look 1" }).click();
  await expect(page.getByRole("img", { name: /^Inspiration look/ })).toHaveCount(2);
  await expect(page.getByText("Analysis complete")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Analyze my style" })).toBeDisabled();
  await expect(page.getByText("Add at least 3 looks to analyze your style.")).toBeVisible();

  // The gallery holds 15; the first 8 are chosen for analysis automatically.
  await fileInput(page).setInputFiles(await looks(14));
  await expect(page.getByRole("img", { name: /^Inspiration look/ })).toHaveCount(15, { timeout: 90_000 });
  await expect(page.locator("main").getByRole("alert")).toHaveText("Only 15 looks fit, so 1 photo was left out.");
  await expect(fileInput(page)).toBeDisabled();
  await expect(page.getByText("8 looks selected · Choose 3–8 for analysis. All 8 spots are taken: deselect a look to choose another.")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Look \d+ is in the analysis/ })).toHaveCount(8);
  await expect(page.getByRole("button", { name: /the analysis is full, deselect a look first$/ })).toHaveCount(7);
  for (const full of await page.getByRole("button", { name: /the analysis is full, deselect a look first$/ }).all()) await expect(full).toBeDisabled();

  // Swap one look: take look 1 out, then add look 12.
  await page.getByRole("button", { name: "Look 1 is in the analysis. Remove it from the analysis" }).click();
  await expect(page.getByText("7 looks selected · Choose 3–8 for analysis.")).toBeVisible();
  const add12 = page.getByRole("button", { name: "Add look 12 to the analysis" });
  await expect(add12).toBeEnabled(); // the first change is saved
  await add12.click();
  const in12 = page.getByRole("button", { name: "Look 12 is in the analysis. Remove it from the analysis" });
  await expect(in12).toHaveAttribute("aria-pressed", "true");
  await expect(in12).toBeEnabled(); // saved
  await expect(page.getByText("8 looks selected · Choose 3–8 for analysis. All 8 spots are taken: deselect a look to choose another.")).toBeVisible();

  // Saved: the same choice after a reload.
  await page.reload();
  await expect(page.getByRole("button", { name: "Look 12 is in the analysis. Remove it from the analysis" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Look 1: the analysis is full, deselect a look first" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Analyze my style" })).toBeEnabled();
});

test("the inspiration step has no WCAG 2.0 A/AA violations", async ({ page }) => {
  await toInspirationStep(page);
  await fileInput(page).setInputFiles(await looks(3));
  await page.getByRole("button", { name: "Analyze my style" }).click();
  await expect(page.getByText("Analysis complete")).toBeVisible();
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`)).toEqual([]);
});
