import { randomBytes } from "node:crypto";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

/**
 * HTTPS session-cookie regression suite. Runs over HTTPS (see playwright.config.ts), so the
 * session cookie is `__Secure-sola.session_token` exactly as on Railway. Browsers ignore a
 * deletion of a `__Secure-` cookie that lacks `Secure`, so these tests fail if cookie
 * clearing ever stops working in production.
 */
const SECURE_COOKIE = "__Secure-sola.session_token";
const PASSWORD = "e2e-correct-horse-1";
const newEmail = () => `e2e.cookie.${Date.now()}.${randomBytes(3).toString("hex")}@example.test`;
const newIp = () => `10.${[0, 0, 0].map(() => randomBytes(1)[0]).join(".")}`.replace(/\.(\d+)$/, (_, d) => `.${Math.max(1, Number(d))}`);

test.beforeEach(async ({ page, baseURL }) => {
  test.skip(!baseURL!.startsWith("https://"), "cookie rules under test only apply over HTTPS");
  const ip = newIp();
  await page.route(`${baseURL}/**`, (route) => route.continue({ headers: { ...route.request().headers(), "x-real-ip": ip } }));
});

const sessionCookie = async (context: BrowserContext) =>
  (await context.cookies()).find((c) => c.name === SECURE_COOKIE);

async function signUp(page: Page) {
  const email = newEmail();
  await page.goto("/signup");
  await page.getByLabel("First name").fill("Maya");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Begin Personal Style Setup" }).click();
  await expect(page).toHaveURL(/\/onboarding\/style$/);
  return email;
}

async function logIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Enter Your Atelier" }).click();
  await expect(page).toHaveURL(/\/stylist$/);
}

test("sign-up sets a Secure, HttpOnly, SameSite=Lax __Secure- session cookie", async ({ page, context }) => {
  await signUp(page);
  const cookie = await sessionCookie(context);
  expect(cookie, "session cookie").toBeDefined();
  expect(cookie!.secure).toBe(true);
  expect(cookie!.httpOnly).toBe(true);
  expect(cookie!.sameSite).toBe("Lax");
});

test("a forged session cookie is removed and the visitor lands on /login", async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: SECURE_COOKIE, value: "forged.value", url: baseURL!, secure: true, httpOnly: true, sameSite: "Lax" }]);
  await page.goto("/onboarding/style");
  await expect(page).toHaveURL(/\/login$/);
  expect(new URL(page.url()).host).toBe(new URL(baseURL!).host); // never an internal host
  await expect.poll(async () => await sessionCookie(context)).toBeUndefined();
});

test("an expired session (signed out server-side) is removed, then the user can log in again", async ({ page, context, baseURL }) => {
  const email = await signUp(page);
  const valid = (await sessionCookie(context))!;
  // Simulate an expired/revoked session: keep the cookie name, break the signed value.
  await context.clearCookies();
  await context.addCookies([{ ...valid, value: `${valid.value.split(".")[0]}.expired-signature`, url: baseURL! }].map(({ domain: _d, path: _p, ...c }) => c));
  await page.goto("/onboarding/style");
  await expect(page).toHaveURL(/\/login$/);
  await expect.poll(async () => await sessionCookie(context)).toBeUndefined();

  await logIn(page, email);
  expect((await sessionCookie(context))?.secure).toBe(true);
});

test("a valid session is never cleared by /session/expired", async ({ page, context }) => {
  await signUp(page);
  const before = (await sessionCookie(context))!.value;
  await page.goto("/session/expired");
  await expect(page).toHaveURL(/\/stylist$/);
  expect((await sessionCookie(context))?.value).toBe(before);
  await page.goto("/onboarding/style");
  await expect(page.getByRole("heading", { name: "What is your core daily aesthetic?" })).toBeVisible();
});
