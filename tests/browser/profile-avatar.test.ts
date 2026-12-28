import assert from "node:assert/strict";
import test from "node:test";
import { chromium, type Page } from "playwright";

const captureErrors = (page: Page) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (/hydration.*mismatch/i.test(message.text())) errors.push(message.text());
  });
  return errors;
};

const baseUrl = process.env.BASE_URL;
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><rect width="120" height="120" fill="#5a9"/></svg>';

test("profile avatar starts in SSR and reveals through two curtains", { skip: !baseUrl, timeout: 60_000 }, async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const errors = captureErrors(page);
  let releaseScripts = false;
  let releaseImage!: () => void;
  const scripts: Array<() => void> = [];
  const imageGate = new Promise<void>((resolve) => { releaseImage = resolve; });
  const imageStarted = page.waitForRequest((request) => new URL(request.url()).hostname === "external-content.duckduckgo.com", { timeout: 10_000 });
  const requested: string[] = [];
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === new URL(baseUrl!).origin && url.pathname.startsWith("/_nuxt/") && request.resourceType() === "script" && !releaseScripts) {
      await new Promise<void>((resolve) => scripts.push(resolve));
      await route.continue();
    } else if (url.hostname === "external-content.duckduckgo.com") {
      requested.push(request.url());
      await imageGate;
      await route.fulfill({ contentType: "image/svg+xml", body: svg });
    } else if (url.origin !== new URL(baseUrl!).origin) await route.abort();
    else await route.continue();
  });
  try {
    await page.goto(baseUrl!, { waitUntil: "commit" });
    const avatar = page.locator(".profile-avatar");
    await avatar.waitFor();
    const ssrImage = page.locator(".profile-avatar img");
    assert.equal(await ssrImage.getAttribute("alt"), "Photo of Gökay");
    assert.equal(await ssrImage.getAttribute("width"), "120");
    assert.equal(await ssrImage.getAttribute("height"), "120");
    await imageStarted;
    assert.equal(requested.length, 1, "photo request begins before Nuxt scripts are released");
    assert.match(requested[0]!, /external-content\.duckduckgo\.com/);
    assert.ok(scripts.length > 0, "Nuxt scripts must really be held");
    assert.ok(await ssrImage.evaluate((img) => Number(getComputedStyle(img).zIndex)) < await page.locator(".curtains").evaluate((panels) => Number(getComputedStyle(panels).zIndex)), "SSR curtains stay in front of the downloaded photo");
    const imageStyle = await ssrImage.evaluate((img) => {
      const style = getComputedStyle(img);
      return { borderWidth: style.borderWidth, borderImage: style.borderImageSource, padding: style.padding, width: img.getBoundingClientRect().width, height: img.getBoundingClientRect().height };
    });
    assert.deepEqual(imageStyle, { borderWidth: "0px", borderImage: "none", padding: "0px", width: 110, height: 110 });
    releaseScripts = true;
    for (const release of scripts.splice(0)) release();
    await avatar.waitFor({ state: "visible" });
    await page.waitForFunction(() => document.querySelector(".profile-avatar")?.getAttribute("data-state") === "loading");
    const left = page.locator(".curtain-left");
    const right = page.locator(".curtain-right");
    assert.ok(await left.isVisible());
    assert.ok(await right.isVisible());
    assert.equal(await left.evaluate((panel) => getComputedStyle(panel).transform), "none");
    assert.match(await page.locator(".eye").first().evaluate((eye) => getComputedStyle(eye).animationName), /blink/);
    const lightFill = await page.locator(".curtain-backing").first().evaluate((backing) => getComputedStyle(backing).fill);
    await page.evaluate(() => document.documentElement.classList.add("dark"));
    assert.notEqual(await page.locator(".curtain-backing").first().evaluate((backing) => getComputedStyle(backing).fill), lightFill, "curtains follow the site's class-based theme");
    await page.evaluate(() => document.documentElement.classList.remove("dark"));
    // Freeze the actual transitions as soon as the ready render lands. Looking
    // only at the final bowed paths would also pass if they had jumped instantly.
    await avatar.evaluate((root) => {
      for (const path of root.querySelectorAll<SVGPathElement>(".curtain-morph")) getComputedStyle(path).d;
      const observer = new MutationObserver(() => {
        if (root.getAttribute("data-state") !== "ready") return;
        observer.disconnect();
        for (const path of root.querySelectorAll<SVGPathElement>(".curtain-morph")) getComputedStyle(path).d;
        const animations = root.getAnimations({ subtree: true });
        for (const animation of animations) {
          animation.pause();
          animation.currentTime = 140;
        }
        const paths = [
          ".curtain-left .curtain-edge", ".curtain-right .curtain-edge",
          "clipPath[id$='-left'] path", "clipPath[id$='-right'] path",
        ].map((selector) => {
          const path = root.querySelector<SVGPathElement>(selector)!;
          return {
            coordinates: (getComputedStyle(path).d.match(/-?\d*\.?\d+(?:e[+-]?\d+)?/gi) || []).map(Number),
            middleX: path.getPointAtLength(path.getTotalLength() / 2).x,
            startX: path.getPointAtLength(0).x,
          };
        });
        Reflect.set(root, "__curtainMotionSample", {
          paths,
          morphCount: animations.filter((animation) => animation instanceof CSSTransition && animation.transitionProperty === "d").length,
        });
      });
      observer.observe(root, { attributes: true, attributeFilter: ["data-state"] });
    });
    releaseImage();
    await page.waitForFunction(() => Boolean(Reflect.get(document.querySelector("[data-profile-avatar]")!, "__curtainMotionSample")), undefined, { timeout: 10_000 });
    const sample = await avatar.evaluate((root) => Reflect.get(root, "__curtainMotionSample")) as {
      morphCount: number;
      paths: Array<{ coordinates: number[]; middleX: number; startX: number }>;
    };
    assert.equal(sample.morphCount, 4, "both masks and both ink edges must interpolate");
    const [leftEdge, rightEdge, leftMask, rightMask] = sample.paths;
    assert.ok(leftEdge!.coordinates[2]! < 61 && leftEdge!.coordinates[2]! > 18, "left edge must be between closed and open shapes");
    assert.ok(rightEdge!.coordinates[2]! > 59 && rightEdge!.coordinates[2]! < 102, "right edge must be between closed and open shapes");
    assert.ok(leftEdge!.middleX < leftEdge!.startX - 5 && rightEdge!.middleX > rightEdge!.startX + 5);
    assert.deepEqual(leftMask!.coordinates.slice(0, 8), leftEdge!.coordinates, "left artwork must follow its ink edge");
    assert.deepEqual(rightMask!.coordinates.slice(0, 8), rightEdge!.coordinates, "right artwork must follow its ink edge");
    await avatar.evaluate((root) => {
      for (const animation of root.getAnimations({ subtree: true })) animation.finish();
      Reflect.deleteProperty(root, "__curtainMotionSample");
    });
    // Await the rendered transition result, not a wall-clock sleep: busy CI may
    // delay animation frames even after Vue has set the ready class.
    await page.waitForFunction(() => {
      const left = document.querySelector(".curtain-left");
      const right = document.querySelector(".curtain-right");
      return left && right
        && new DOMMatrixReadOnly(getComputedStyle(left).transform).m41 < -50
        && new DOMMatrixReadOnly(getComputedStyle(right).transform).m41 > 50;
    }, undefined, { timeout: 3_000 });
    assert.equal(await avatar.getAttribute("data-state"), "ready");
    const offsets = await page.evaluate(() => [".curtain-left", ".curtain-right"].map((selector) => new DOMMatrixReadOnly(getComputedStyle(document.querySelector(selector)!).transform).m41));
    assert.ok(offsets[0]! < -50 && offsets[1]! > 50, "left and right curtains must move in opposite directions and uncover the photo");
    assert.equal(await page.locator(".eye").first().evaluate((eye) => getComputedStyle(eye).animationName), "none");
    assert.equal(await ssrImage.evaluate((img: HTMLImageElement) => img.naturalWidth), 120);
    assert.equal(await page.locator(".profile-avatar .fallback").count(), 0);
    assert.deepEqual(errors, []);
  } finally {
    releaseImage();
    releaseScripts = true;
    for (const release of scripts) release();
    await browser.close();
  }
});

test("home avatar fits its frame without overlapping profile details on desktop and mobile", { skip: !baseUrl, timeout: 60_000 }, async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    for (const viewport of [{ width: 1240, height: 900 }, { width: 390, height: 844 }]) {
      const page = await browser.newPage({ viewport });
      await page.route("**/*", async (route) => {
        if (new URL(route.request().url()).hostname === "external-content.duckduckgo.com") {
          await route.fulfill({ contentType: "image/svg+xml", body: svg });
        } else {
          await route.continue();
        }
      });
      await page.goto(baseUrl!, { waitUntil: "networkidle" });
      await page.waitForFunction(() => document.querySelector("[data-profile-avatar]")?.getAttribute("data-state") === "ready");
      const bounds = await page.evaluate(() => {
        const frame = document.querySelector(".face")!;
        const avatar = document.querySelector(".profile-avatar")!;
        const details = document.querySelector(".who")!;
        const f = frame.getBoundingClientRect();
        const a = avatar.getBoundingClientRect();
        const d = details.getBoundingClientRect();
        return {
          frame: { x: f.x, y: f.y, right: f.right, bottom: f.bottom, clientWidth: frame.clientWidth, clientHeight: frame.clientHeight },
          avatar: { x: a.x, y: a.y, right: a.right, bottom: a.bottom, width: a.width, height: a.height },
          details: { x: d.x, y: d.y, right: d.right, bottom: d.bottom },
        };
      });
      assert.ok(bounds.avatar.x >= bounds.frame.x && bounds.avatar.y >= bounds.frame.y, `${viewport.width}px avatar starts inside its frame`);
      assert.ok(bounds.avatar.right <= bounds.frame.right && bounds.avatar.bottom <= bounds.frame.bottom, `${viewport.width}px avatar ends inside its frame`);
      assert.ok(Math.abs(bounds.avatar.width - bounds.frame.clientWidth) <= 1, `${viewport.width}px avatar fills frame width`);
      assert.ok(Math.abs(bounds.avatar.height - bounds.frame.clientHeight) <= 1, `${viewport.width}px avatar fills frame height`);
      const overlapsDetails = bounds.avatar.x < bounds.details.right && bounds.avatar.right > bounds.details.x && bounds.avatar.y < bounds.details.bottom && bounds.avatar.bottom > bounds.details.y;
      assert.equal(overlapsDetails, false, `${viewport.width}px avatar does not overlap profile details`);
      await page.close();
    }
  } finally {
    await browser.close();
  }
});

test("native avatar remains uncovered without JavaScript", { skip: !baseUrl, timeout: 60_000 }, async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === "external-content.duckduckgo.com") await route.fulfill({ contentType: "image/svg+xml", body: svg });
    else if (url.origin !== new URL(baseUrl!).origin) await route.abort();
    else await route.continue();
  });
  try {
    await page.goto(baseUrl!, { waitUntil: "networkidle" });
    const image = page.locator(".profile-avatar img");
    await page.waitForFunction(() => (document.querySelector(".profile-avatar img") as HTMLImageElement | null)?.naturalWidth === 120);
    assert.equal(await image.getAttribute("alt"), "Photo of Gökay");
    assert.equal(await image.evaluate((img: HTMLImageElement) => getComputedStyle(img).visibility), "visible");
    const avatar = page.locator("[data-profile-avatar]");
    assert.equal(await avatar.evaluate((item) => getComputedStyle(item).overflow), "hidden");
    assert.equal(await image.evaluate((img) => getComputedStyle(img).position), "absolute");
    assert.equal(await page.locator(".curtains").evaluate((item) => getComputedStyle(item).display), "none");
  } finally { await browser.close(); }
});

test("avatar failure settles to a static accessible fallback", { skip: !baseUrl, timeout: 60_000 }, async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const errors = captureErrors(page);
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === "external-content.duckduckgo.com") await route.abort();
    else if (url.origin !== new URL(baseUrl!).origin) await route.abort();
    else await route.continue();
  });
  try {
    await page.goto(baseUrl!, { waitUntil: "networkidle" });
    const avatar = page.locator(".profile-avatar");
    await page.waitForFunction(() => document.querySelector(".profile-avatar")?.getAttribute("data-state") === "error");
    assert.equal(await page.getByRole("img", { name: "Photo of Gökay unavailable" }).count(), 1);
    assert.equal(await avatar.locator("img").evaluate((img: HTMLImageElement) => getComputedStyle(img).visibility), "hidden");
    assert.equal(await page.locator(".eye").first().evaluate((eye) => getComputedStyle(eye).animationName), "none");
    assert.equal(await page.locator(".fallback svg").count(), 1, "failure keeps a static sketch instead of an endless loading animation");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("an image completed before hydration remains behind curtains and reveals through them", { skip: !baseUrl, timeout: 60_000 }, async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const errors = captureErrors(page);
  const scripts: Array<() => void> = [];
  let releaseScripts = false;
  const origin = new URL(baseUrl!).origin;
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (!releaseScripts && url.origin === origin && url.pathname.startsWith("/_nuxt/") && request.resourceType() === "script") {
      await new Promise<void>((resolve) => scripts.push(resolve));
      await route.continue();
    } else if (url.hostname === "external-content.duckduckgo.com") await route.fulfill({ contentType: "image/svg+xml", body: svg });
    else if (url.origin !== origin) await route.abort();
    else await route.continue();
  });
  try {
    await page.goto(baseUrl!, { waitUntil: "commit" });
    const avatar = page.locator("[data-profile-avatar]");
    const photo = avatar.locator("img");
    await photo.waitFor();
    await page.waitForFunction(() => {
      const img = document.querySelector(".avatar-photo") as HTMLImageElement | null;
      return img?.complete && img.naturalWidth === 120;
    });
    assert.ok(scripts.length > 0);
    assert.equal(await avatar.getAttribute("data-state"), "pending", "Vue must not have mounted yet");
    const imageZ = await photo.evaluate((img) => Number(getComputedStyle(img).zIndex));
    const curtainsZ = await avatar.locator(".curtains").evaluate((panels) => Number(getComputedStyle(panels).zIndex));
    assert.ok(imageZ < curtainsZ, "completed photo remains occluded by curtains before hydration");
    const curtainBackings = await avatar.locator(".curtain-backing").evaluateAll((rects) => rects.map((rect) => {
      const bounds = rect.getBoundingClientRect();
      return { fill: getComputedStyle(rect).fill, width: bounds.width, height: bounds.height };
    }));
    assert.deepEqual(curtainBackings.map(({ fill }) => fill), ["rgb(184, 91, 86)", "rgb(181, 102, 96)"]);
    const avatarWidth = await avatar.evaluate((root) => root.getBoundingClientRect().width);
    for (const backing of curtainBackings) {
      assert.ok(Math.abs(backing.width - avatarWidth * 63 / 120) < 0.1, "curtain width scales with its responsive avatar frame");
      assert.ok(Math.abs(backing.height - avatarWidth * 124 / 120) < 0.1, "curtain height scales with its responsive avatar frame");
    }
    const imageStyle = await photo.evaluate((img) => {
      const style = getComputedStyle(img);
      return { borderWidth: style.borderWidth, borderImage: style.borderImageSource, padding: style.padding, width: img.getBoundingClientRect().width, height: img.getBoundingClientRect().height };
    });
    assert.deepEqual(imageStyle, { borderWidth: "0px", borderImage: "none", padding: "0px", width: 110, height: 110 });
    const originalImage = await photo.elementHandle();
    releaseScripts = true;
    for (const release of scripts.splice(0)) release();
    await page.waitForFunction(() => document.querySelector("[data-profile-avatar]")?.getAttribute("data-state") === "ready");
    await page.waitForFunction(() => {
      const left = document.querySelector(".curtain-left");
      const right = document.querySelector(".curtain-right");
      return left && right
        && new DOMMatrixReadOnly(getComputedStyle(left).transform).m41 < -50
        && new DOMMatrixReadOnly(getComputedStyle(right).transform).m41 > 50;
    }, undefined, { timeout: 3_000 });
    assert.equal(await originalImage!.evaluate((img) => document.querySelector(".avatar-photo") === img), true);
    assert.deepEqual(errors, []);
  } finally {
    releaseScripts = true;
    for (const release of scripts) release();
    await browser.close();
  }
});

test("reduced motion skips blinking and opens immediately on success", { skip: !baseUrl, timeout: 60_000 }, async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ reducedMotion: "reduce" });
  const errors = captureErrors(page);
  let releaseImage!: () => void;
  const imageGate = new Promise<void>((resolve) => { releaseImage = resolve; });
  const origin = new URL(baseUrl!).origin;
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === "external-content.duckduckgo.com") {
      await imageGate;
      await route.fulfill({ contentType: "image/svg+xml", body: svg });
    } else if (url.origin !== origin) await route.abort();
    else await route.continue();
  });
  try {
    await page.goto(baseUrl!, { waitUntil: "commit" });
    await page.locator('[data-profile-avatar][data-state="loading"]').waitFor();
    assert.equal(await page.locator(".eye").first().evaluate((eye) => getComputedStyle(eye).animationName), "none");
    assert.equal(await page.locator(".curtain-left").evaluate((item) => getComputedStyle(item).transitionDuration), "0s");
    assert.equal(await page.locator(".curtain-morph").first().evaluate((item) => getComputedStyle(item).transitionDuration), "0s");
    releaseImage();
    await page.locator('[data-profile-avatar][data-state="ready"]').waitFor();
    const offsets = await page.evaluate(() => [".curtain-left", ".curtain-right"].map((selector) => new DOMMatrixReadOnly(getComputedStyle(document.querySelector(selector)!).transform).m41));
    assert.ok(offsets[0]! < -50 && offsets[1]! > 50);
    assert.deepEqual(errors, []);
  } finally {
    releaseImage();
    await browser.close();
  }
});
