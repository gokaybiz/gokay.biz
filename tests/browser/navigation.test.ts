import assert from "node:assert/strict";
import test from "node:test";
import { chromium, type Page } from "playwright";

const baseUrl = process.env.BASE_URL;
type NuxtRoot = HTMLElement & {
  __vue_app__?: { $nuxt?: {
    isHydrating: boolean;
    hook: (name: string, callback: () => void) => () => void;
  } };
};
type PaintSample = {
  painted: boolean;
  frames: number;
  heading: string;
  scrollY: number;
  opacity: number;
};

const waitForHydration = (page: Page) => page.waitForFunction(() =>
  (document.querySelector("#__nuxt") as NuxtRoot | null)?.__vue_app__?.$nuxt?.isHydrating === false,
undefined, { timeout: 15_000 });

// Arm before the click and sample in the browser, not after Playwright's URL wait.
// A failed four-frame deadline must stay a failure even if the page appears later.
async function armPaintProbe(page: Page, path: string, heading: string) {
  await page.evaluate(({ path, heading }) => {
    const root = document.querySelector("#__nuxt") as NuxtRoot;
    Reflect.deleteProperty(root, "__navigationPaint");
    const remove = root.__vue_app__!.$nuxt!.hook("page:finish", () => {
      if (location.pathname !== path) return;
      remove();
      // Do not return this promise: that would block Nuxt's own loading-end/scroll hook.
      void (async () => {
        let sample: PaintSample = { painted: false, frames: 0, heading: "", scrollY, opacity: 0 };
        for (let frames = 1; frames <= 4; frames += 1) {
          await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
          const element = document.querySelector("main h1");
          const rect = element?.getBoundingClientRect();
          let opacity = 1;
          for (let ancestor = element; ancestor; ancestor = ancestor.parentElement) {
            opacity *= Number(getComputedStyle(ancestor).opacity);
          }
          const text = element?.textContent?.trim() || "";
          sample = {
            painted: text === heading && !!rect && rect.bottom > 0 && rect.top < innerHeight && opacity > 0.15 && scrollY <= 1,
            frames, heading: text, scrollY, opacity,
          };
          if (sample.painted) break;
        }
        Reflect.set(root, "__navigationPaint", sample);
      })();
    });
  }, { path, heading });
}

async function assertPromptPaint(page: Page) {
  await page.waitForFunction(() => Boolean(Reflect.get(document.querySelector("#__nuxt")!, "__navigationPaint")), undefined, { timeout: 15_000 });
  const sample = await page.evaluate(() => Reflect.get(document.querySelector("#__nuxt")!, "__navigationPaint")) as PaintSample;
  assert.equal(sample.painted, true, `destination must paint at the top within four frames of content readiness: ${JSON.stringify(sample)}`);
}

test("SPA navigation paints promptly, preserves history, and honors hash destinations", { skip: !baseUrl, timeout: 60_000 }, async () => {
  const browser = await chromium.launch({ headless: true });
  const errors: string[] = [];
  const documents = new Map<Page, number>();
  try {
    const desktop = await browser.newPage({ viewport: { width: 1100, height: 900 } });
    const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    for (const page of [desktop, mobile]) {
      documents.set(page, 0);
      page.on("request", (request) => {
        if (request.resourceType() === "document") documents.set(page, documents.get(page)! + 1);
      });
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => {
        if (/hydration.*mismatch/i.test(message.text())) errors.push(message.text());
      });
      await page.route("**/*", (route) => new URL(route.request().url()).origin === new URL(baseUrl!).origin ? route.continue() : route.abort());
    }

    await desktop.goto(baseUrl!, { waitUntil: "domcontentloaded" });
    await waitForHydration(desktop);
    await armPaintProbe(desktop, "/projects", "Projects & Experiments");
    await desktop.locator('a[href="/projects"]').first().click();
    await assertPromptPaint(desktop);

    await desktop.evaluate(() => scrollTo(0, 400));
    const savedY = await desktop.evaluate(() => scrollY);
    assert.ok(savedY > 100, "history check must start from a genuinely scrolled page");
    await desktop.goBack();
    await desktop.getByRole("heading", { name: "Welcome!" }).waitFor({ state: "visible" });
    await desktop.goForward();
    await desktop.waitForFunction((y) => location.pathname === "/projects" && Math.abs(scrollY - y) <= 1, savedY);

    // Catchall content used to override the global page transition independently.
    await armPaintProbe(desktop, "/about", "About Me!");
    await desktop.locator('header a[href="/about"]').focus();
    await desktop.locator('header a[href="/about"]').press("Enter");
    await assertPromptPaint(desktop);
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
    await mobile.evaluate(() => scrollTo(0, 812));
    await mobile.waitForFunction(() => scrollY > 700);
    await armPaintProbe(mobile, "/songs", "Music Journey");
    await mobile.locator('a[href="/songs"]').first().click();
    await assertPromptPaint(mobile);
    assert.equal(documents.get(desktop), 1, "desktop navigation/history/hash must stay in the SPA");
    assert.equal(documents.get(mobile), 1, "mobile navigation must stay in the SPA");
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
