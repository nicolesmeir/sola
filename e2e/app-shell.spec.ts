import { randomBytes } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

/** App shell + logout, over HTTPS (real `__Secure-` cookies). Fresh throwaway accounts only. */
const PASSWORD = "e2e-correct-horse-1";
const newEmail = () => `e2e.shell.${Date.now()}.${randomBytes(3).toString("hex")}@example.test`;
const newIp = () => `10.${[0, 0, 0].map(() => randomBytes(1)[0]).join(".")}`.replace(/\.(\d+)$/, (_, d) => `.${Math.max(1, Number(d))}`);

test.beforeEach(async ({ page, baseURL }) => {
  const ip = newIp();
  await page.route(`${baseURL}/**`, (route) => route.continue({ headers: { ...route.request().headers(), "x-real-ip": ip } }));
});

const hasSession = async (context: BrowserContext) =>
  (await context.cookies()).some((c) => c.name.endsWith("sola.session_token"));

async function signUp(page: Page, name = "Maya", email = newEmail()) {
  await page.goto("/signup");
  await page.getByLabel("First name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Begin Personal Style Setup" }).click();
  await expect(page).toHaveURL(/\/onboarding\/style$/);
  return email;
}

test("signed-in students get the shell, with Continue setup until onboarding is done", async ({ page, isMobile }) => {
  await signUp(page);
  await page.goto("/stylist");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  // Desktop: the header nav; mobile: the bottom tab bar (each is hidden on the other size).
  const nav = isMobile ? page.locator("nav.fixed") : page.getByRole("banner").getByRole("navigation", { name: "Main" });
  await expect(nav.getByRole("link", { name: "AI Stylist" })).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("link", { name: "My Wardrobe" })).toHaveAttribute("href", "/wardrobe");
  await expect(nav.getByRole("link", { name: "My Style" })).toHaveAttribute("href", "/style");
  await expect(nav.getByText("Soon")).toHaveCount(0);
  // Mobile gets the bottom tab bar; desktop gets the header nav.
  const bottom = page.locator("nav.fixed");
  if (isMobile) await expect(bottom).toBeVisible();
  else await expect(bottom).toBeHidden();

  const banner = page.getByText("Finish your style setup to unlock outfits.");
  await expect(banner).toBeVisible();
  await page.getByRole("link", { name: "Continue setup" }).click();
  await expect(page).toHaveURL(/\/onboarding\/style$/);
});

test("log out from the account menu removes the session; logging in again works", async ({ page, context }) => {
  const email = await signUp(page, "Noa");
  await page.goto("/stylist");
  await page.getByRole("button", { name: "Account menu" }).click();
  await expect(page.getByText("Noa", { exact: true })).toBeVisible();
  // The menu shows which account is signed in.
  await expect(page.getByText(email, { exact: true })).toBeVisible();
  const feedback = page.getByRole("link", { name: /Give feedback/ });
  await expect(feedback).toHaveAttribute("href", /^https:\/\/docs\.google\.com\/forms\/d\/e\/[\w-]+\/viewform$/);
  await expect(feedback).toHaveAttribute("target", "_blank");
  await page.getByRole("button", { name: "Log out" }).click();

  await expect(page).toHaveURL(/\/$/);
  await expect.poll(() => hasSession(context)).toBe(false);
  await page.goto("/stylist");
  await expect(page).toHaveURL(/\/login$/);

  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Enter Your Atelier" }).click();
  await expect(page).toHaveURL(/\/stylist$/);
  expect(await hasSession(context)).toBe(true);
});

test("log out works during onboarding too", async ({ page, context }) => {
  await signUp(page);
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect.poll(() => hasSession(context)).toBe(false);
});

test("the account menu works from the keyboard", async ({ page, isMobile }) => {
  test.skip(isMobile, "keyboard navigation is a desktop concern");
  await signUp(page);
  await page.goto("/stylist");
  const avatar = page.getByRole("button", { name: "Account menu" });
  await avatar.focus();
  await page.keyboard.press("Enter");
  await expect(avatar).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("button", { name: "Log out" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(avatar).toHaveAttribute("aria-expanded", "false");
  await expect(avatar).toBeFocused();
});

test("the shell has no WCAG 2.0 A/AA violations", async ({ page }) => {
  await signUp(page);
  await page.goto("/stylist");
  await page.waitForLoadState("networkidle");
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`)).toEqual([]);
});

/** A 60+ character address with a long local part and a long domain, still unique per run. */
const longEmail = () =>
  `maya.cohen.fashion.and.design.${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}@students.jerusalem-university.example.test`;

const overlaps = (a: { x: number; y: number; width: number; height: number }, b: typeof a) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

for (const width of [320, 375]) {
  test(`the account menu shows a long email readably at ${width} px`, async ({ page }, testInfo) => {
    const email = await signUp(page, "Maya", longEmail());
    expect(email.length).toBeGreaterThanOrEqual(50);
    await page.setViewportSize({ width, height: 740 });
    await page.goto("/stylist");
    await page.getByRole("button", { name: "Account menu" }).click();

    const shown = page.getByText(email, { exact: true });
    await expect(shown).toBeVisible();
    const text = (await shown.boundingBox())!;
    const logOut = (await page.getByRole("button", { name: "Log out" }).boundingBox())!;
    const feedback = (await page.getByRole("link", { name: "Give feedback" }).boundingBox())!;

    // The whole address stays on screen and wraps, with no sideways scrolling.
    for (const box of [text, logOut, feedback]) {
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
    }
    expect(text.height).toBeGreaterThan(20); // wrapped onto more than one line
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    // Nothing overlaps Log out or Give feedback.
    expect(overlaps(text, logOut)).toBe(false);
    expect(overlaps(text, feedback)).toBe(false);
    expect(text.y + text.height).toBeLessThanOrEqual(logOut.y);

    if (testInfo.project.name === "mobile") {
      await page.screenshot({ path: `e2e-screenshots/pr93-menu-long-email-${width}.png` });
    }
  });
}

// Screenshots for the PR description (saved as a CI artifact): the open menu.
for (const [name, width, height] of [["desktop", 1440, 900], ["mobile", 390, 844]] as const) {
  test(`screenshot: account menu with the email (${name} ${width} px)`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "one set of screenshots is enough");
    await signUp(page, "Maya", longEmail());
    await page.setViewportSize({ width, height });
    await page.goto("/stylist");
    await page.getByRole("button", { name: "Account menu" }).click();
    await page.screenshot({ path: `e2e-screenshots/pr93-menu-${name}-${width}.png` });
  });
}
