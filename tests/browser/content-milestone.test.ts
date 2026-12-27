import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";

const baseUrl = process.env.BASE_URL;
const waitForHydration = (page: import("playwright").Page) => page.waitForFunction(() =>
  (document.querySelector("#__nuxt") as (HTMLElement & { __vue_app__?: { $nuxt?: { isHydrating?: boolean } } }) | null)?.__vue_app__?.$nuxt?.isHydrating === false,
  undefined,
  { timeout: 15_000 },
);

test("project categories, fragment targets, and curated home projects render from content", { skip: !baseUrl, timeout: 60_000 }, async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1320, height: 1000 } });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (/hydration|failed to resolve component/i.test(message.text())) errors.push(message.text());
    });
    await page.goto(`${baseUrl}/projects`, { waitUntil: "domcontentloaded" });
    await waitForHydration(page);
    const filters = page.locator(".filters");
    assert.deepEqual((await filters.locator("button").allTextContents()).map((text) => text.trim()), ["All (12)", "Tools (5)", "Research (3)", "Web (4)"]);
    assert.equal(await page.locator(".directory > article.project").count(), 12);
    for (const [category, count] of [["Tools", 5], ["Research", 3], ["Web", 4]] as const) {
      await filters.getByRole("button", { name: new RegExp(`^${category} \\(${count}\\)$`) }).click();
      assert.equal(await page.locator(".directory > article.project").count(), count);
    }
    await page.goto(`${baseUrl}/projects#swedish`, { waitUntil: "domcontentloaded" });
    await waitForHydration(page);
    assert.equal(await page.locator("#swedish h2").textContent(), "Swedish Anki Deck");
    for (const [slug, alias] of [
      ["php-frontend-obfuscator", "php-obfuscator"],
      ["cloudflare-analytics-proxy", "cloudflare-analytics-proxy-worker"],
      ["gokay-biz", "gokay.biz"],
    ]) {
      assert.equal(await page.locator(`#${slug} h2`).getAttribute("id"), alias);
    }
    await filters.getByRole("button", { name: "Research (3)" }).click();
    await filters.locator("select").selectOption("completed");
    assert.equal(await page.locator(".project").count(), 0);
    await page.goto(`${baseUrl}/projects#chatlasso`, { waitUntil: "domcontentloaded" });
    await waitForHydration(page);
    await page.locator("#chatlasso h2").waitFor();
    assert.equal(await page.locator("#chatlasso h2").textContent(), "ChatLasso");
    assert.equal(await filters.locator("select").inputValue(), "all");
    await page.goto(`${baseUrl}/projects#jobhunt`, { waitUntil: "domcontentloaded" });
    await waitForHydration(page);
    assert.equal(await page.locator("#jobhunt a[href='/contact']").count(), 1);
    assert.equal(await page.locator("#jobhunt .state").count(), 0, "unverified lifecycle is not invented");
    await page.locator("select[aria-label='Filter projects by status']").selectOption("active");
    assert.equal(await page.locator(".directory > article.project").count(), 1);
    await page.locator("select[aria-label='Filter projects by status']").selectOption("all");
    assert.equal(await page.locator("#radphysbio a[href^='https://doi.org/10.3390/ijms25094729']").count(), 1);
    assert.equal(await page.locator("#radbiobase a[href^='https://doi.org/10.3390/antiox11112286']").count(), 1);
    assert.equal(await page.locator("#naturaprodb a[href^='https://doi.org/10.1155/2021/9993518']").count(), 1);
    await page.goto(baseUrl!, { waitUntil: "domcontentloaded" });
    await waitForHydration(page);
    assert.deepEqual((await page.locator(".slide h3").allTextContents()).map((title) => title.trim()), ["RadPhysBio", "Swedish Anki Deck", "ChatLasso", "JobHunt", "Pixelator"]);
    assert.match(await page.locator(".slide-description").first().innerText(), /co-authored the paper/);
    assert.deepEqual(await page.locator(".quick a").evaluateAll((links) => links.map((link) => link.getAttribute("href"))),
      ["/cv", "/contact"]);
    assert.equal(await page.locator('.quick a[download], a[href$=".pdf"]').count(), 0);
    assert.equal(await page.locator('.slide .jump a[href="/projects#jobhunt"]').textContent(), "How it works");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${baseUrl}/projects`, { waitUntil: "domcontentloaded" });
    await waitForHydration(page);
    const category = await page.locator("#chatlasso .category").boundingBox();
    const status = await page.locator("#chatlasso .state").boundingBox();
    assert.ok(category && status && status.x >= category.x + category.width + 4, "mobile metadata needs a visible gap");
    await page.getByRole("button", { name: "Research (3)" }).click();
    assert.equal(await page.locator(".directory > article.project").count(), 3);
    assert.ok(await page.locator("html").evaluate((root) => root.scrollWidth <= root.clientWidth + 1));
    await page.goto(`${baseUrl}/about`, { waitUntil: "domcontentloaded" });
    await waitForHydration(page);
    for (const id of ["reuse", "who-am-i", "what-do-i-do", "why-do-i-write"]) {
      assert.equal(await page.locator(`#${id}`).count(), 1);
    }
    assert.equal(await page.locator(".profile-languages").count(), 0);
    assert.equal(await page.locator(".about-facts").innerText().then((text) => (text.match(/Languages/g) || []).length), 1);
    await page.goto(`${baseUrl}/contact#get-in-touch`, { waitUntil: "domcontentloaded" });
    await waitForHydration(page);
    assert.equal(await page.locator("h1#get-in-touch").count(), 1);
    assert.equal((await page.locator("main").innerText()).match(/Have a question about a project/g)?.length, 1);
    await page.goto(`${baseUrl}/contact#where-to-find-me`, { waitUntil: "domcontentloaded" });
    await waitForHydration(page);
    assert.equal(await page.locator("#where-to-find-me").count(), 1);
    assert.equal(await page.locator(".contact-body .social-link").count(), 3);
    assert.equal(await page.locator('.contact-body a[href="/cv"]').count(), 1);
    assert.equal(await page.locator('a[download], a[href$=".pdf"]').count(), 0);
    await page.goto(`${baseUrl}/cv`, { waitUntil: "domcontentloaded" });
    await waitForHydration(page);
    assert.equal((await page.locator(".cv-city span").innerText()), await page.locator(".zone").innerText());
    assert.deepEqual(errors, []);
    await page.close();
  } finally { await browser.close(); }
});
