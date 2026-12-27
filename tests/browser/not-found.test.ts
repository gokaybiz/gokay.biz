import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";

const baseUrl = process.env.BASE_URL;

test("missing pages and posts show the ink 404 and working escape links", { skip: !baseUrl, timeout: 45_000 }, async () => {
  const browser = await chromium.launch({ ignoreDefaultArgs: ["--hide-scrollbars"] });
  try {
    const page = await browser.newPage();
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (/hydration|failed to resolve component/i.test(message.text())) errors.push(message.text());
    });
    for (const [path, destination, width] of [
      ["/404", "/", 1320],
      ["/no-such-page", "/projects", 390],
      ["/blog/no-such-post", "/", 320],
    ] as const) {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ reducedMotion: width === 1320 ? "no-preference" : "reduce" });
      const response = await page.goto(`${baseUrl}${path}`, { waitUntil: "domcontentloaded" });
      if (path !== "/404") assert.equal(response?.status(), 404);
      await page.waitForFunction(() => (document.querySelector("#__nuxt") as HTMLElement & {
        __vue_app__?: { $nuxt?: { isHydrating?: boolean } };
      } | null)?.__vue_app__?.$nuxt?.isHydrating === false);
      await page.getByRole("heading", { level: 1, name: /404.*Page not found/ }).waitFor();
      const sketch = page.locator(".lost-sketch");
      const pupils = sketch.locator("g[transform^=translate]");
      await sketch.hover({ position: { x: 30, y: 30 } });
      assert.equal(await pupils.getAttribute("transform") === "translate(0 0)", width !== 1320);
      assert.ok(await page.locator("html").evaluate((root) => root.scrollWidth <= root.clientWidth));
      await page.locator(`.escape-links a[href="${destination}"]`).press("Enter");
      await page.waitForURL(new URL(destination, baseUrl!).href);
      await page.locator(destination === "/" ? ".intro h1" : ".projects-page").waitFor();
      assert.equal(await page.locator(".not-found").count(), 0);
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
