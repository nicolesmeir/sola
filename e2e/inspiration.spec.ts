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
async function looks(n: number) {
  return Promise.all(
    COLORS.slice(0, n).map(async (background, i) => ({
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
  await expect(page.getByText(/sends your inspiration photos and style answers to Anthropic/)).toBeVisible();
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

test("removing a look clears the summary; at most 8 looks", async ({ page }) => {
  await toInspirationStep(page);
  await fileInput(page).setInputFiles(await looks(3));
  await expect(page.getByRole("img", { name: /^Inspiration look/ })).toHaveCount(3);
  await page.getByRole("button", { name: "Analyze my style" }).click();
  await expect(page.getByText("Analysis complete")).toBeVisible();

  await page.getByRole("button", { name: "Remove look 1" }).click();
  await expect(page.getByRole("img", { name: /^Inspiration look/ })).toHaveCount(2);
  await expect(page.getByText("Analysis complete")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Analyze my style" })).toBeDisabled();
  await expect(page.getByText("Add at least 3 looks to analyze your style.")).toBeVisible();

  await fileInput(page).setInputFiles(await looks(7));
  await expect(page.getByRole("img", { name: /^Inspiration look/ })).toHaveCount(8);
  await expect(page.locator("main").getByRole("alert")).toHaveText("Only 8 looks fit, so 1 photo was left out.");
  await expect(fileInput(page)).toBeDisabled();
});

test("the inspiration step has no WCAG 2.0 A/AA violations", async ({ page }) => {
  await toInspirationStep(page);
  await fileInput(page).setInputFiles(await looks(3));
  await page.getByRole("button", { name: "Analyze my style" }).click();
  await expect(page.getByText("Analysis complete")).toBeVisible();
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`)).toEqual([]);
});
