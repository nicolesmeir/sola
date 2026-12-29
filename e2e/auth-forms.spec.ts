import { expect, test, type Page } from "@playwright/test";

/** Email: no auto-capital, autocorrect or spell-check, so "maya@…" isn't changed to "Maya@…". */
async function expectPlainEmailField(page: Page) {
  const email = page.getByLabel("Email");
  await expect(email).toHaveAttribute("autocapitalize", "none");
  await expect(email).toHaveAttribute("autocorrect", "off");
  await expect(email).toHaveAttribute("spellcheck", "false");
  await expect(email).toHaveJSProperty("spellcheck", false);
}

/**
 * Account forms. These cover validation, which runs before any call to the auth
 * provider, so they need no database. The full signup → onboarding flow is added
 * once the backend can run against a disposable test database.
 */
test.describe("sign up form", () => {
  test("has the fields and copy from the design", async ({ page }) => {
    await page.goto("/signup");
    await expect(page).toHaveTitle("Sign up — SOLA");
    await expect(page.getByLabel("First name")).toBeVisible();
    await expect(page.getByLabel("Email")).toHaveAttribute("type", "email");
    await expect(page.getByLabel("Password")).toHaveAttribute("autocomplete", "new-password");
    await expect(page.getByRole("button", { name: "Begin Personal Style Setup" })).toBeVisible();
    await expect(page.getByText("Your wardrobe photos stay private to your account.")).toBeVisible();
  });

  test("phone keyboards leave the email alone and capitalize the first name", async ({ page }) => {
    await page.goto("/signup");
    await expectPlainEmailField(page);
    const firstName = page.getByLabel("First name");
    await expect(firstName).toHaveAttribute("autocapitalize", "words");
    await expect(firstName).toHaveJSProperty("autocapitalize", "words");
  });

  test("won't submit with empty fields", async ({ page }) => {
    await page.goto("/signup");
    await page.getByRole("button", { name: "Begin Personal Style Setup" }).click();
    await expect(page).toHaveURL(/\/signup$/);
    expect(await page.getByLabel("First name").evaluate((el: HTMLInputElement) => el.validity.valueMissing)).toBe(true);
  });

  test("explains a too-short password", async ({ page }) => {
    await page.goto("/signup");
    await page.getByLabel("First name").fill("Maya");
    await page.getByLabel("Email").fill("maya@example.com");
    await page.getByLabel("Password").fill("short");
    await page.getByRole("button", { name: "Begin Personal Style Setup" }).click();
    await expect(page.locator("form").getByRole("alert")).toHaveText("Your password needs at least 8 characters.");
  });

  test("explains a blank first name", async ({ page }) => {
    await page.goto("/signup");
    await page.getByLabel("First name").fill("   ");
    await page.getByLabel("Email").fill("maya@example.com");
    await page.getByLabel("Password").fill("long-enough-password");
    await page.getByRole("button", { name: "Begin Personal Style Setup" }).click();
    await expect(page.locator("form").getByRole("alert")).toHaveText("Please tell us your first name.");
  });
});

test.describe("log in form", () => {
  test("has the fields and copy from the design", async ({ page }) => {
    await page.goto("/login");
    await expect(page).toHaveTitle("Log in — SOLA");
    await expect(page.getByLabel("First name")).toHaveCount(0);
    await expect(page.getByLabel("Password")).toHaveAttribute("autocomplete", "current-password");
    await expect(page.getByRole("button", { name: "Enter Your Atelier" })).toBeVisible();
  });

  test("phone keyboards leave the email alone", async ({ page }) => {
    await page.goto("/login");
    await expectPlainEmailField(page);
  });

  test("explains a too-short password", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill("maya@example.com");
    await page.getByLabel("Password").fill("short");
    await page.getByRole("button", { name: "Enter Your Atelier" }).click();
    await expect(page.locator("form").getByRole("alert")).toHaveText("Your password needs at least 8 characters.");
    await expect(page.getByLabel("Email")).toHaveValue("maya@example.com");
    await expect(page.getByLabel("Password")).toHaveValue("");
  });

  test("forgot password: explains how to get a temporary password from the team", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("link", { name: "Forgot your password?" }).click();
    await expect(page).toHaveURL(/\/forgot-password$/);
    await expect(page).toHaveTitle("Forgot your password? — SOLA");
    await expect(page.getByRole("heading", { level: 1, name: "Forgot your password?" })).toBeVisible();
    await expect(page.getByText("from the email address you signed up with")).toBeVisible();
    await expect(page.getByText("reply with a temporary password as soon as we can")).toBeVisible();
    await expect(page.locator("main")).not.toContainText(/within \d+ days/); // no deadline until the team agrees one

    const email = page.getByRole("link", { name: "Email the SOLA team" });
    const href = (await email.getAttribute("href"))!;
    expect(href.startsWith("mailto:solaoutfits@gmail.com?")).toBe(true);
    expect(new URLSearchParams(href.split("?")[1]).get("subject")).toBe("Reset my SOLA password");

    await page.getByRole("link", { name: "Back to log in" }).click();
    await expect(page).toHaveURL(/\/login$/);
  });

  test("sign up has no forgot-password link", async ({ page }) => {
    await page.goto("/signup");
    await expect(page.getByRole("link", { name: "Forgot your password?" })).toHaveCount(0);
  });

  test("account switcher moves between log in and sign up", async ({ page }) => {
    await page.goto("/login");
    const nav = page.getByRole("navigation", { name: "Account" });
    await expect(nav.getByRole("link", { name: "Log In" })).toHaveAttribute("aria-current", "page");
    await nav.getByRole("link", { name: "Sign Up" }).click();
    await expect(page).toHaveURL(/\/signup$/);
    await expect(nav.getByRole("link", { name: "Sign Up" })).toHaveAttribute("aria-current", "page");
  });
});
