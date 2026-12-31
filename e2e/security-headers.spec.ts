import { expect, test } from "@playwright/test";

/** Every page must send SOLA's security headers (frontend/security-headers.ts). */
const EXPECTED: Record<string, RegExp> = {
  "x-frame-options": /^DENY$/,
  "content-security-policy": /frame-ancestors 'none'/,
  "x-content-type-options": /^nosniff$/,
  "referrer-policy": /^strict-origin-when-cross-origin$/,
  "strict-transport-security": /max-age=\d{7,}/,
  "permissions-policy": /camera=\(\)/,
  "cross-origin-opener-policy": /^same-origin$/,
};

for (const path of ["/", "/login", "/signup", "/accessibility"]) {
  test(`${path} sends the security headers`, async ({ request, isMobile }) => {
    test.skip(isMobile, "headers don't depend on the viewport");
    const res = await request.get(path);
    expect(res.status()).toBe(200);
    for (const [name, pattern] of Object.entries(EXPECTED)) {
      expect(res.headers()[name], name).toMatch(pattern);
    }
  });
}

test("SOLA can't be framed by another site", async ({ page, isMobile }) => {
  test.skip(isMobile, "framing doesn't depend on the viewport");
  await page.goto("/");
  const blocked = await page.evaluate(
    (src) =>
      new Promise<boolean>((resolve) => {
        const f = document.createElement("iframe");
        f.src = src;
        f.onload = () => {
          try {
            // A blocked frame never shows SOLA's document.
            resolve(!f.contentDocument || !f.contentDocument.title.includes("SOLA"));
          } catch {
            resolve(true);
          }
        };
        document.body.appendChild(f);
        setTimeout(() => resolve(true), 5000);
      }),
    "/login",
  );
  expect(blocked).toBe(true);
});
