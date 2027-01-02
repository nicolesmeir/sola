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

  test("account switcher moves between log in and sign up", async ({ page }) => {
    await page.goto("/login");
    const nav = page.getByRole("navigation", { name: "Account" });
    await expect(nav.getByRole("link", { name: "Log In" })).toHaveAttribute("aria-current", "page");
    await nav.getByRole("link", { name: "Sign Up" }).click();
    await expect(page).toHaveURL(/\/signup$/);
    await expect(nav.getByRole("link", { name: "Sign Up" })).toHaveAttribute("aria-current", "page");
  });
});

test.describe("show or hide the password", () => {
  for (const path of ["/login", "/signup"]) {
    test(`${path}: the eye button shows and hides what she typed`, async ({ page }) => {
      await page.goto(path);
      const password = page.getByLabel("Password");
      await password.fill("my-secret-1");
      await expect(password).toHaveAttribute("type", "password");

      await page.getByRole("button", { name: "Show password" }).click();
      await expect(password).toHaveAttribute("type", "text");
      await expect(password).toHaveValue("my-secret-1");

      await page.getByRole("button", { name: "Hide password" }).click();
      await expect(password).toHaveAttribute("type", "password");
      await expect(password).toHaveValue("my-secret-1");
    });

    test(`${path}: the eye button is at least 44 × 44 px and sits inside the field`, async ({ page }) => {
      await page.goto(path);
      const eye = (await page.getByRole("button", { name: "Show password" }).boundingBox())!;
      expect(eye.width).toBeGreaterThanOrEqual(44);
      expect(eye.height).toBeGreaterThanOrEqual(44);
      // The 48 px field still holds it, so the field looks the same.
      const field = (await page.getByLabel("Password").locator("xpath=..").boundingBox())!;
      expect(eye.y).toBeGreaterThanOrEqual(field.y - 1);
      expect(eye.y + eye.height).toBeLessThanOrEqual(field.y + field.height + 1);
      expect(eye.x + eye.width).toBeLessThanOrEqual(field.x + field.width + 1);
    });

    test(`${path}: the eye button doesn't submit the form`, async ({ page }) => {
      await page.goto(path);
      await page.getByRole("button", { name: "Show password" }).click();
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      // Only alerts inside the form: Next.js also has a route announcer with role=alert.
      await expect(page.locator("form [role=alert]")).toHaveCount(0);
    });
  }
});

// Screenshots for the PR description (saved as a CI artifact): log in with the password shown.
for (const [name, width, height] of [["desktop", 1440, 900], ["mobile", 390, 844]] as const) {
  test(`screenshot: log in with the password shown (${name} ${width} px)`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "one set of screenshots is enough");
    await page.setViewportSize({ width, height });
    await page.goto("/login");
    await page.getByLabel("Email").fill("maya@example.test");
    await page.getByLabel("Password").fill("my-secret-1");
    await page.getByRole("button", { name: "Show password" }).click();
    await page.screenshot({ path: `e2e-screenshots/pr92-login-${name}-${width}.png`, fullPage: true });
  });
}
