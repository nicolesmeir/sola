import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

/**
 * Full sign-up → onboarding → log-in flow against the real backend and database.
 * Every test uses fresh throwaway accounts (never real user data), and its own client
 * IP, so login-attempt limits never trip between tests.
 */
const PASSWORD = "e2e-correct-horse-1";
const newEmail = () => `e2e.${Date.now()}.${randomBytes(3).toString("hex")}@example.test`;
const newIp = () => `10.${[0, 0, 0].map(() => randomBytes(1)[0]).join(".")}`.replace(/\.(\d+)$/, (_, d) => `.${Math.max(1, Number(d))}`);

/** Adds a per-test client IP to requests to the app only (not to font CDNs). */
async function useOwnIp(page: Page, baseURL: string) {
  const ip = newIp();
  await page.route(`${baseURL}/**`, (route) => route.continue({ headers: { ...route.request().headers(), "x-real-ip": ip } }));
}

test.beforeEach(async ({ page, baseURL }) => {
  await useOwnIp(page, baseURL!);
});

async function signUp(page: Page, name = "Maya", email = newEmail()) {
  await page.goto("/signup");
  await page.getByLabel("First name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Begin Personal Style Setup" }).click();
  return email;
}

/** Picks the first option on each question and saves. */
async function completeQuestionnaire(page: Page) {
  for (let i = 0; i < 4; i++) {
    await page.locator('[role="checkbox"], [role="radio"]').first().click();
    await page.getByRole("button", { name: i === 3 ? "Save & continue" : "Continue" }).click();
  }
}

test("sign up → questionnaire → saved answers come back", async ({ page }) => {
  await signUp(page);
  await expect(page).toHaveURL(/\/onboarding\/style$/);
  await expect(page.getByRole("heading", { name: "What is your core daily aesthetic?" })).toBeVisible();
  // Each aesthetic is one of SOLA's own line illustrations (no stock photos), decorative
  // for screen readers: the option's name and description say what it is.
  for (const id of ["quiet-luxury", "french-classic", "academic-tailored", "elevated-casual"]) {
    const art = page.locator(`svg[data-illustration="${id}"]`).filter({ visible: true });
    await expect(art).toHaveCount(1);
    await expect(art).toHaveAttribute("aria-hidden", "true");
  }
  await expect(page.locator("[role=checkbox] img").filter({ visible: true })).toHaveCount(0);
  await expect(page.getByRole("checkbox", { name: /Downtown French Classic.*Effortless trench coats, denim & loafers/ })).toBeVisible();

  await completeQuestionnaire(page);
  await expect(page).toHaveURL(/\/onboarding\/inspiration$/); // step 2 is built in a later feature

  // Earlier steps can be revisited, with the saved answers selected.
  await page.goto("/onboarding/style");
  await expect(page.getByRole("checkbox", { name: /Quiet Luxury Minimalist/ })).toHaveAttribute("aria-checked", "true");
});

test("the session cookie is HttpOnly and SameSite=Lax", async ({ page, context }) => {
  await signUp(page);
  await expect(page).toHaveURL(/\/onboarding\/style$/);
  const cookie = (await context.cookies()).find((c) => c.name.endsWith("sola.session_token"));
  expect(cookie).toBeDefined();
  expect(cookie!.httpOnly).toBe(true);
  expect(cookie!.sameSite).toBe("Lax");
});

test("log in with the right password; wrong password is explained", async ({ page, context }) => {
  const email = await signUp(page);
  await expect(page).toHaveURL(/\/onboarding\/style$/);
  await context.clearCookies();

  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("not-the-password");
  await page.getByRole("button", { name: "Enter Your Atelier" }).click();
  await expect(page.locator("form").getByRole("alert")).toHaveText("That email and password don't match.");

  // The email stays filled in after a failed attempt; the password is cleared.
  await expect(page.getByLabel("Email")).toHaveValue(email);
  await expect(page.getByLabel("Password")).toHaveValue("");
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Enter Your Atelier" }).click();
  await expect(page).toHaveURL(/\/stylist$/); // the stylist page itself is a later feature
  expect((await context.cookies()).some((c) => c.name.endsWith("sola.session_token"))).toBe(true);
});

test("signing up twice with one email is explained", async ({ page, context }) => {
  const email = await signUp(page);
  await expect(page).toHaveURL(/\/onboarding\/style$/);
  await context.clearCookies();
  await signUp(page, "Maya", email);
  await expect(page.locator("form").getByRole("alert")).toHaveText(
    "An account with this email already exists — try logging in.",
  );
  // First name and email are kept so the student can fix and retry.
  await expect(page.getByLabel("First name")).toHaveValue("Maya");
  await expect(page.getByLabel("Email")).toHaveValue(email);
  await expect(page.getByLabel("Password")).toHaveValue("");
});

test("signed-out visitors are sent to log in", async ({ page }) => {
  await page.goto("/onboarding/style");
  await expect(page).toHaveURL(/\/login$/);
});

test("signed-in visitors skip the log-in page", async ({ page }) => {
  await signUp(page);
  await expect(page).toHaveURL(/\/onboarding\/style$/);
  await page.goto("/login");
  await expect(page).toHaveURL(/\/stylist$/);
});

test("a forged session cookie is rejected and cleared", async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: "sola.session_token", value: "forged.value", url: baseURL! }]);
  await page.goto("/onboarding/style");
  await expect(page).toHaveURL(/\/login$/);
  expect((await context.cookies()).some((c) => c.name === "sola.session_token")).toBe(false);
});

test("one student never sees another student's answers", async ({ page, browser, baseURL }) => {
  await signUp(page, "Avital");
  await completeQuestionnaire(page);
  await expect(page).toHaveURL(/\/onboarding\/inspiration$/);

  const other = await browser.newContext();
  const page2 = await other.newPage();
  await useOwnIp(page2, baseURL!);
  await signUp(page2, "Bar");
  await expect(page2).toHaveURL(/\/onboarding\/style$/);
  await expect(page2.locator('[aria-checked="true"]')).toHaveCount(0);
  await other.close();
});
