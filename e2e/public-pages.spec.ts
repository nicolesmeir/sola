import { expect, test } from "@playwright/test";

test.describe("welcome page", () => {
  test("shows the SOLA promise and the main actions", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle("SOLA — Smart Outfit & Look Assistant");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Your wardrobe.");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Your SOLA.");
    await expect(page.getByText("clothes you already own")).toBeVisible();
  });

  test("Get started leads to sign up", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "GET STARTED" }).click();
    await expect(page).toHaveURL(/\/signup$/);
    await expect(page.getByRole("heading", { name: "Join SOLA" })).toBeVisible();
  });

  test("Log in link leads to log in", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "Log in", exact: true }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  });
});

test.describe("search engines and link previews", () => {
  // Not indexed during the pilot, in any environment, unless production opts in with
  // SEARCH_INDEXING=on (#87). This build sets no SEARCH_INDEXING.
  test("SOLA is hidden from search engines by default", async ({ page, request }) => {
    for (const path of ["/", "/login", "/privacy", "/accessibility"]) {
      await page.goto(path);
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, nofollow");
    }
    const robots = await request.get("/robots.txt");
    expect(robots.ok()).toBe(true);
    const text = await robots.text();
    expect(text).toMatch(/Disallow: \/\s*$/m);
    expect(text).not.toMatch(/^Allow:/im);
  });

  test("shared links get a title and description", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", "SOLA — Smart Outfit & Look Assistant");
    await expect(page.locator('meta[property="og:description"]')).toHaveAttribute("content", /clothes you already own/);
  });
});

test.describe("site chrome", () => {
  test("footer links to the accessibility statement", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "Accessibility statement" }).click();
    await expect(page).toHaveURL(/\/accessibility$/);
    await expect(page).toHaveTitle("Accessibility statement — SOLA");
  });

  test("footer links to the privacy page", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "Privacy", exact: true }).click();
    await expect(page).toHaveURL(/\/privacy$/);
    await expect(page).toHaveTitle("Privacy — SOLA");
    await expect(page.getByRole("heading", { name: "Your photos" })).toBeVisible();
    await expect(page.getByRole("link", { name: "solaoutfits@gmail.com" })).toHaveAttribute("href", "mailto:solaoutfits@gmail.com");
  });

  test("the privacy page matches how SOLA works today, on desktop and phones", async ({ page }, testInfo) => {
    await page.goto("/privacy");
    const main = page.locator("main");
    for (const heading of ["In short", "What we keep", "Your photos", "Services that process your data", "Cookies", "Getting a copy or deleting your data"]) {
      await expect(main.getByRole("heading", { name: heading })).toBeVisible();
    }
    // Photos go through SOLA's own address (#55), not expiring storage links.
    await expect(main).toContainText("only through SOLA’s own address, and only while you are signed in");
    await expect(main).not.toContainText("10 minutes");
    // An earlier analysis isn't undone by deleting a photo; reanalysis replaces it.
    await expect(main).toContainText("doesn’t undo a style analysis that was already made with it");
    await expect(main).toContainText("Reanalyze my style");
    // No promises about other services' retention, and no self-service deletion yet.
    await expect(main).toContainText("handled under their own policies");
    await expect(main).not.toContainText("not used to train");
    // No answer deadline until the team agrees one (Nicole, 29 Dec).
    await expect(main).not.toContainText(/within \d+ days/);
    await expect(main).toContainText("The whole SOLA team reads this inbox and handles your request.");
    await expect(main).not.toContainText(/delete my account|Account page/i);
    await expect(main.getByRole("link", { name: /its own privacy policy/ })).toHaveAttribute("href", "https://www.anthropic.com/legal/privacy");
    // The feedback survey runs on Google Forms.
    await expect(main).toContainText("Google Forms runs our optional feedback survey");
    // Nothing wider than the screen (phones included).
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    // Full-page screenshots for review (uploaded by CI as "page-screenshots").
    await page.screenshot({ path: `e2e-screenshots/privacy-${testInfo.project.name}.png`, fullPage: true });
  });

  test("skip link moves focus to the main content", async ({ page, isMobile }) => {
    test.skip(isMobile, "keyboard navigation is a desktop concern");
    await page.goto("/login");
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Skip to main content" });
    await expect(skip).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("main#main")).toBeFocused();
  });

  for (const path of ["/", "/login", "/signup", "/accessibility"]) {
    test(`${path} fits the screen without sideways scrolling`, async ({ page }) => {
      await page.goto(path);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }
});

test.describe("design", () => {
  // Guards against an unstyled page (e.g. CSS blocked by a header or a failed asset).
  for (const path of ["/", "/login", "/signup"]) {
    test(`${path} loads the Quiet Atelier styles`, async ({ page }) => {
      await page.goto(path);
      const style = await page.evaluate(() => ({
        background: getComputedStyle(document.body).backgroundColor,
        headingFont: getComputedStyle(document.querySelector("h1")!).fontFamily,
        bodyFont: getComputedStyle(document.body).fontFamily,
      }));
      expect(style.background).toBe("rgb(251, 249, 246)"); // --color-background #fbf9f6
      expect(style.headingFont).toMatch(/playfair/i);
      expect(style.bodyFont).toMatch(/jakarta/i);
    });
  }
});

test.describe("page not found", () => {
  test("an unknown URL shows SOLA's own 404 page with a way back", async ({ page }) => {
    const response = await page.goto("/this-page-does-not-exist");
    expect(response?.status()).toBe(404);
    await expect(page).toHaveTitle("Page not found — SOLA");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("This piece isn't in the wardrobe");
    await page.getByRole("link", { name: "Back to SOLA" }).click();
    await expect(page).toHaveURL(/\/$/);
  });
});

test.describe("add to home screen", () => {
  test("serves the web app manifest and its icons", async ({ page, request }) => {
    await page.goto("/");
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/manifest.webmanifest");
    const res = await request.get("/manifest.webmanifest");
    expect(res.ok()).toBe(true);
    const manifest = await res.json();
    expect(manifest).toMatchObject({ short_name: "SOLA", start_url: "/stylist", display: "standalone" });
    expect(manifest.categories).toEqual(["lifestyle"]); // no "shopping" (#84)
    for (const icon of manifest.icons as { src: string }[]) {
      const img = await request.get(icon.src);
      expect(img.ok(), icon.src).toBe(true);
      expect(img.headers()["content-type"]).toContain("image/png");
    }
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveCount(1);
  });
});
