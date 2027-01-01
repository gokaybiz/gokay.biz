import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";

const baseUrl = process.env.BASE_URL;
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/rZsAAAAASUVORK5CYII=", "base64");

test("résumé, sidebar badge fallback, and unavailable photo frames", { skip: !baseUrl, timeout: 60_000 }, async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const desktop = await browser.newPage({ viewport: { width: 1200, height: 900 } });
    const ssr = await desktop.request.get(`${baseUrl}/cv`);
    const ssrHtml = await ssr.text();
    assert.match(ssrHtml, /<h1[^>]*>Gökay Mehmet Biz<\/h1>/);
    const ribbon = ssrHtml.match(/<nav class="ribbon"[^>]*>([\s\S]*?)<\/nav>/)?.[1] ?? "";
    assert.match(ribbon, /href="https:\/\/github\.com\/gokaybiz\?utm_source=gokay\.biz"/);
    assert.match(ribbon, /href="https:\/\/www\.linkedin\.com\/in\/gokaybiz\/\?utm_source=gokay\.biz"/);
    assert.match(ssrHtml, /href="\/contact"[^>]*>Contact<\/a>/);
    const pageWarnings: string[] = [];
    desktop.on("console", (message) => { if (message.type() === "warning" || message.type() === "error") pageWarnings.push(message.text()); });
    desktop.on("pageerror", (error) => pageWarnings.push(error.message));
    await desktop.addInitScript('Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async function() { throw new Error("clipboard denied"); } } });');
    await desktop.goto(`${baseUrl}/cv`, { waitUntil: "domcontentloaded" });
    await desktop.waitForFunction(() => (document.querySelector("#__nuxt") as HTMLElement & { __vue_app__?: { $nuxt?: { isHydrating: boolean } } } | null)?.__vue_app__?.$nuxt?.isHydrating === false, undefined, { timeout: 15_000 });
    await desktop.getByRole("heading", { name: "Gökay Mehmet Biz" }).waitFor();
    assert.deepEqual(await desktop.locator('nav[aria-label="Main"] a').allTextContents(), ["Home", "Résumé", "Projects", "Blog", "About", "Photos", "Songs", "Contact"]);
    assert.equal(await desktop.locator('.menu [aria-current="page"]').getAttribute("href"), "/cv");
    assert.equal(await desktop.locator('.menu [download], .menu a[href$=".pdf"]').count(), 0);
    for (const heading of ["Experience", "Projects & open source", "Tools", "Education & languages"]) assert.equal(await desktop.getByRole("heading", { name: heading }).count(), 1, `${heading} section is present`);
    assert.equal(await desktop.locator('.cv-links a[href="https://gokay.biz"]').textContent(), "gokay.biz");
    assert.equal(await desktop.locator('.cv-links a[href="https://github.com/gokaybiz?utm_source=gokay.biz"]').textContent(), "github.com/gokaybiz");
    assert.equal(await desktop.locator('.cv-links a[href="https://www.linkedin.com/in/gokaybiz/?utm_source=gokay.biz"]').textContent(), "linkedin.com/in/gokaybiz");
    assert.equal(await desktop.locator('.cv-links a[href="/contact"]').textContent(), "gokay.biz/contact");
    const metadata = JSON.parse(await desktop.locator('script[data-hid="structured-data"]').innerText());
    assert.deepEqual(metadata.author.sameAs, ["https://github.com/gokaybiz", "https://www.linkedin.com/in/gokaybiz/"]);
    const outbound = desktop.locator('.ribbon a, .cv-document a, footer a');
    const links = await outbound.evaluateAll((anchors) => anchors.map((node) => node as HTMLAnchorElement)
      .filter((a) => /^https?:/.test(a.getAttribute("href") ?? "") && a.hostname !== "gokay.biz")
      .map((a) => ({ href: a.href, target: a.target, rel: [...a.relList] })));
    assert.ok(links.some(({ href }) => href.startsWith("https://github.com/gokaybiz/gokay.biz?")));
    for (const { href, target, rel } of links) {
      assert.deepEqual(new URL(href).searchParams.getAll("utm_source"), ["gokay.biz"], href);
      assert.equal(target, "_blank", href);
      assert.deepEqual(rel.sort(), ["nofollow", "noopener", "noreferrer"], href);
    }
    assert.deepEqual(await desktop.locator(".cv-entry time").allTextContents(), ["2026", "2019–2023"]);
    const papers = await desktop.locator(".cv-published a").evaluateAll((links) =>
      links.map((link) => [link.textContent, link.getAttribute("href")]),
    );
    assert.deepEqual(papers, [
      ["RadPhysBio (2024)", "https://doi.org/10.3390/ijms25094729?utm_source=gokay.biz"],
      ["RadBioBase (2022)", "https://doi.org/10.3390/antiox11112286?utm_source=gokay.biz"],
      ["NaturaProDB (2021)", "https://doi.org/10.1155/2021/9993518?utm_source=gokay.biz"],
    ]);
    assert.equal(await desktop.locator('.cv-document a[href="https://github.com/TaTo30/vue-pdf/pull/37?utm_source=gokay.biz"]').count(), 1);
    assert.equal(await desktop.locator('.cv-document a[href="https://github.com/TaTo30/vue-pdf/pull/39?utm_source=gokay.biz"]').count(), 1);
    assert.equal(await desktop.locator('a[download], a[href$=".pdf"]').count(), 0);
    const removed = await desktop.request.get(`${baseUrl}/Gokay-Biz-CV.pdf`);
    assert.doesNotMatch(removed.headers()["content-type"] ?? "", /application\/pdf/i);
    assert.notEqual((await removed.body()).subarray(0, 5).toString(), "%PDF-");
    const cvTitles = await desktop.locator(".cv-section").locator("p a, p strong").allTextContents();
    for (const title of ["RadPhysBio", "RadBioBase", "NaturaProDB", "ChatLasso", "JobHunt", "Swedish Anki Deck", "VuePDF"]) {
      assert.ok(cvTitles.includes(title), `résumé includes ${title}`);
    }
    const directoryResponse = await desktop.request.get(`${baseUrl}/projects`);
    const directoryHtml = await directoryResponse.text();
    for (const title of ["RadPhysBio", "RadBioBase", "NaturaProDB", "ChatLasso", "JobHunt", "Swedish Anki Deck"]) {
      assert.ok(directoryHtml.includes(`>${title}</h2>`), `directory includes résumé project ${title}`);
    }
    assert.match(directoryHtml, /href="https:\/\/github\.com\/gokaybiz\/radphysbio(?:\?[^\"]*)?"/);
    assert.match(ssrHtml, /href="https:\/\/github\.com\/gokaybiz\/radphysbio\?utm_source=gokay\.biz"/);
    const aboutSsr = await desktop.request.get(`${baseUrl}/about`);
    const aboutHtml = await aboutSsr.text();
    assert.match(aboutHtml, /Gökay Mehmet Biz/);
    assert.match(aboutHtml, /href="https:\/\/github\.com\/gokaybiz\?utm_source=gokay\.biz"/);
    assert.match(aboutHtml, /href="https:\/\/www\.linkedin\.com\/in\/gokaybiz\//);
    assert.match(aboutHtml, /href="mailto:gkymhmt@gmail\.com"/);
    assert.deepEqual(pageWarnings, [], `unexpected browser warning or error: ${pageWarnings.join(" | ")}`);
    const badge = desktop.getByRole("heading", { name: "Link to me" });
    await badge.waitFor();
    await desktop.getByRole("button", { name: "Copy HTML" }).click();
    const fallback = desktop.getByRole("textbox", { name: "HTML for Gökay.biz site button" });
    await fallback.waitFor();
    const html = await fallback.inputValue();
    assert.match(html, /data:image\/svg\+xml;base64,/);
    assert.match(html, /width="88" height="31"/);
    assert.match(html, /href="https:\/\/gokay\.biz"/);
    const decodedBadge = await fallback.evaluate((textarea) => {
      const imageTag = (textarea as HTMLTextAreaElement).value.match(/<img[^>]+>/)?.[0] ?? "";
      const source = imageTag.match(/src="data:image\/svg\+xml;base64,([^"]+)"/)?.[1] ?? "";
      const svg = atob(source);
      const parsed = new DOMParser().parseFromString(svg, "image/svg+xml").documentElement;
      return { width: parsed.getAttribute("width"), height: parsed.getAttribute("height"), tag: parsed.tagName };
    });
    assert.deepEqual(decodedBadge, { width: "88", height: "31", tag: "svg" });
    await desktop.evaluate("Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async function(value) { window.copiedBadge = value; } } })");
    await desktop.locator(".badge-copy").click();
    await desktop.waitForFunction(() => document.querySelector(".badge-copy")?.textContent?.trim() === "Copied!", undefined, { timeout: 5_000 });
    assert.equal(await desktop.evaluate(() => (window as Window & { copiedBadge?: string }).copiedBadge), html);
    await desktop.evaluate(() => document.documentElement.classList.add("dark"));
    const colors = await desktop.locator(".cv-document :is(h1, h2, h3, strong)").evaluateAll((nodes) =>
      nodes.map((node) => getComputedStyle(node).color));
    assert.ok(colors.length > 4 && colors.every((color) => color === "rgb(244, 239, 249)"), "dark headings and bold text use the ink color");

    const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await mobile.goto(`${baseUrl}/cv`, { waitUntil: "domcontentloaded" });
    await mobile.waitForFunction(() => (document.querySelector("#__nuxt") as HTMLElement & { __vue_app__?: { $nuxt?: { isHydrating: boolean } } } | null)?.__vue_app__?.$nuxt?.isHydrating === false, undefined, { timeout: 15_000 });
    await mobile.getByRole("heading", { name: "Gökay Mehmet Biz" }).waitFor();
    assert.equal(await mobile.locator(".badge-widget").isVisible(), false);
    assert.ok(await mobile.locator("html").evaluate((root) => root.scrollWidth <= root.clientWidth));
    await mobile.setViewportSize({ width: 320, height: 800 });
    assert.ok(await mobile.locator("html").evaluate((root) => root.scrollWidth <= root.clientWidth), "320px CV has no horizontal overflow");

    const photos = await browser.newPage({ viewport: { width: 1100, height: 900 } });
    // Enter through client navigation so Playwright intercepts the feed as well as the media.
    await photos.route("**/api/photos*", (route) => route.fulfill({ json: [
      { photo_url: "https://img.vsco.co/unavailable.jpg", date: 1700000000000 },
      { photo_url: "https://img.vsco.co/loaded.jpg", date: 1700000001000 },
    ] }));
    await photos.route("https://img.vsco.co/unavailable.jpg", (route) =>
      route.fulfill({ status: 403, contentType: "text/html", body: "challenge" }));
    await photos.route("https://img.vsco.co/loaded.jpg", (route) =>
      route.fulfill({ contentType: "image/png", body: png }));
    await photos.goto(`${baseUrl}/about`, { waitUntil: "domcontentloaded" });
    await photos.waitForFunction(() => (document.querySelector("#__nuxt") as HTMLElement & { __vue_app__?: { $nuxt?: { isHydrating: boolean } } } | null)?.__vue_app__?.$nuxt?.isHydrating === false, undefined, { timeout: 15_000 });
    await photos.locator('.menu a[href="/photos"]').click();
    await photos.locator('.frame img[src="https://img.vsco.co/loaded.jpg"]').waitFor({ state: "attached" });
    await photos.locator(".photo-unavailable").waitFor();
    assert.equal(await photos.locator(".photo-unavailable").innerText(), "Image unavailable");
    const failed = photos.getByRole("button", { name: /Photo \d+ unavailable/ }).first();
    const loaded = photos.getByRole("button", { name: /Open photo/ }).first();
    await failed.waitFor({ state: "visible" });
    await loaded.waitFor({ state: "visible" });
    assert.equal(await failed.isDisabled(), true);
    assert.equal(await loaded.isDisabled(), false);
    await photos.setViewportSize({ width: 390, height: 844 });
    const frameStyles = await loaded.evaluate((frame) => {
      const image = frame.querySelector(".frame-image")!;
      const photo = frame.querySelector(".photo")!;
      const edge = getComputedStyle(image, "::after");
      const album = frame.parentElement!;
      return {
        overflow: getComputedStyle(image).overflow,
        edgeImage: edge.backgroundImage,
        edgeInset: edge.inset,
        outlineStyle: getComputedStyle(photo).outlineStyle,
        textDecoration: getComputedStyle(frame).textDecorationLine,
        albumGap: getComputedStyle(album).gap,
        captionGap: getComputedStyle(frame.querySelector(".caption")!).gap,
        dateFontSize: getComputedStyle(frame.querySelector(".title-photo")!).fontSize,
        numberFontSize: getComputedStyle(frame.querySelector(".photo-id")!).fontSize,
      };
    });
    assert.equal(frameStyles.overflow, "visible");
    assert.match(frameStyles.edgeImage, /edge\.svg/);
    assert.equal(frameStyles.edgeInset, "-6px");
    assert.equal(frameStyles.outlineStyle, "none");
    assert.equal(frameStyles.textDecoration, "none");
    assert.equal(frameStyles.albumGap, "15px 11px");
    assert.equal(frameStyles.captionGap, "7px");
    assert.equal(frameStyles.dateFontSize, "18.5px");
    assert.equal(frameStyles.numberFontSize, "11px");
    await failed.click({ force: true });
    assert.equal(await photos.getByRole("dialog", { name: "Photo preview" }).count(), 0);
    await loaded.click();
    await photos.getByRole("dialog", { name: "Photo preview" }).waitFor();
    assert.equal(await photos.getByRole("dialog").locator("img").getAttribute("src"), "https://img.vsco.co/loaded.jpg");
  } finally {
    await browser.close();
  }
});
