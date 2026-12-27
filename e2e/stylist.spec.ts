import { randomBytes } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { canUseTestDb, markOnboardingDone, storedDisplayName } from "./helpers/db";

/** AI Stylist home: preview for every signed-in student, honest replies, no invented outfits. */
const PASSWORD = "e2e-correct-horse-1";
const newEmail = () => `e2e.stylist.${Date.now()}.${randomBytes(3).toString("hex")}@example.test`;
const newIp = () => `10.${[0, 0, 0].map(() => randomBytes(1)[0]).join(".")}`.replace(/\.(\d+)$/, (_, d) => `.${Math.max(1, Number(d))}`);

test.beforeEach(async ({ page, baseURL }) => {
  const ip = newIp();
  await page.route(`${baseURL}/**`, (route) => route.continue({ headers: { ...route.request().headers(), "x-real-ip": ip } }));
});

async function signUp(page: Page, name = "Maya") {
  const email = newEmail();
  await page.goto("/signup");
  await page.getByLabel("First name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Begin Personal Style Setup" }).click();
  await expect(page).toHaveURL(/\/onboarding\/style$/);
  return email;
}

const box = (page: Page) => page.getByLabel("Describe your day, mood, or occasion");

test("greets the student by name and the starter chips fill the message box", async ({ page }) => {
  await signUp(page, "Noa");
  await page.goto("/stylist");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Good (morning|afternoon|evening), Noa\. What are we dressing for today\?$/);
  await expect(page.getByRole("button", { name: "Send" })).toBeDisabled();
  await page.getByRole("button", { name: "University" }).click();
  await expect(box(page)).toHaveValue(/classes on campus/);
  await expect(box(page)).toBeFocused();
  await expect(page.getByRole("button", { name: "Send" })).toBeEnabled();
});

test("before onboarding is finished, SOLA asks to continue setup (no outfit generated)", async ({ page }) => {
  await signUp(page);
  await page.goto("/stylist");
  await box(page).fill("I have a presentation tomorrow.");
  await page.getByRole("button", { name: "Send" }).click();

  await expect(page.getByText("I have a presentation tomorrow.")).toBeVisible();
  await expect(page.getByText("Let's finish your style setup first")).toBeVisible();
  await expect(box(page)).toHaveValue("");
  // The reply's button (not the banner's link) goes to the student's own step.
  await page.locator("[aria-live=polite]").getByRole("link", { name: "Continue setup" }).click();
  await expect(page).toHaveURL(/\/onboarding\/style$/);
});

test("after onboarding with an empty wardrobe, SOLA says what to add (no invented items)", async ({ page }) => {
  test.skip(!canUseTestDb(), "needs the local/CI test database fixture");
  const email = await signUp(page);
  await markOnboardingDone(email);
  await page.goto("/stylist");
  await expect(page.getByText("Finish your style setup to unlock outfits.")).toHaveCount(0); // no banner
  await box(page).fill("Something cosy for the library.");
  await page.keyboard.press("Enter");
  await expect(page.getByText(/To complete your outfits I need a top, a bottom and shoes/)).toBeVisible();
  await expect(page.locator("[aria-live=polite]").getByRole("link", { name: "Go to My Wardrobe" })).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(0);
});

test("names are shown capitalized everywhere, and stored as typed", async ({ page, isMobile }) => {
  const email = await signUp(page, "nicole");
  await page.goto("/stylist");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/, Nicole\. What are we dressing for today\?$/);
  await box(page).fill("Something for class");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.locator("[aria-live=polite]").getByText("Nicole", { exact: true })).toBeVisible();
  if (!isMobile) {
    await page.getByRole("button", { name: "Account menu" }).click();
    await expect(page.getByText("Nicole", { exact: true }).last()).toBeVisible();
  }
  if (canUseTestDb()) expect(await storedDisplayName(email)).toBe("nicole");
});

test("the stylist page has no WCAG 2.0 A/AA violations", async ({ page }) => {
  await signUp(page);
  await page.goto("/stylist");
  await box(page).fill("Dinner with friends.");
  await page.getByRole("button", { name: "Send" }).click();
  await page.waitForLoadState("networkidle");
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`)).toEqual([]);
});

test("Hebrew and Arabic messages are shown right-to-left in the box and the chat", async ({ page }) => {
  await signUp(page);
  await page.goto("/stylist");
  for (const text of ["יש לי הרצאות היום ואחר כך ארוחת ערב", "عندي محاضرات اليوم وبعدها عشاء مع صحباتي"]) {
    await box(page).fill(text);
    await expect(box(page)).toHaveAttribute("dir", "auto");
    expect(await box(page).evaluate((el) => getComputedStyle(el).direction)).toBe("rtl");
    await page.getByRole("button", { name: "Send" }).click();
    const bubble = page.locator("[aria-live=polite] p", { hasText: text });
    await expect(bubble).toBeVisible();
    expect(await bubble.evaluate((el) => getComputedStyle(el).direction)).toBe("rtl");
  }
  // English still reads left-to-right.
  await box(page).fill("Something cosy for the library.");
  expect(await box(page).evaluate((el) => getComputedStyle(el).direction)).toBe("ltr");
});

