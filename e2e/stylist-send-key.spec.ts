import { randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";

/** AI Stylist message box: phone keyboards label the Enter key "Send", since Enter sends. */
const PASSWORD = "e2e-correct-horse-1";
const newEmail = () => `e2e.sendkey.${Date.now()}.${randomBytes(3).toString("hex")}@example.test`;
const newIp = () => `10.${[0, 0, 0].map(() => randomBytes(1)[0]).join(".")}`.replace(/\.(\d+)$/, (_, d) => `.${Math.max(1, Number(d))}`);

test.beforeEach(async ({ page, baseURL }) => {
  // A fresh client IP per test, so parallel sign-ups stay under the 5/min sign-up limit.
  const ip = newIp();
  await page.route(`${baseURL}/**`, (route) => route.continue({ headers: { ...route.request().headers(), "x-real-ip": ip } }));
});

test("the stylist message box asks phone keyboards for a Send key", async ({ page }) => {
  await page.goto("/signup");
  await page.getByLabel("First name").fill("Maya");
  await page.getByLabel("Email").fill(newEmail());
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Begin Personal Style Setup" }).click();
  await expect(page).toHaveURL(/\/onboarding\/style$/);

  await page.goto("/stylist");
  const box = page.getByLabel("Describe your day, mood, or occasion");
  await expect(box).toBeVisible();
  await expect(box).toHaveJSProperty("tagName", "TEXTAREA");
  await expect(box).toHaveAttribute("enterkeyhint", "send");
  await expect(box).toHaveJSProperty("enterKeyHint", "send");
});
