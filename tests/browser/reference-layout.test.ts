import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";

const baseUrl = process.env.BASE_URL;

const waitForHydration = (page: import("playwright").Page) => page.waitForFunction(() =>
  (document.querySelector("#__nuxt") as (HTMLElement & { __vue_app__?: { $nuxt?: { isHydrating?: boolean } } }) | null)?.__vue_app__?.$nuxt?.isHydrating === false,
  undefined,
  { timeout: 15_000 },
);

test("Selected Work remains unclipped and stable across every project at desktop and mobile widths", { skip: !baseUrl, timeout: 60_000 }, async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    for (const viewport of [{ width: 1320, height: 1000 }, { width: 390, height: 844 }]) {
      const page = await browser.newPage({ viewport });
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      const response = await page.goto(baseUrl!, { waitUntil: "domcontentloaded" });
      assert.equal(response?.status(), 200);
      await waitForHydration(page);
      assert.ok(await page.locator("html").evaluate((element) => element.scrollWidth <= element.clientWidth + 1), "document has no horizontal overflow beyond its stable gutter");

      const pips = page.locator(".pips button");
      const count = await pips.count();
      assert.ok(count > 0);
      let stableHeight: number | undefined;
      for (let index = 0; index < count; index += 1) {
        await pips.nth(index).click();
        assert.equal(await pips.nth(index).getAttribute("aria-pressed"), "true");
        const metrics = await page.locator(".slide.active").evaluate((slide) => {
          const rect = slide.getBoundingClientRect();
          const viewer = slide.parentElement?.getBoundingClientRect();
          let childOverflow = false;
          for (const child of slide.querySelectorAll("*")) {
            const childRect = child.getBoundingClientRect();
            if (childRect.right > rect.right + 1 || childRect.left < rect.left - 1 || childRect.bottom > rect.bottom + 1) childOverflow = true;
          }
          return {
            height: viewer?.height ?? 0,
            width: rect.width,
            scrollHeight: slide.scrollHeight,
            clientHeight: slide.clientHeight,
            scrollWidth: slide.scrollWidth,
            clientWidth: slide.clientWidth,
            overflowY: getComputedStyle(slide).overflowY,
            childOverflow,
            title: slide.querySelector("h3")?.textContent?.trim(),
          };
        });
        if (stableHeight === undefined) stableHeight = metrics.height;
        assert.ok(Math.abs(metrics.height - stableHeight) <= 1, `${viewport.width}px slide ${index} changed viewer height`);
        assert.ok(metrics.scrollHeight <= metrics.clientHeight + 1, `${viewport.width}px slide ${index} is vertically clipped`);
        assert.ok(metrics.scrollWidth <= metrics.clientWidth + 1, `${viewport.width}px slide ${index} is horizontally clipped`);
        assert.equal(metrics.overflowY, "visible");
        assert.equal(metrics.childOverflow, false, `${viewport.width}px slide ${index} has clipped child content`);
        assert.ok(metrics.title);
      }
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally {
    await browser.close();
  }
});

test("home tilts, stable scrollbar gutter, and cord hit target stay within responsive page bounds", { skip: !baseUrl, timeout: 60_000 }, async () => {
  const browser = await chromium.launch({ headless: true, ignoreDefaultArgs: ["--hide-scrollbars"] });
  try {
    for (const viewport of [{ width: 320, height: 844 }, { width: 360, height: 844 }, { width: 390, height: 844 }, { width: 620, height: 900 }, { width: 900, height: 900 }, { width: 1320, height: 900 }]) {
      const page = await browser.newPage({ viewport });
      await page.goto(baseUrl!, { waitUntil: "domcontentloaded" });
      await waitForHydration(page);
      await page.locator(".intro h1").waitFor();
      const home = await page.evaluate(() => {
        const title = document.querySelector(".intro h1");
        const emphasis = document.querySelector(".intro h1 em");
        const name = document.querySelector(".who b");
        const now = document.querySelector(".now h2 span");
        const latest = document.querySelector(".newpost h2");
        const ribbon = document.querySelector(".ribbon");
        const root = document.documentElement;
        return {
          clientWidth: root.clientWidth,
          scrollWidth: root.scrollWidth,
          gutter: getComputedStyle(root).scrollbarGutter,
          title: title ? { transform: getComputedStyle(title).transform, rotate: getComputedStyle(title).rotate } : null,
          emphasis: emphasis ? { transform: getComputedStyle(emphasis).transform, rotate: getComputedStyle(emphasis).rotate } : null,
          name: name ? { transform: getComputedStyle(name).transform, rotate: getComputedStyle(name).rotate } : null,
          now: now ? { transform: getComputedStyle(now).transform, rotate: getComputedStyle(now).rotate } : null,
          latest: latest ? { transform: getComputedStyle(latest).transform, rotate: getComputedStyle(latest).rotate } : null,
          ribbon: ribbon ? { transform: getComputedStyle(ribbon).transform, rotate: getComputedStyle(ribbon).rotate } : null,
        };
      });
      assert.equal(home.gutter, "stable");
      assert.ok(home.scrollWidth <= home.clientWidth + 1, `${viewport.width}px home horizontal overflow`);
      assert.equal(await page.locator("html").evaluate((root) => getComputedStyle(root).overflowY), "scroll");
      await page.waitForTimeout(1200);
      const idleScrollbar = await page.locator("html").evaluate((root) => ({
        thumb: getComputedStyle(root, "::-webkit-scrollbar-thumb").backgroundColor,
        track: getComputedStyle(root, "::-webkit-scrollbar-track").backgroundColor,
      }));
      assert.notEqual(idleScrollbar.thumb, "rgba(0, 0, 0, 0)", "custom scrollbar thumb remains styled after idle");
      assert.notEqual(idleScrollbar.track, "rgba(0, 0, 0, 0)", "custom scrollbar track remains styled after idle");
      for (const [label, metrics] of Object.entries({ title: home.title, emphasis: home.emphasis, name: home.name, now: home.now, latest: home.latest, ribbon: home.ribbon })) {
        assert.ok(metrics && (metrics.transform !== "none" || metrics.rotate !== "none"), `${label} keeps its v2 tilt`);
      }
      const knob = page.locator(".cord-knob");
      const cord = await knob.evaluate((button) => {
        const rect = button.getBoundingClientRect();
        const links = [...document.querySelectorAll(".menu a")].map((link) => link.getBoundingClientRect());
        return { width: rect.width, height: rect.height, overlap: links.some((link) => link.left < rect.right && link.right > rect.left && link.top < rect.bottom && link.bottom > rect.top) };
      });
      assert.deepEqual(cord, { width: 44, height: 44, overlap: false });
      const divider = await page.locator(".status").boundingBox();
      const line = await page.locator(".cord-line").boundingBox();
      assert.ok(divider && line && Math.abs(line.y - divider.y - divider.height) < 1, "cord starts at the status divider");
      if (viewport.width >= 896) {
        const face = await page.locator(".homepage .face").boundingBox();
        const ring = await page.locator(".knob-drawing").boundingBox();
        assert.ok(face && ring && ring.x - (face.x + face.width) >= 16, "leave room between the ring and avatar");
      }
      const homeLeft = await page.locator(".site").evaluate((element) => element.getBoundingClientRect().left);
      await page.goto(`${baseUrl}/blog/netlify-functions`, { waitUntil: "domcontentloaded" });
      await waitForHydration(page);
      await page.locator(".article-shell").waitFor();
      const longRoute = await page.locator("html").evaluate((root) => ({
        clientWidth: root.clientWidth, scrollWidth: root.scrollWidth, gutter: getComputedStyle(root).scrollbarGutter,
      }));
      assert.equal(longRoute.gutter, "stable");
      const status = await page.locator(".status").boundingBox();
      const string = await page.locator(".cord-line").boundingBox();
      assert.ok(status && string && Math.abs(string.y - status.y - status.height) < 1, "cord follows wrapped breadcrumbs");
      assert.ok(longRoute.scrollWidth <= longRoute.clientWidth + 1, `${viewport.width}px article horizontal overflow`);
      const longLeft = await page.locator(".site").evaluate((element) => element.getBoundingClientRect().left);
      assert.ok(Math.abs(homeLeft - longLeft) <= 1, `${viewport.width}px route changed site lateral position`);
      await page.close();
    }
  } finally {
    await browser.close();
  }
});

test("About keeps the ring and right-hand accents on the portrait, not the name", { skip: !baseUrl, timeout: 30_000 }, async () => {
  const browser = await chromium.launch({ ignoreDefaultArgs: ["--hide-scrollbars"] });
  try {
    const page = await browser.newPage({ reducedMotion: "reduce" });
    await page.goto(`${baseUrl}/about`, { waitUntil: "domcontentloaded" });
    await waitForHydration(page);
    await page.evaluate(() => document.fonts.ready);
    for (const width of [1320, 896, 895, 800, 720, 631, 630, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      const avatar = await page.locator(".about-rail .face").evaluate((face) => {
        const rect = face.getBoundingClientRect();
        const photo = face.querySelector(".profile-avatar")!.getBoundingClientRect();
        const name = document.querySelector(".about-rail .who b")!.getBoundingClientRect();
        const sparks = getComputedStyle(face, "::before");
        const left = rect.left + parseFloat(sparks.left);
        return {
          square: rect.width === rect.height && photo.width === rect.width && photo.height === rect.height,
          visible: sparks.display !== "none" && sparks.backgroundImage.includes("sparks.svg"),
          rightOfCenter: left > rect.left + rect.width / 2,
          clearOfName: left + parseFloat(sparks.width) <= name.left
            || rect.top + parseFloat(sparks.top) + parseFloat(sparks.height) <= name.top,
        };
      });
      assert.ok(avatar.square, `${width}px portrait must fit its circular frame`);
      assert.equal(avatar.visible, width > 630);
      if (avatar.visible) assert.ok(avatar.rightOfCenter && avatar.clearOfName, `${width}px accents overlap the name`);
    }
    assert.equal(await page.locator('main a[href$=".pdf"]').count(), 0);
    await page.locator('.menu a[href="/cv"]').press("Enter");
    await page.waitForURL(`${baseUrl}/cv`);
    await page.locator(".cv-document").waitFor();
  } finally { await browser.close(); }
});

test("header labels change with the breadcrumb without fetching separate artwork", { skip: !baseUrl, timeout: 30_000 }, async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1320, height: 900 } });
    const labels: string[] = [];
    let documents = 0;
    page.on("request", request => {
      if (request.resourceType() === "document") documents++;
      if (request.url().includes("/assets/labels/")) labels.push(request.url());
    });
    await page.route("**/assets/labels/**", route => route.abort());
    await page.goto(new URL("/projects", baseUrl!).href);
    await waitForHydration(page);
    const menu = page.getByRole("navigation", { name: "Main" });
    for (const [slug, title] of [["projects", "Projects"], ["blog", "Blog"], ["cv", "Résumé"], ["about", "About"]] as const) {
      const link = menu.getByRole("link", { name: title, exact: true });
      if (slug !== "projects") await link.click();
      await page.waitForFunction(slug => document.querySelector(".crumb span:last-child")?.textContent === slug, slug);
      const label = await page.evaluate(() => {
        const svg = document.querySelector<SVGSVGElement>(".section-label");
        return {
          title: svg?.querySelector("text")?.textContent,
          icon: svg?.querySelector("image")?.getAttribute("href"),
          height: svg && getComputedStyle(svg).height,
        };
      });
      const mark = link.locator("img");
      await mark.evaluate((image: HTMLImageElement) => image.decode());
      assert.equal(await mark.getAttribute("src"), `/assets/marks/${slug}.svg`);
      assert.deepEqual(label, { title, icon: await mark.getAttribute("src"), height: "31px" });
    }
    await menu.getByRole("link", { name: "Home", exact: true }).click();
    await page.locator(".mast .byline").waitFor();
    assert.equal(documents, 1);
    assert.deepEqual(labels, []);
  } finally {
    await browser.close();
  }
});

test("header ribbon keeps subtle separators and an accessible monochrome LinkedIn mark", { skip: !baseUrl, timeout: 30_000 }, async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    for (const viewport of [{ width: 1320, height: 900 }, { width: 390, height: 844 }]) {
      const page = await browser.newPage({ viewport });
      const response = await page.goto(baseUrl!, { waitUntil: "domcontentloaded" });
      assert.equal(response?.status(), 200);
      await waitForHydration(page);
      const ribbon = page.getByRole("navigation", { name: "Social links" });
      const linkedIn = ribbon.getByRole("link", { name: "LinkedIn", exact: true });
      assert.equal(await linkedIn.getAttribute("href"), "https://www.linkedin.com/in/gokaybiz/?utm_source=gokay.biz");
      assert.equal(await linkedIn.getAttribute("target"), "_blank");
      assert.ok((await linkedIn.getAttribute("rel"))?.includes("noopener"));
      const icon = linkedIn.locator("svg");
      assert.equal(await icon.getAttribute("aria-hidden"), "true");
      assert.deepEqual(await icon.evaluate((element) => {
        const style = getComputedStyle(element);
        return { width: style.width, height: style.height, fill: style.fill, stroke: style.stroke };
      }), { width: viewport.width < 490 ? "17px" : "20px", height: viewport.width < 490 ? "17px" : "20px", fill: "none", stroke: "rgb(44, 43, 58)" });

      const separators = ribbon.locator(":scope > * + *");
      assert.equal(await separators.count(), 2);
      const light = await separators.first().evaluate((element) => ({
        border: getComputedStyle(element).borderLeftWidth,
        content: getComputedStyle(element, "::before").content,
        height: getComputedStyle(element, "::before").height,
        color: getComputedStyle(element, "::before").backgroundColor,
      }));
      assert.equal(light.border, "0px");
      assert.notEqual(light.content, "none");
      assert.equal(light.height, "12px");
      assert.notEqual(light.color, "rgba(0, 0, 0, 0)");
      await page.evaluate(() => document.documentElement.classList.add("dark"));
      const darkColor = await separators.first().evaluate((element) => getComputedStyle(element, "::before").backgroundColor);
      assert.notEqual(darkColor, light.color);
      assert.ok(await page.locator("html").evaluate((element) => element.scrollWidth <= element.clientWidth + 1), "document has no horizontal overflow beyond its stable gutter");
      await page.close();
    }
  } finally {
    await browser.close();
  }
});
