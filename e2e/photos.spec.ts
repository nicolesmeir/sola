import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";

/**
 * Photos come from SOLA's own address (/photos/…), never the storage bucket, so networks
 * that block the storage domain still show them. Wardrobe photos, inspiration looks and
 * outfit collages; only the owner can load them. Local fake AI and in-memory photos.
 */
test.skip(Boolean(process.env.E2E_BASE_URL), "uses the local fake AI and photo store");

const PASSWORD = "e2e-correct-horse-1";
const newIp = () => `10.${[0, 0, 0].map(() => randomBytes(1)[0]).join(".")}`.replace(/\.(\d+)$/, (_, d) => `.${Math.max(1, Number(d))}`);
const SHADES = ["#f3ede2", "#36393b", "#1f1e1d", "#e9dcc3", "#c8a27a"]; // fake tagger: top, bottom, shoes, dress, coat
const jpegs = (colors: string[], prefix: string) =>
  Promise.all(colors.map(async (background, i) => ({ name: `${prefix}-${i}.jpg`, mimeType: "image/jpeg", buffer: await sharp({ create: { width: 600, height: 800, channels: 3, background } }).jpeg().toBuffer() })));

test.beforeEach(async ({ page, baseURL }) => {
  test.slow();
  const ip = newIp();
  await page.route(`${baseURL}/**`, (route) => route.continue({ headers: { ...route.request().headers(), "x-real-ip": ip } }));
});

async function signUp(page: Page) {
  await page.goto("/signup");
  await page.getByLabel("First name").fill("Maya");
  await page.getByLabel("Email").fill(`e2e.photos.${Date.now()}.${randomBytes(3).toString("hex")}@example.test`);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Begin Personal Style Setup" }).click();
  await expect(page).toHaveURL(/\/onboarding\/style$/);
}

/** Every visible photo has loaded, from SOLA's own /photos address. */
async function photosOk(page: Page, selector: string, prefix: string) {
  const imgs = page.locator(selector).filter({ visible: true });
  await expect(imgs.first()).toBeVisible();
  await expect
    .poll(() => imgs.evaluateAll((els) => (els as HTMLImageElement[]).every((i) => i.complete && i.naturalWidth > 0)), { timeout: 20_000 })
    .toBe(true);
  const srcs = await imgs.evaluateAll((els) => (els as HTMLImageElement[]).map((i) => new URL(i.src)));
  for (const u of srcs) expect(`${u.origin}${u.pathname}`).toMatch(new RegExp(`^${new URL(page.url()).origin}/photos/${prefix}/`));
  return srcs.length;
}

test("wardrobe photos, inspiration looks and outfit collages load from SOLA's own address; only the owner can open them", async ({ page, browser, baseURL }) => {
  const foreign: string[] = [];
  page.on("request", (r) => {
    if (r.resourceType() === "image" && !r.url().startsWith("data:") && new URL(r.url()).origin !== new URL(baseURL!).origin) foreign.push(new URL(r.url()).hostname);
  });

  await signUp(page);
  for (let i = 0; i < 4; i++) {
    await page.locator("main").locator("[role=radio], [role=checkbox]").first().click();
    await page.getByRole("button", { name: /^(Continue|Save & continue)$/ }).click();
  }
  await page.locator("#inspiration-files").setInputFiles(await jpegs(["#c8a27a", "#36393b", "#e8b4b8"], "look"));
  await expect(page.getByRole("img", { name: /^Inspiration look \d$/ })).toHaveCount(3); // uploads are sequential
  expect(await photosOk(page, "img[alt^='Inspiration look']", "inspiration")).toBe(3);
  await page.getByRole("button", { name: "Analyze my style" }).click();
  await page.getByRole("button", { name: "Continue to wardrobe setup" }).click();

  await page.locator("#wardrobe-files").setInputFiles(await jpegs(SHADES, "piece"));
  await expect(page.getByRole("button", { name: /^Edit / })).toHaveCount(5, { timeout: 60_000 });
  await page.getByRole("button", { name: "Continue to review" }).click();
  await page.getByRole("button", { name: "Start styling" }).click();
  await expect(page).toHaveURL(/\/stylist$/);

  // Outfit collage
  await page.getByLabel("Describe your day, mood, or occasion").fill("Something for class");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByRole("article")).toHaveCount(2);
  expect(await photosOk(page, "article img", "wardrobe")).toBeGreaterThanOrEqual(4);

  // My Wardrobe and My Style
  await page.goto("/wardrobe");
  expect(await photosOk(page, "main img", "wardrobe")).toBe(5);
  await page.goto("/style");
  expect(await photosOk(page, "img[alt^='Inspiration look']", "inspiration")).toBe(3);
  const mine = await page.locator("img[alt='Inspiration look 1']").filter({ visible: true }).getAttribute("src");
  expect(foreign).toEqual([]); // no image ever came from the storage domain

  // Same device, photo already in the browser's cache: after logging out, and with another
  // account, opening it must not show the cached copy (the browser re-checks every time).
  await expect(page.locator("img[alt='Inspiration look 1']").filter({ visible: true })).toBeVisible();
  const avatar = page.getByRole("button", { name: "Account menu" });
  await avatar.click();
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(/\/$/);
  expect((await page.goto(mine!))?.status()).toBe(404);
  await signUp(page); // a different student, same browser
  expect((await page.goto(mine!))?.status()).toBe(404);

  // Only the owner: a signed-out visitor and another student get nothing.
  const anon = await browser.newContext({ ignoreHTTPSErrors: true });
  expect((await anon.request.get(`${baseURL}${mine}`)).status()).toBe(404);
  await anon.close();
  const other = await browser.newContext({ ignoreHTTPSErrors: true });
  const otherPage = await other.newPage();
  const ip = newIp();
  await otherPage.route(`${baseURL}/**`, (route) => route.continue({ headers: { ...route.request().headers(), "x-real-ip": ip } }));
  await signUp(otherPage);
  const res = await otherPage.request.get(`${baseURL}${mine}`);
  expect(res.status()).toBe(404);
  expect(res.headers()["content-type"]).not.toBe("image/jpeg");
  await other.close();
});
