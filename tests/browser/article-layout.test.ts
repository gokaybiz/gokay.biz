import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";

const baseUrl = process.env.BASE_URL;

const waitForHydration = (page: import("playwright").Page) => page.waitForFunction(() =>
  (document.querySelector("#__nuxt") as (HTMLElement & { __vue_app__?: { $nuxt?: { isHydrating?: boolean } } }) | null)?.__vue_app__?.$nuxt?.isHydrating === false,
  undefined,
  { timeout: 15_000 },
);

test("Contact paragraphs and links follow the selected theme", { skip: !baseUrl, timeout: 30_000 }, async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ reducedMotion: "reduce" });
    await page.route("**/*", route => new URL(route.request().url()).origin === new URL(baseUrl!).origin ? route.continue() : route.abort());
    await page.goto(`${baseUrl}/contact`);
    await waitForHydration(page);
    for (const dark of [false, true]) {
      if (dark) await page.getByRole("button", { name: "Switch to dark mode" }).click();
      const ink = dark ? "rgb(244, 239, 249)" : "rgb(44, 43, 58)";
      const link = dark ? "rgb(174, 205, 250)" : "rgb(63, 81, 152)";
      for (const width of [390, 1250]) {
        await page.setViewportSize({ width, height: 820 });
        const colors = await page.locator(".contact-body").evaluate(body => ({
          prompt: getComputedStyle(body.querySelector("#where-to-find-me")!).color,
          sentence: getComputedStyle(body.querySelector('a[href="/cv"]')!.closest("p")!).color,
          links: [...body.querySelectorAll("a")].map(anchor => getComputedStyle(anchor).color),
        }));
        assert.deepEqual(colors, { prompt: ink, sentence: ink, links: [link, link, link, link] });
      }
    }
  } finally {
    await browser.close();
  }
});

test("denied clipboard permission after leaving an article does not select text on the next page", { skip: !baseUrl, timeout: 30_000 }, async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.route("**/*", route => new URL(route.request().url()).origin === new URL(baseUrl!).origin ? route.continue() : route.abort());
    await page.goto(`${baseUrl}/blog/netlify-functions`);
    await waitForHydration(page);
    const permission = await page.evaluateHandle(() => {
      const pending = Promise.withResolvers<void>();
      Object.defineProperty(navigator, "clipboard", { value: { writeText() { return pending.promise; } } });
      return pending;
    });
    await page.locator(".code-copy").first().click();
    await page.locator('.menu a[href="/contact"]').click();
    await page.locator(".contact-page").waitFor();
    assert.equal(await permission.evaluate(async pending => {
      let copies = 0;
      document.execCommand = () => { copies++; return false; };
      pending.reject(new Error("Permission denied"));
      await pending.promise.catch(() => undefined);
      return copies;
    }), 0);
  } finally {
    await browser.close();
  }
});

test("article TOC, heading anchors, and codebars remain reference-shaped and accessible", { skip: !baseUrl, timeout: 60_000 }, async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    for (const viewport of [{ width: 1320, height: 1000 }, { width: 390, height: 844 }]) {
      const context = await browser.newContext({ viewport, permissions: ["clipboard-read", "clipboard-write"] });
      const page = await context.newPage();
      const warnings: string[] = [];
      let stage = "page load";
      page.on("pageerror", (error) => warnings.push(`${stage}: ${error.stack ?? error.message}`));
      page.on("console", (message) => {
        if (/hydration.*mismatch/i.test(message.text())) warnings.push(message.text());
      });
      const response = await page.goto(`${baseUrl}/blog/netlify-functions`, { waitUntil: "domcontentloaded" });
      assert.equal(response?.status(), 200);
      await waitForHydration(page);
      const articleTitle = page.getByRole("heading", { level: 1, name: "Testing Netlify Functions Locally", exact: true });
      assert.equal(await articleTitle.count(), 1);
      const articleTitleMetrics = await articleTitle.evaluate((heading) => {
        const range = document.createRange();
        range.selectNodeContents(heading);
        const lineTops = new Set(Array.from(range.getClientRects(), (rect) => Math.round(rect.top)));
        return {
          text: heading.textContent?.replace(/\s+/g, " ").trim(),
          width: heading.clientWidth,
          scrollWidth: heading.scrollWidth,
          lines: lineTops.size,
        };
      });
      assert.equal(articleTitleMetrics.text, "Testing Netlify Functions Locally");
      assert.ok(articleTitleMetrics.scrollWidth <= articleTitleMetrics.width + 1);
      assert.equal(articleTitleMetrics.lines, viewport.width > 1000 ? 1 : 2);

      stage = "TOC expand";
      const tocToggle = page.getByRole("button", { name: "In this post" });
      assert.equal(await tocToggle.getAttribute("aria-expanded"), "false");
      const tocId = await tocToggle.getAttribute("aria-controls");
      assert.ok(tocId);
      assert.equal(await page.locator(`#${tocId}`).isVisible(), false);
      await tocToggle.focus();
      await page.keyboard.press("Enter");
      assert.equal(await tocToggle.getAttribute("aria-expanded"), "true");
      assert.equal(await page.locator(`#${tocId}`).isVisible(), true);
      const tocGap = await page.locator(".contents").evaluate((toc) => {
        const article = toc.nextElementSibling;
        return article ? article.getBoundingClientRect().top - toc.getBoundingClientRect().bottom : NaN;
      });
      assert.ok(tocGap >= 22 && tocGap <= 26, `TOC divider-to-body gap was ${tocGap}px`);

      stage = "section expand";
      const sectionToggle = page.locator(".contents-expand").first();
      assert.ok(await sectionToggle.count() > 0);
      const childListId = await sectionToggle.getAttribute("aria-controls");
      assert.ok(childListId);
      assert.equal(await page.locator(`#${childListId}`).isVisible(), false);
      await sectionToggle.focus();
      await page.keyboard.press("Enter");
      assert.equal(await sectionToggle.getAttribute("aria-expanded"), "true");
      assert.equal(await page.locator(`#${childListId}`).isVisible(), true);
      stage = "nested hash link";
      const childLink = page.locator(`#${childListId} a`).first();
      const hash = await childLink.getAttribute("href");
      assert.ok(hash?.startsWith("#"));
      await childLink.click();
      await page.waitForFunction((expectedHash) => window.location.hash === expectedHash, hash);
      await page.waitForFunction((expectedHash) => Array.from(document.querySelectorAll(".contents-list a"))
        .some((link) => link.getAttribute("href") === expectedHash && link.getAttribute("aria-current") === "location"), hash);
      assert.equal(await childLink.getAttribute("aria-current"), "location");

      stage = "heading style probes";
      await page.addScriptTag({ content: `(() => {
        const article = document.querySelector(".content-page article.tutorial");
        const results = [];
        if (article) {
          for (const level of ["h2", "h3", "h4", "h5", "h6"]) {
            const heading = document.createElement(level);
            const anchor = document.createElement("a");
            anchor.href = "#heading-style-probe";
            anchor.textContent = level;
            heading.append(anchor);
            article.append(heading);
            const style = getComputedStyle(anchor);
            results.push({ level, color: style.color, decoration: style.textDecorationLine });
            heading.remove();
          }
        }
        document.documentElement.dataset.headingAnchorStyles = JSON.stringify(results);
      })()` });
      const headingAnchorStyles = JSON.parse((await page.locator("html").getAttribute("data-heading-anchor-styles")) ?? "[]") as Array<{ level: string; color: string; decoration: string }>;
      assert.equal(headingAnchorStyles.length, 5);
      assert.ok(headingAnchorStyles.every((item) => item.color === "rgb(44, 43, 58)" && item.decoration === "none"), JSON.stringify(headingAnchorStyles));

      stage = "code copy and styles";
      const codebar = page.locator(".code-block").first();
      const pre = codebar.locator("pre");
      const button = codebar.locator(".code-copy");
      assert.equal(await codebar.locator(".codebar").evaluate((element) => element.children.length), 2);
      assert.equal(await codebar.locator(".codebar-language").count(), 0);
      const codebarNames = await page.locator(".codebar-name").allTextContents();
      assert.ok(codebarNames.includes("terminal"));
      assert.ok(codebarNames.includes("hello.ts"));
      assert.ok(codebarNames.includes("music.ts"));
      assert.equal(await codebar.getByRole("button", { name: "Copy" }).count(), 1);
      assert.equal(await button.innerText(), "Copy");
      const codeText = await pre.evaluate((element) => element.textContent ?? "");
      await button.click();
      await page.waitForFunction(() => document.querySelector(".code-copy")?.textContent === "Copied!");
      const copiedText = await page.evaluate(() => (navigator.clipboard as Clipboard & { readText: () => Promise<string> }).readText());
      assert.equal(copiedText, codeText);
      assert.equal(await button.innerText(), "Copied!");

      const codeStyle = await pre.evaluate((element) => {
        const style = getComputedStyle(element);
        return { background: style.backgroundColor, radius: style.borderRadius, padding: style.padding, fontSize: style.fontSize, lineHeight: style.lineHeight };
      });
      assert.equal(codeStyle.background, "rgb(44, 45, 65)");
      assert.equal(codeStyle.radius, "0px");
      assert.equal(codeStyle.padding, "12px 17px");
      assert.equal(codeStyle.fontSize, "13px");
      assert.equal(codeStyle.lineHeight, "20.8px");
      const lightScrollbar = await page.locator("html").evaluate((element) => getComputedStyle(element, "::-webkit-scrollbar-thumb").backgroundColor);
      assert.notEqual(lightScrollbar, "rgba(0, 0, 0, 0)");
      const nestedScrollbar = await page.locator(".code-block pre").last().evaluate((element) => ({
        color: getComputedStyle(element).scrollbarColor,
        overflow: getComputedStyle(element).overflowX,
        scrollWidth: element.scrollWidth,
        clientWidth: element.clientWidth,
      }));
      assert.equal(nestedScrollbar.overflow, "auto");
      assert.ok(nestedScrollbar.scrollWidth >= nestedScrollbar.clientWidth);
      assert.ok(await page.locator("html").evaluate((element) => element.scrollWidth <= element.clientWidth + 1), "document has no horizontal overflow beyond its stable gutter");
      await page.evaluate(() => document.documentElement.classList.add("dark"));
      const darkCodeBackground = await pre.evaluate((element) => getComputedStyle(element).backgroundColor);
      assert.equal(darkCodeBackground, "rgb(32, 31, 46)");
      const darkScrollbar = await page.locator("html").evaluate((element) => getComputedStyle(element, "::-webkit-scrollbar-thumb").backgroundColor);
      assert.notEqual(darkScrollbar, lightScrollbar);
      await page.emulateMedia({ forcedColors: "active" });
      assert.equal(await page.locator("html").evaluate((element) => getComputedStyle(element).scrollbarColor), "auto");
      await page.emulateMedia({ forcedColors: "none" });
      const darkHeadingStyle = await page.locator(".tutorial h2 a").first().evaluate((element) => ({
        color: getComputedStyle(element).color,
        decoration: getComputedStyle(element).textDecorationLine,
      }));
      assert.deepEqual(darkHeadingStyle, { color: "rgb(244, 239, 249)", decoration: "none" });

      const aboutResponse = await page.goto(`${baseUrl}/about`, { waitUntil: "domcontentloaded" });
      assert.equal(aboutResponse?.status(), 200);
      await waitForHydration(page);
      const aboutTitle = page.getByRole("heading", { level: 1, name: "About me", exact: true });
      assert.equal(await aboutTitle.count(), 1);
      const aboutTitleMetrics = await aboutTitle.evaluate((heading) => ({
        text: heading.textContent?.replace(/\s+/g, " ").trim(),
        width: heading.clientWidth,
        scrollWidth: heading.scrollWidth,
      }));
      assert.equal(aboutTitleMetrics.text, "About me");
      assert.ok(aboutTitleMetrics.scrollWidth <= aboutTitleMetrics.width + 1);
      const portrait = await page.locator(".about-rail .face").boundingBox();
      assert.ok(portrait && portrait.width === portrait.height, "the desk section must not squeeze the portrait");
      const location = page.locator(".profile-location");
      const headerLocation = page.locator(".clock .zone");
      assert.equal(await location.innerText(), await headerLocation.innerText());
      assert.equal(await location.isVisible(), viewport.width <= 490);
      assert.notEqual(await location.isVisible(), await headerLocation.isVisible());
      assert.equal(await page.locator(".story .social-links").count(), 1);
      assert.equal(await page.locator('.story a[href="#reuse"]').count(), 1);
      await page.evaluate(() => document.documentElement.classList.add("dark"));
      const aboutColors = await page.evaluate(() => ({
        paragraph: getComputedStyle(document.querySelector(".story p")!).color,
        listItem: getComputedStyle(document.querySelector(".story li")!).color,
        social: getComputedStyle(document.querySelector(".story .social-link")!).color,
        groupDisplay: getComputedStyle(document.querySelector(".story .social-links")!).display,
        prompt: document.querySelector(".story")?.textContent?.includes("Say hello:") ?? false,
      }));
      assert.deepEqual(aboutColors, {
        paragraph: "rgb(244, 239, 249)", listItem: "rgb(244, 239, 249)", social: "rgb(174, 205, 250)", groupDisplay: "inline-flex", prompt: true,
      });
      const aboutHeadingStyle = await page.locator(".story h2 a").first().evaluate((element) => ({
        color: getComputedStyle(element).color,
        decoration: getComputedStyle(element).textDecorationLine,
      }));
      assert.deepEqual(aboutHeadingStyle, { color: "rgb(244, 239, 249)", decoration: "none" });
      await page.locator('footer a[href="/about#reuse"]').click();
      await page.waitForURL(`${baseUrl}/about#reuse`);
      const reuse = page.getByRole("region", { name: "Reuse with credit" });
      await reuse.getByRole("heading", { name: "Reuse with credit" }).waitFor();
      assert.match(await reuse.innerText(), /Adapted from a post by Gökay Mehmet Biz/);
      assert.equal(await reuse.getByRole("link").getAttribute("href"), "https://gokay.biz");
      assert.equal(await page.evaluate(() => window.location.hash), "#reuse");
      assert.deepEqual(warnings, []);
      await context.close();
    }
  } finally {
    await browser.close();
  }
});
