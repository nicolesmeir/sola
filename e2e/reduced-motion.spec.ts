import { expect, test } from "@playwright/test";

/**
 * With "reduce motion" on, globals.css turns every animation off. Content that normally
 * fades in must then be shown straight away, not left at opacity 0. Checked against the
 * real compiled stylesheet on a public page.
 */
test("the waiting message is visible straight away with reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  const opacity = await page.evaluate(() => {
    const p = document.createElement("p");
    p.className = "sola-delayed-fade";
    p.textContent = "Getting your atelier ready…";
    document.body.append(p);
    return getComputedStyle(p).opacity;
  });
  expect(opacity).toBe("1");
});
