import { randomBytes } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";

/**
 * My Style: the AI analysis (aesthetic, palette, formulas), inspiration gallery, editable
 * preferences and reanalysis. Locally and in CI: fake AI and in-memory photos, no paid call.
 */
test.skip(Boolean(process.env.E2E_BASE_URL), "uses the local fake AI and photo store");

const PASSWORD = "e2e-correct-horse-1";
const newIp = () => `10.${[0, 0, 0].map(() => randomBytes(1)[0]).join(".")}`.replace(/\.(\d+)$/, (_, d) => `.${Math.max(1, Number(d))}`);

test.beforeEach(async ({ page, baseURL }) => {
  test.slow();
  const ip = newIp();
  await page.route(`${baseURL}/**`, (route) => route.continue({ headers: { ...route.request().headers(), "x-real-ip": ip } }));
});

const COLORS = ["#c8a27a", "#36393b", "#f3ede2", "#e8b4b8"];
const looks = (n: number) =>
  Promise.all(
    COLORS.slice(0, n).map(async (background, i) => ({
      name: `look-${i + 1}.jpg`,
      mimeType: "image/jpeg",
      buffer: await sharp({ create: { width: 900, height: 1200, channels: 3, background } }).jpeg().toBuffer(),
    })),
  );

/** A student who answered the questionnaire and skipped the style analysis, now on My Style. */
async function skippedAnalysis(page: Page) {
  const email = `e2e.mystyle.${Date.now()}.${randomBytes(3).toString("hex")}@example.test`;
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
  await page.getByRole("button", { name: "Continue without analysis for now" }).click();
  await expect(page).toHaveURL(/\/onboarding\/wardrobe$/);
  await page.goto("/style");
  await expect(page.getByRole("heading", { level: 1, name: "Your style profile" })).toBeVisible();
  return email;
}

const files = (page: Page) => page.locator("#style-inspiration-files");

test("skipped analysis → empty state → add looks → analyze → aesthetic, palette, formulas; delete marks it out of date", async ({ page, isMobile }) => {
  await skippedAnalysis(page);
  const nav = isMobile ? page.locator("nav[data-bottom-nav]") : page.getByRole("banner").getByRole("navigation", { name: "Main" });
  await expect(nav.getByRole("link", { name: "My Style" })).toHaveAttribute("aria-current", "page");
  await expect(nav.getByText("Soon")).toHaveCount(0);

  // Opening the page never analyzes: the empty state, and both analyses still left.
  await expect(page.getByRole("heading", { name: "Your style analysis is waiting" })).toBeVisible();
  await expect(page.getByText("Add at least 3 looks to analyze your style (0 of 3).")).toBeVisible();
  const analyze = page.getByRole("button", { name: "Analyze my style" });
  await expect(analyze).toBeDisabled();

  await files(page).setInputFiles(await looks(3));
  await expect(page.getByRole("img", { name: /^Inspiration look \d$/ })).toHaveCount(3);
  await expect(page.getByText("2 analyses left today")).toBeVisible();
  await expect(page.getByText(/sends the looks you chose for the analysis and your style answers to Anthropic/)).toBeVisible();
  await analyze.click();

  const analysis = page.locator("section", { has: page.locator("#analysis-title") });
  await expect(page.getByRole("heading", { name: "Quiet Luxury & Soft Tailoring" })).toBeVisible();
  await expect(page.getByText("Your style analysis is updated. Your next outfits will use it.")).toBeVisible();
  for (const color of ["Cream", "Charcoal", "Camel", "Champagne"]) {
    const name = analysis.getByText(color, { exact: true });
    await expect(name).toBeVisible();
    // Shown whole on every screen size: one line, never split mid-word or clipped.
    const lines = await name.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return new Set(Array.from(range.getClientRects(), (r) => Math.round(r.top))).size;
    });
    expect(lines).toBe(1);
  }
  await expect(analysis.getByText("#C8A27A")).toBeVisible();
  await expect(analysis.getByText(/Formula A:/)).toBeVisible();
  await expect(page.getByText("1 analysis left today")).toBeVisible();

  // Saved: a reload shows the same analysis without analyzing again.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Quiet Luxury & Soft Tailoring" })).toBeVisible();
  await expect(page.getByText(/^Analyzed \d{1,2} \w{3} \d{4}$/)).toBeVisible();
  await expect(page.getByText("1 analysis left today")).toBeVisible();
  // Nothing changed: reanalyzing reuses the saved analysis (no AI call, no analysis used).
  await page.getByRole("button", { name: "Reanalyze my style" }).click();
  await expect(page.getByText(/already up to date/)).toBeVisible();
  await expect(page.getByText("1 analysis left today")).toBeVisible();

  // Deleting asks first: "Keep it" and Esc both cancel.
  await page.getByRole("button", { name: "Delete look 1" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete look 1?" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Keep it" })).toBeFocused();
  await dialog.getByRole("button", { name: "Keep it" }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: "Delete look 1" }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.getByRole("img", { name: /^Inspiration look \d$/ })).toHaveCount(3);

  // Confirmed: the look goes, and the analysis stays but is marked out of date.
  await page.getByRole("button", { name: "Delete look 1" }).click();
  await page.getByRole("dialog", { name: "Delete look 1?" }).getByRole("button", { name: "Delete look" }).click();
  await expect(page.getByRole("img", { name: /^Inspiration look \d$/ })).toHaveCount(2);
  await expect(page.getByText("Out of date")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Quiet Luxury & Soft Tailoring" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Reanalyze my style" })).toBeDisabled(); // below 3 looks
  await page.reload();
  await expect(page.getByText("Out of date")).toBeVisible();
  await expect(page.getByRole("img", { name: /^Inspiration look \d$/ })).toHaveCount(2);
});

test("edit style preferences without repeating onboarding; still saved after logging out and in", async ({ page }) => {
  const email = await skippedAnalysis(page);
  const prefs = page.locator("section", { has: page.locator("#prefs-title") });
  await expect(prefs.getByText("Relaxed & Oversized")).toBeVisible();

  await prefs.getByRole("link", { name: "Edit preferences" }).click();
  await expect(page).toHaveURL(/\/style\/preferences$/);
  await expect(page.getByRole("link", { name: "Back to My Style" })).toBeVisible();
  // Prefilled: Continue works straight away on the answered questions.
  for (let i = 0; i < 2; i++) await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("radio", { name: /Feminine & Flowing/ }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Save answers" }).click();

  await expect(page.getByText("Your style preferences are saved.")).toBeVisible();
  // Shown once: the address is tidied, so a refresh doesn't repeat it.
  await expect(page).toHaveURL(/\/style$/);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Your style profile" })).toBeVisible();
  await expect(page.getByText("Your style preferences are saved.")).toHaveCount(0);
  await expect(prefs.getByText("Feminine & Flowing")).toBeVisible();
  await expect(prefs.getByText("Relaxed & Oversized")).toHaveCount(0);
  // Onboarding wasn't reset: still on the wardrobe step.
  await page.getByRole("link", { name: "Continue setup" }).click();
  await expect(page).toHaveURL(/\/onboarding\/wardrobe$/);

  await page.goto("/stylist");
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Enter Your Atelier" }).click();
  await page.waitForURL(/\/(stylist|onboarding\/wardrobe)$/);
  await page.goto("/style");
  await expect(prefs.getByText("Feminine & Flowing")).toBeVisible();
});

test("choose which looks are analyzed: a different choice marks the analysis out of date, the same choice is up to date again", async ({ page }) => {
  await skippedAnalysis(page);
  await files(page).setInputFiles(await looks(4));
  await expect(page.getByRole("img", { name: /^Inspiration look \d$/ })).toHaveCount(4);
  await expect(page.getByText("4 looks selected · Choose 3–8 for analysis.")).toBeVisible();
  await page.getByRole("button", { name: "Analyze my style" }).click();
  await expect(page.getByRole("heading", { name: "Quiet Luxury & Soft Tailoring" })).toBeVisible();
  await expect(page.getByText("Up to date with your current looks and answers.")).toBeVisible();

  await page.getByRole("button", { name: "Look 4 is in the analysis. Remove it from the analysis" }).click();
  await expect(page.getByText("3 looks selected · Choose 3–8 for analysis.")).toBeVisible();
  await expect(page.getByText("Out of date")).toBeVisible();
  await expect(page.getByRole("button", { name: "Add look 4 to the analysis" })).toBeEnabled(); // saved
  await page.reload();
  await expect(page.getByText("Out of date")).toBeVisible();
  await expect(page.getByRole("button", { name: "Add look 4 to the analysis" })).toHaveAttribute("aria-pressed", "false");

  await page.getByRole("button", { name: "Add look 4 to the analysis" }).click();
  await expect(page.getByText("Out of date")).toHaveCount(0);
  await expect(page.getByText("Up to date with your current looks and answers.")).toBeVisible();
});

test("adding a look marks the analysis out of date, and deleting it again shows up to date without a reload", async ({ page }) => {
  await skippedAnalysis(page);
  await files(page).setInputFiles(await looks(3));
  await expect(page.getByRole("img", { name: /^Inspiration look \d$/ })).toHaveCount(3);
  await page.getByRole("button", { name: "Analyze my style" }).click();
  await expect(page.getByText("Up to date with your current looks and answers.")).toBeVisible();

  await files(page).setInputFiles(await looks(1));
  await expect(page.getByRole("img", { name: /^Inspiration look \d$/ })).toHaveCount(4);
  await expect(page.getByText("Out of date")).toBeVisible();

  await page.getByRole("button", { name: "Delete look 4" }).click();
  await page.getByRole("dialog", { name: "Delete look 4?" }).getByRole("button", { name: "Delete look" }).click();
  await expect(page.getByRole("img", { name: /^Inspiration look \d$/ })).toHaveCount(3);
  await expect(page.getByText("Out of date")).toHaveCount(0); // no reload needed
  await expect(page.getByText("Up to date with your current looks and answers.")).toBeVisible();
});

test("on phones, a shortcut near the top takes her to the inspiration looks", async ({ page, isMobile }) => {
  await skippedAnalysis(page);
  const shortcut = page.getByRole("link", { name: /Manage inspiration looks/ });
  if (!isMobile) {
    await expect(shortcut).toBeHidden(); // the gallery is already beside the analysis
    return;
  }
  await expect(shortcut).toBeVisible();
  await expect(shortcut).toContainText("(0/15)");
  await expect(page.locator("#looks-title")).not.toBeInViewport();
  await shortcut.click();
  await expect(page.locator("#looks-title")).toBeInViewport();
  await expect(page.locator("#looks-title")).toBeFocused();
});

test("My Style with an analysis has no WCAG 2.0 A/AA violations", async ({ page }) => {
  await skippedAnalysis(page);
  await files(page).setInputFiles(await looks(3));
  await expect(page.getByRole("img", { name: /^Inspiration look \d$/ })).toHaveCount(3);
  await page.getByRole("button", { name: "Analyze my style" }).click();
  await expect(page.getByRole("heading", { name: "Quiet Luxury & Soft Tailoring" })).toBeVisible();
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`)).toEqual([]);
});
