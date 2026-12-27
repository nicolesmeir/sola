import { randomBytes } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

/** Account page: rename, change password, delete account. Fresh throwaway accounts only. */
const PASSWORD = "e2e-correct-horse-1";
const NEW_PASSWORD = "e2e-new-horse-22";
const newEmail = () => `e2e.account.${Date.now()}.${randomBytes(3).toString("hex")}@example.test`;
const newIp = () => `10.${[0, 0, 0].map(() => randomBytes(1)[0]).join(".")}`.replace(/\.(\d+)$/, (_, d) => `.${Math.max(1, Number(d))}`);

test.beforeEach(async ({ page, baseURL }) => {
  const ip = newIp();
  await page.route(`${baseURL}/**`, (route) => route.continue({ headers: { ...route.request().headers(), "x-real-ip": ip } }));
});

const hasSession = async (context: BrowserContext) =>
  (await context.cookies()).some((c) => c.name.endsWith("sola.session_token"));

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

async function logIn(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Enter Your Atelier" }).click();
}

test("the account menu opens the Account page", async ({ page }) => {
  const email = await signUp(page, "Noa");
  await page.goto("/stylist");
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("link", { name: "Account", exact: true }).click();
  await expect(page).toHaveURL(/\/account$/);
  await expect(page).toHaveTitle("Account — SOLA");
  await expect(page.getByLabel("First name")).toHaveValue("Noa");
  await expect(page.getByText(email)).toBeVisible();
});

test("signed-out visitors are sent to log in", async ({ page }) => {
  await page.goto("/account");
  await expect(page).toHaveURL(/\/login$/);
});

test("renaming updates the name in the account menu", async ({ page }) => {
  await signUp(page, "Noa");
  await page.goto("/account");
  await page.getByLabel("First name").fill("Lia");
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByRole("status")).toContainText("SOLA will call you by this name");
  await page.getByRole("button", { name: "Account menu" }).click();
  await expect(page.getByText("Lia", { exact: true })).toBeVisible();
});

test("changing the password: wrong current password, then the new one works", async ({ page, context }) => {
  const email = await signUp(page);
  await page.goto("/account");
  const form = page.getByRole("region", { name: "Password" });

  await form.getByLabel("Current password").fill("not-my-password");
  await form.getByLabel("New password", { exact: true }).fill(NEW_PASSWORD);
  await form.getByLabel("Repeat new password").fill(NEW_PASSWORD);
  await form.getByRole("button", { name: "Change password" }).click();
  await expect(form.getByRole("alert")).toHaveText("That password isn't right.");

  await form.getByLabel("Current password").fill(PASSWORD);
  await form.getByLabel("New password", { exact: true }).fill(NEW_PASSWORD);
  await form.getByLabel("Repeat new password").fill("something-else-1");
  await form.getByRole("button", { name: "Change password" }).click();
  await expect(form.getByRole("alert")).toHaveText("The two new passwords don't match.");

  await form.getByLabel("Current password").fill(PASSWORD);
  await form.getByLabel("New password", { exact: true }).fill(NEW_PASSWORD);
  await form.getByLabel("Repeat new password").fill(NEW_PASSWORD);
  await form.getByRole("button", { name: "Change password" }).click();
  await expect(form.getByRole("status")).toContainText("Password changed");
  await expect(form.getByLabel("Current password")).toHaveValue("");
  // This device stays signed in.
  await page.goto("/stylist");
  await expect(page).toHaveURL(/\/stylist$/);
  expect(await hasSession(context)).toBe(true);

  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(/\/$/);
  await logIn(page, email, PASSWORD);
  await expect(page.getByText("That email and password don't match.")).toBeVisible();
  await logIn(page, email, NEW_PASSWORD);
  await expect(page).toHaveURL(/\/(stylist|onboarding\/style)$/);
});

test("deleting the account needs the password, then signs out and the login stops working", async ({ page, context }) => {
  const email = await signUp(page);
  await page.goto("/account");
  await page.getByRole("button", { name: "Delete my account" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete your account?" });
  await expect(dialog).toBeVisible();

  // Keep my account closes it without deleting anything.
  await dialog.getByRole("button", { name: "Keep my account" }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole("button", { name: "Delete my account" }).click();
  await dialog.getByLabel("Type your password to confirm").fill("not-my-password");
  await dialog.getByRole("button", { name: "Delete everything" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("That password isn't right.");

  await dialog.getByLabel("Type your password to confirm").fill(PASSWORD);
  await dialog.getByRole("button", { name: "Delete everything" }).click();
  await expect(page).toHaveURL(/\/goodbye$/);
  await expect(page.getByRole("heading", { name: "Your account has been deleted" })).toBeVisible();
  expect(await hasSession(context)).toBe(false);

  await logIn(page, email, PASSWORD);
  // (Next's route announcer is also role="alert", so look for the message itself.)
  await expect(page.getByText("That email and password don't match.")).toBeVisible();
});

test("the Account page has no WCAG 2.0 A/AA violations", async ({ page }) => {
  await signUp(page);
  await page.goto("/account");
  await page.waitForLoadState("networkidle");
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`)).toEqual([]);
});
