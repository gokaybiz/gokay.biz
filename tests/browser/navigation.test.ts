import assert from "node:assert/strict";
import test from "node:test";
import { chromium, type Page } from "playwright";

const baseUrl = process.env.BASE_URL;
type NuxtRoot = HTMLElement & { __vue_app__?: { $nuxt?: { isHydrating: boolean } } };
const waitForHydration = (page: Page) => page.waitForFunction(() =>
  (document.querySelector("#__nuxt") as NuxtRoot | null)?.__vue_app__?.$nuxt?.isHydrating === false,
undefined, { timeout: 15_000 });

const assertStatusAt = async (page: Page, expectedTop: number, tolerance = 2) => {
  const status = page.locator(".status");
  await status.waitFor({ state: "visible" });
  await page.waitForFunction(({ target, tolerance }) => {
    const rect = document.querySelector(".status")?.getBoundingClientRect();
    return !!rect && Math.abs(rect.top - target) <= tolerance;
  }, { target: expectedTop, tolerance }, { timeout: 10_000 });
  const top = await status.evaluate((element) => element.getBoundingClientRect().top);
  assert.ok(Math.abs(top - expectedTop) <= tolerance, `status top ${top}px should be near ${expectedTop}px`);
};

test("SPA index/content navigation preserves history and honors hash destinations", { skip: !baseUrl, timeout: 60_000 }, async () => {
  const browser = await chromium.launch({ headless: true });
  const errors: string[] = [];
  const documents = new Map<Page, number>();
  try {
    const desktop = await browser.newPage({ viewport: { width: 1100, height: 900 } });
    const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    for (const page of [desktop, mobile]) {
      documents.set(page, 0);
      page.on("request", (request) => { if (request.resourceType() === "document") documents.set(page, documents.get(page)! + 1); });
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => { if (/hydration.*mismatch/i.test(message.text())) errors.push(message.text()); });
      await page.route("**/*", (route) => new URL(route.request().url()).origin === new URL(baseUrl!).origin ? route.continue() : route.abort());
    }

    await desktop.goto(`${baseUrl}/blog/netlify-functions`, { waitUntil: "domcontentloaded" });
    await waitForHydration(desktop);
    await assertStatusAt(desktop, 16, 2);
    await desktop.waitForFunction(() => document.documentElement.scrollHeight > 1_800);
    // Set a fixed history checkpoint, independent of the site's smooth-scroll duration.
    await desktop.evaluate(() => scrollTo({ top: 400, behavior: "instant" }));
    const savedY = await desktop.evaluate(() => scrollY);
    assert.ok(savedY > 100, "history check must start from a genuinely scrolled page");
    await desktop.evaluate(() => (document.querySelector('nav[aria-label="Main"] a[href="/about"]') as HTMLAnchorElement).click());
    await desktop.waitForURL(new URL("/about", baseUrl!).toString());
    await assertStatusAt(desktop, 16, 2);
    const aboutSavedY = await desktop.evaluate(() => scrollY);
    await desktop.goBack();
    await desktop.waitForFunction((y) => location.pathname === "/blog/netlify-functions"
      && document.querySelector("main .tutorial") && Math.abs(scrollY - y) <= 2, savedY);
    await desktop.goForward();
    await desktop.waitForFunction((y) => location.pathname === "/about"
      && document.querySelector("main .story") && Math.abs(scrollY - y) <= 2, aboutSavedY);
    const anchor = desktop.locator('main a[href="#what-do-i-do"]').first();
    await anchor.click();
    await desktop.waitForFunction(() => {
      const target = document.querySelector("#what-do-i-do");
      if (!target || location.hash !== "#what-do-i-do") return false;
      const offset = (Number.parseFloat(getComputedStyle(target).scrollMarginTop) || 0)
        + (Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0);
      const desiredY = Math.min(Math.max(0, target.getBoundingClientRect().top + scrollY - offset), document.documentElement.scrollHeight - innerHeight);
      return Math.abs(scrollY - desiredY) <= 2;
    });

    await mobile.goto(baseUrl!, { waitUntil: "domcontentloaded" });
    await waitForHydration(mobile);
    await mobile.locator('a[href="/songs"]').first().click();
    await mobile.waitForURL(new URL("/songs", baseUrl!).toString());
    await mobile.getByRole("heading", { name: "Listening history" }).waitFor({ state: "visible" });
    assert.equal(await mobile.evaluate(() => scrollY), 0, "mobile index route also keeps page-top behavior");
    assert.equal(documents.get(desktop), 1, "desktop navigation/history/hash must stay in the SPA");
    assert.equal(documents.get(mobile), 1, "mobile navigation must stay in the SPA");
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});

test("shared status row aligns fresh article navigation, with hash and history precedence", { skip: !baseUrl, timeout: 60_000 }, async () => {
  const browser = await chromium.launch({ headless: true });
  const problems: string[] = [];
  try {
    const direct = await browser.newPage({ viewport: { width: 1240, height: 900 } });
    const home = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const blog = await browser.newPage({ viewport: { width: 1240, height: 900 } });
    let spaDocuments = 0;
    for (const page of [direct, home, blog]) {
      page.on("console", (message) => { if (/hydration|NUXT_E7002/i.test(message.text())) problems.push(message.text()); });
      page.on("pageerror", (error) => problems.push(error.message));
      await page.route("**/*", (route) => new URL(route.request().url()).origin === new URL(baseUrl!).origin ? route.continue() : route.abort());
    }
    for (const page of [home, blog]) page.on("request", (request) => { if (request.resourceType() === "document") spaDocuments += 1; });

    await direct.goto(`${baseUrl}/blog/netlify-functions`, { waitUntil: "domcontentloaded" });
    await waitForHydration(direct);
    await assertStatusAt(direct, 16, 2);
    const articleHeading = direct.locator("article h2").first();
    await articleHeading.waitFor({ state: "visible" });
    const id = await articleHeading.getAttribute("id");
    assert.ok(id, "article heading keeps its generated id");
    const headingLink = articleHeading.locator('a[href^="#"]');
    assert.equal(await headingLink.count(), 1, "renderer emits exactly one heading anchor");
    assert.equal(await articleHeading.locator("a a").count(), 0, "heading links are not nested");
    await headingLink.click();
    await direct.waitForFunction((hash) => location.hash === hash, `#${id}`);
    await direct.waitForFunction((hash) => {
      const target = document.querySelector(hash);
      return !!target && Math.abs(target.getBoundingClientRect().top - 20) <= 2;
    }, `#${id}`);

    await home.goto(baseUrl!, { waitUntil: "domcontentloaded" });
    await waitForHydration(home);
    await home.locator('a[href="/blog/netlify-functions"]').first().click();
    await home.waitForURL(`${baseUrl}/blog/netlify-functions`);
    await assertStatusAt(home, 16, 2);

    await blog.goto(`${baseUrl}/blog`, { waitUntil: "domcontentloaded" });
    await waitForHydration(blog);
    await blog.locator('a[href="/blog/netlify-functions"]').first().click();
    await blog.waitForURL(`${baseUrl}/blog/netlify-functions`);
    await assertStatusAt(blog, 16, 2);
    assert.equal(spaDocuments, 2, "article navigation from home and blog stays in the SPA");
    assert.deepEqual(problems, []);
  } finally {
    await browser.close();
  }
});

test("hydrated fragments match direct visits without overriding history positions", { skip: !baseUrl, timeout: 60_000 }, async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 540 }, reducedMotion: "reduce" });
    const problems: string[] = [];
    let documents = 0;
    page.on("pageerror", error => problems.push(error.message));
    page.on("console", message => { if (/hydration.*mismatch/i.test(message.text())) problems.push(message.text()); });
    page.on("request", request => { if (request.resourceType() === "document") documents++; });
    await page.route("**/*", route => new URL(route.request().url()).origin === new URL(baseUrl!).origin ? route.continue() : route.abort());

    const headingColor = (hash: string) => page.locator(hash + " h2").evaluate(el => getComputedStyle(el).color);
    const direct = new Map<string, string>();
    for (const path of ["/projects#swedish", "/about#reuse"]) {
      await page.goto(baseUrl + path);
      await waitForHydration(page);
      const hash = new URL(page.url()).hash;
      assert.ok(await page.locator(hash).evaluate(el => el.matches(":target")));
      const color = await headingColor(hash);
      assert.notEqual(color, await page.locator(hash).evaluate(el => getComputedStyle(el).color));
      direct.set(hash, color);
    }
    await page.goto(baseUrl!);
    await waitForHydration(page);
    const initialDocuments = documents;
    const clickAnchor = async (path: string) => {
      await page.locator(`a[href="${path}"]`).first().click();
      await page.waitForURL(new URL(path, baseUrl!).href);
      const hash = new URL(page.url()).hash;
      await page.waitForFunction(hash => {
        const target = document.querySelector(hash);
        if (!target) return false;
        const top = target.getBoundingClientRect().top;
        const remaining = document.documentElement.scrollHeight - innerHeight - scrollY;
        return Math.abs(top - 20) < 3 || (remaining < 3 && top >= 20 && top < innerHeight);
      }, hash);
      assert.equal(await headingColor(hash), direct.get(hash), hash + " should use the direct visit's ink");
    };
    await clickAnchor("/projects#swedish");
    await page.evaluate(() => {
      scrollTo({ top: 800, behavior: "instant" });
      // Keep Playwright from scrolling the footer into view before the click.
      document.querySelector<HTMLAnchorElement>('footer a[href="/about#reuse"]')!.click();
    });
    await page.waitForURL(new URL("/about#reuse", baseUrl!).href);
    await page.waitForFunction(() => document.querySelector("#reuse")?.getBoundingClientRect().bottom! <= innerHeight);
    assert.equal(await headingColor("#reuse"), direct.get("#reuse"));
    await page.evaluate(() => scrollTo({ top: 670, behavior: "instant" }));
    await page.goBack();
    await page.locator("#swedish").waitFor();
    assert.equal(await headingColor("#swedish"), direct.get("#swedish"));
    await page.waitForFunction(() => Math.abs(scrollY - 800) < 3);
    await page.goForward();
    await page.locator("#reuse").waitFor();
    await page.waitForFunction(() => Math.abs(scrollY - 670) < 3);
    const headCount = () => page.evaluate(() => {
      const root = document.querySelector("#__nuxt") as HTMLElement & {
        __vue_app__: { config: { globalProperties: { $head: { entries: Map<number, unknown> } } } };
      };
      return root.__vue_app__.config.globalProperties.$head.entries.size;
    });
    const entriesBeforeFragments = await headCount();
    await page.locator('main a[href="#what-do-i-do"]').first().click();
    await page.waitForURL(new URL("/about#what-do-i-do", baseUrl!).href);
    await clickAnchor("/about#reuse");
    assert.equal(await headCount(), entriesBeforeFragments, "changing a hash must not register additional head entries");
    assert.equal(await page.locator('link[rel="canonical"]').count(), 1);
    assert.equal(documents, initialDocuments, "client clicks and history must not reload the document");
    assert.deepEqual(problems, []);
  } finally {
    await browser.close();
  }
});

test("footer Top returns to the site root with smooth motion", { skip: !baseUrl, timeout: 30_000 }, async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
    await page.goto(`${baseUrl}/blog/netlify-functions`, { waitUntil: "domcontentloaded" });
    await waitForHydration(page);
    await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight - innerHeight - 160, behavior: "instant" }));
    await page.waitForFunction(() => scrollY > 200);
    await page.evaluate(() => {
      const target = window as Window & { __topSamples?: number[]; __recordTopScroll?: () => void };
      target.__topSamples = [scrollY];
      target.__recordTopScroll = () => target.__topSamples?.push(scrollY);
      addEventListener("scroll", target.__recordTopScroll, { passive: true });
    });
    await page.evaluate(() => (document.querySelector('footer a[href="#top"]') as HTMLAnchorElement).click());
    await page.waitForFunction(() => location.hash === "#top" && scrollY <= 2);
    const samples = await page.evaluate(() => (window as Window & { __topSamples?: number[] }).__topSamples ?? []);
    assert.ok(samples.length > 4, "footer Top should animate through multiple frames");
    assert.ok(samples.at(-1)! < samples[0]!, "footer Top should return toward the document start");
    for (let index = 1; index < samples.length; index += 1) {
      assert.ok(samples[index]! <= samples[index - 1]! + 2, `footer Top should move upward (step ${samples[index]! - samples[index - 1]!})`);
    }
    assert.equal(new URL(page.url()).pathname, "/blog/netlify-functions");
  } finally {
    await browser.close();
  }
});

test("status scrolling moves smoothly both ways without focus theft", { skip: !baseUrl, timeout: 60_000 }, async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1240, height: 900 } });
    page.on("pageerror", (error) => { throw error; });
    await page.route("**/*", (route) => new URL(route.request().url()).origin === new URL(baseUrl!).origin ? route.continue() : route.abort());
    const beginCapture = () => page.evaluate(() => {
      const target = window as Window & { __scrollSamples?: number[]; __recordScroll?: () => void };
      if (target.__recordScroll) removeEventListener("scroll", target.__recordScroll);
      target.__scrollSamples = [scrollY];
      target.__recordScroll = () => target.__scrollSamples?.push(scrollY);
      addEventListener("scroll", target.__recordScroll, { passive: true });
    });
    const finishCapture = async (direction: "up" | "down") => {
      const samples = await page.evaluate(() => (window as Window & { __scrollSamples?: number[] }).__scrollSamples ?? []);
      assert.ok(samples.length > 4, `smooth ${direction} travel should span multiple scroll frames`);
      const delta = samples.at(-1)! - samples[0]!;
      assert.ok(direction === "up" ? delta < -80 : delta > 40, `${direction} navigation should move from the prior scroll position`);
      for (let index = 1; index < samples.length; index += 1) {
        const step = samples[index]! - samples[index - 1]!;
        assert.ok(direction === "up" ? step <= 2 : step >= -2, `${direction} trajectory should be monotonic (step ${step}; ${samples.join(",")})`);
      }
      assert.notEqual(await page.evaluate(() => document.activeElement?.tagName), "H1", "scrolling must not move keyboard focus to a heading");
    };

    await page.goto(`${baseUrl}/blog`, { waitUntil: "domcontentloaded" });
    await waitForHydration(page);
    assert.equal(await page.evaluate(() => scrollY), 0);
    await beginCapture();
    await page.locator('a[href="/blog/netlify-functions"]').first().click();
    await page.waitForURL(`${baseUrl}/blog/netlify-functions`);
    await assertStatusAt(page, 16, 2);
    await finishCapture("down");

    await page.evaluate(() => scrollTo({ top: 420, behavior: "instant" }));
    await page.waitForFunction(() => scrollY >= 400);
    await beginCapture();
    await page.evaluate(() => (document.querySelector('nav[aria-label="Main"] a[href="/about"]') as HTMLAnchorElement).click());
    await page.waitForURL(new URL("/about", baseUrl!).toString());
    await assertStatusAt(page, 16, 2);
    await finishCapture("up");
  } finally {
    await browser.close();
  }
});
