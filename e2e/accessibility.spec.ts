import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

/** Guards the IS 5568 / WCAG 2.0 AA work from PR #3 against regressions. */
for (const path of ["/", "/login", "/signup", "/forgot-password", "/accessibility", "/this-page-does-not-exist"]) {
  test(`${path} has no WCAG 2.0 A/AA violations`, async ({ page }) => {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(
      results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`),
    ).toEqual([]);
  });
}
