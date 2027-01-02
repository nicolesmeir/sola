import { randomBytes } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";

/**
 * The demo path (CLAUDE.md): onboarding → wardrobe → AI stylist → outfit collages of the
 * student's own pieces → pick one. Locally and in CI the backend runs with the fake AI,
 * fake weather (a rainy, cold "tomorrow") and in-memory photos: no paid call, no network.
 */
test.skip(Boolean(process.env.E2E_BASE_URL), "uses the local fake AI, weather and photo store");

const PASSWORD = "e2e-correct-horse-1";
const newIp = () => `10.${[0, 0, 0].map(() => randomBytes(1)[0]).join(".")}`.replace(/\.(\d+)$/, (_, d) => `.${Math.max(1, Number(d))}`);

test.beforeEach(async ({ page, baseURL }) => {
  test.slow(); // the whole onboarding plus uploads against a remote database
  const ip = newIp();
  await page.route(`${baseURL}/**`, (route) => route.continue({ headers: { ...route.request().headers(), "x-real-ip": ip } }));
});

// Fake tagger types by color: cream top, charcoal bottom, black shoes, champagne dress, camel coat.
const SHADES = ["#f3ede2", "#36393b", "#1f1e1d", "#e9dcc3", "#c8a27a"];

/** A student who has finished onboarding with five pieces, on the stylist page. */
async function onboarded(page: Page) {
  await page.goto("/signup");
  await page.getByLabel("First name").fill("Maya");
  await page.getByLabel("Email").fill(`e2e.outfits.${Date.now()}.${randomBytes(3).toString("hex")}@example.test`);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Begin Personal Style Setup" }).click();
  await expect(page).toHaveURL(/\/onboarding\/style$/);
  for (let i = 0; i < 4; i++) {
    await page.locator("main").locator("[role=radio], [role=checkbox]").first().click();
    await page.getByRole("button", { name: /^(Continue|Save & continue)$/ }).click();
  }
  await page.getByRole("button", { name: "Continue without analysis for now" }).click();
  await expect(page).toHaveURL(/\/onboarding\/wardrobe$/);
  const files = await Promise.all(
    SHADES.map(async (background, i) => ({
      name: `piece-${i}.jpg`,
      mimeType: "image/jpeg",
      buffer: await sharp({ create: { width: 900, height: 1200, channels: 3, background } }).jpeg().toBuffer(),
    })),
  );
  await page.locator("#wardrobe-files").setInputFiles(files);
  await expect(page.getByRole("button", { name: /^Edit / })).toHaveCount(5, { timeout: 60_000 }); // sequential uploads
  await page.getByRole("button", { name: "Continue to review" }).click();
  await page.getByRole("button", { name: "Start styling" }).click();
  await expect(page).toHaveURL(/\/stylist$/);
  await expect(page.getByText("8 outfit requests left today")).toBeVisible();
  // Told before anything goes to the AI provider (and that photos aren't sent).
  // One short line that lists everything the stylist sends (style answers and summary included) and says
  // photos aren't sent *for outfits* (the analysis and tagging do send photos; /privacy says so).
  const note = page.getByText(
    /For outfits, SOLA sends your request, clothing details, style answers and summary, and city to Anthropic\s+\(Claude\)\. Your photos aren't sent for outfits\./,
  );
  await expect(note).toBeVisible();
  await expect(page.getByText(/never your photos/)).toHaveCount(0);
  const policy = page.getByRole("link", { name: "Privacy Policy" });
  await expect(policy).toHaveAttribute("href", "/privacy");
}

const box = (page: Page) => page.getByLabel("Describe your day, mood, or occasion");

test("set a city, ask in your own words, get weather-aware collages, select one", async ({ page }) => {
  await onboarded(page);
  await page.getByRole("button", { name: "Add city" }).click();
  await page.getByLabel("Your city").fill("Tel");
  await page.getByRole("button", { name: "Tel Aviv, Israel" }).click();
  // Today's weather right after choosing the city: "14–21°C · Partly cloudy · Tel Aviv, Israel · Change".
  await expect(page.getByText("14–21°C · Partly cloudy")).toBeVisible();
  await expect(page.getByText("Tel Aviv, Israel", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Change" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open-Meteo.com", exact: true })).toHaveAttribute("href", "https://open-meteo.com/");
  await expect(page.getByRole("link", { name: "CC BY 4.0", exact: true })).toHaveAttribute("href", "https://creativecommons.org/licenses/by/4.0/");
  // And after a reload, from GET /api/stylist.
  await page.reload();
  await expect(page.getByText("14–21°C · Partly cloudy")).toBeVisible();

  await box(page).fill("I have two seminars tomorrow and it might rain. Give me two options?");
  await page.keyboard.press("Enter");
  const looks = page.getByRole("article");
  await expect(looks).toHaveCount(2);
  await expect(page.getByText("Tomorrow in Tel Aviv, Israel · 6–11°C · rain · 80% chance of rain")).toBeVisible();
  await expect(page.getByRole("link", { name: "Weather data by Open-Meteo.com" })).toBeVisible();
  // Cold and rainy: the coat is added; every photo is one of her own pieces.
  await expect(looks.first().getByRole("img", { name: "Camel trench coat" })).toBeVisible();
  await expect(looks.first().getByText("Charcoal wide-leg trousers", { exact: true })).toBeVisible();
  await expect(looks.nth(1).getByRole("img", { name: "Champagne slip dress" })).toBeVisible();
  await expect(page.getByText("7 outfit requests left today")).toBeVisible();

  await looks.first().getByRole("button", { name: "Select outfit" }).click();
  await expect(looks.first().getByRole("button", { name: "Selected" })).toHaveAttribute("aria-pressed", "true");
  await expect(looks.nth(1).getByRole("button", { name: "Select outfit" })).toBeVisible();
  // After choosing, a quiet invitation to the pilot survey (new tab, no referrer).
  const survey = page.getByRole("link", { name: /Share your feedback/ });
  await expect(survey).toHaveAttribute("href", /^https:\/\/docs\.google\.com\/forms\/d\/e\/[\w-]+\/viewform$/);
  await expect(survey).toHaveAttribute("target", "_blank");
  await expect(survey).toHaveAttribute("rel", "noopener noreferrer");
});

test("a starter chip works too, without a city (no weather)", async ({ page }) => {
  await onboarded(page);
  await page.getByRole("button", { name: "University" }).click();
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByRole("article")).toHaveCount(2);
  await expect(page.getByText(/Weather data by Open-Meteo/)).toHaveCount(0);
});

test("long explanations are shown whole, ending at a sentence or word (never mid-word)", async ({ page }) => {
  await onboarded(page);
  await box(page).fill("Something for class, explain in detail");
  await page.getByRole("button", { name: "Send" }).click();
  const looks = page.getByRole("article");
  await expect(looks).toHaveCount(2);
  for (const look of await looks.all()) {
    const p = look.locator("p").first();
    const text = (await p.textContent())!.trim();
    expect(text.length).toBeLessThanOrEqual(300);
    expect(text).toMatch(/[.!?…]$/); // a complete sentence, or whole words + "…"
    // Shown in full: not clipped by the card on this screen size.
    expect(await p.evaluate((el) => el.scrollHeight <= el.clientHeight + 1)).toBe(true);
  }
});

test("chat layout: the message box stays on screen, only the conversation scrolls, cards never sit under the box", async ({ page, isMobile }) => {
  await onboarded(page);
  const composer = page.locator("[data-chat-composer]");
  const conversation = page.locator("[data-chat-scroll]");
  for (const [i, ask] of ["Something for class", "Dinner with friends tonight"].entries()) {
    await box(page).fill(ask);
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.getByRole("article")).toHaveCount(2 * (i + 1));
    await expect(composer).toBeInViewport({ ratio: 1 });
  }

  // The page itself never scrolls; the conversation does.
  expect(await page.evaluate(() => document.scrollingElement!.scrollHeight <= window.innerHeight + 1)).toBe(true);
  expect(await conversation.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  const c = (await composer.boundingBox())!;
  expect(c.y + c.height).toBeLessThanOrEqual(page.viewportSize()!.height + 1); // fully on screen
  if (isMobile) {
    // While typing (focus stays in the box after Send), the tab bar steps aside for the
    // keyboard; once she's done, the box sits right above the tab bar.
    const nav = page.locator("nav[data-bottom-nav]");
    await expect(nav).toBeHidden();
    await expect(composer).toBeInViewport({ ratio: 1 });
    await box(page).blur();
    await expect(nav).toBeVisible();
    const after = (await composer.boundingBox())!;
    expect(after.y + after.height).toBeLessThanOrEqual((await nav.boundingBox())!.y + 1);
  }

  // At the very end, the last card's button is fully above the message box.
  await conversation.evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
  const lastSelect = page.getByRole("article").last().getByRole("button", { name: "Select outfit" });
  await expect(lastSelect).toBeInViewport({ ratio: 1 });
  const s = (await lastSelect.boundingBox())!;
  expect(s.y + s.height).toBeLessThanOrEqual((await composer.boundingBox())!.y);

  // Scrolled up: a subtle button brings her back to the latest message.
  await conversation.evaluate((el) => el.scrollTo({ top: 0 }));
  const toLatest = page.getByRole("button", { name: "Scroll to the latest message" });
  await expect(toLatest).toBeVisible();
  await toLatest.click();
  await expect.poll(() => conversation.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight)).toBeLessThan(100);
  await expect(toLatest).toBeHidden();

  // Leaving the chat gives other pages their normal scrolling and footer back.
  await page.getByRole("link", { name: "My Wardrobe" }).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/\/wardrobe$/);
  await expect.poll(() => page.evaluate(() => document.documentElement.classList.contains("chat-layout"))).toBe(false);
  await expect(page.locator("body > footer")).toBeVisible();
});

test("a reply that arrives while she reads older messages doesn't move her; New reply takes her there", async ({ page }) => {
  await onboarded(page);
  const conversation = page.locator("[data-chat-scroll]");
  await box(page).fill("Something for class");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByRole("article")).toHaveCount(2);

  // Slow down the next answer, and scroll up to read while it's on its way.
  await page.route(
    (url) => url.pathname === "/stylist",
    async (route) => {
      if (route.request().method() === "POST") await new Promise((r) => setTimeout(r, 3000));
      await route.fallback();
    },
  );
  await box(page).fill("Dinner with friends tonight");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("Styling you from your wardrobe…")).toBeVisible();
  await page.waitForTimeout(700); // let the scroll to her own message finish
  await conversation.evaluate((el) => el.scrollTo({ top: 0 }));

  await expect(page.getByRole("article")).toHaveCount(4);
  await page.waitForTimeout(500);
  expect(await conversation.evaluate((el) => el.scrollTop)).toBeLessThan(40); // not moved
  const newReply = page.getByRole("button", { name: "New reply: scroll to the latest message" });
  await expect(newReply).toBeVisible();
  await newReply.click();
  await expect.poll(() => conversation.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight)).toBeLessThan(100);
});

test("the stylist with outfits has no WCAG 2.0 A/AA violations", async ({ page }) => {
  await onboarded(page);
  await box(page).fill("Something comfortable for the library");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByRole("article")).toHaveCount(2);
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`)).toEqual([]);
});

// Screenshots for the PR description (saved as a CI artifact): the stylist start screen with today's weather.
for (const [name, width, height] of [["desktop", 1440, 900], ["mobile", 390, 844]] as const) {
  test(`screenshot: stylist weather line (${name} ${width} px)`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "one set of screenshots is enough");
    await onboarded(page);
    await page.getByRole("button", { name: "Add city" }).click();
    await page.getByLabel("Your city").fill("Tel");
    await page.getByRole("button", { name: "Tel Aviv, Israel" }).click();
    await expect(page.getByText("14–21°C · Partly cloudy")).toBeVisible();
    await page.setViewportSize({ width, height });
    await page.screenshot({ path: `e2e-screenshots/pr95-stylist-weather-${name}-${width}.png` });
  });
}

// Screenshots for the PR description (saved as a CI artifact): the stylist start screen with the privacy line.
for (const [name, width, height] of [["desktop", 1440, 900], ["mobile", 390, 844]] as const) {
  test(`screenshot: stylist privacy line (${name} ${width} px)`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "one set of screenshots is enough");
    await onboarded(page);
    await page.setViewportSize({ width, height });
    await page.goto("/stylist");
    await expect(page.getByRole("link", { name: "Privacy Policy" })).toBeVisible();
    await page.screenshot({ path: `e2e-screenshots/pr94-stylist-${name}-${width}.png` });
  });
}
