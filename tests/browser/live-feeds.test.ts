import assert from "node:assert/strict";
import test from "node:test";
import { chromium, type Page, type Route } from "playwright";

const base = process.env.BASE_URL?.replace(/\/$/, "");
const options = { skip: !base, timeout: 60_000 };
const songs = (name?: string) => ({
  recentTracks: name ? [{ name, artist: { name: "Artist" }, date: { uts: "1700000000" }, url: "", image: [] }] : [],
  frequentRecent: [], topMonthly: [],
});
const image = (id: string) => ({ photo_url: `https://img.vsco.co/${id}.jpg`, date: 1700000000000 });
const unavailable = { "X-Feed-Status": "unavailable" };

async function withPage(run: (page: Page) => Promise<void>) {
  const browser = await chromium.launch();
  try {
    // Netlify functions stay at the origin root even for a generated subpath.
    const page = await browser.newPage({ baseURL: base, viewport: { width: 390, height: 844 } });
    const errors: string[] = [];
    page.setDefaultTimeout(10_000);
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => { if (/hydration.*mismatch/i.test(message.text())) errors.push(message.text()); });
    await page.route("**/*", route => new URL(route.request().url()).origin === new URL(base!).origin
      ? route.continue() : route.abort());
    await run(page);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}

const visit = (page: Page, path: string) => page.locator(`.menu a[href="${new URL(base! + path).pathname}"]`).click();
const refresh = (page: Page, feed: string) => page.getByRole("button", { name: `Refresh ${feed}` });

test("refresh buttons stay clear of the theme cord throughout its sticky travel", options, () => withPage(async page => {
  await page.route("/api/songs", route => route.fulfill({ json: songs("First") }));
  await page.route("/api/photos", route => route.fulfill({ json: [] }));
  for (const path of ["/photos", "/songs", "/"]) {
    await page.goto(`${base}${path}`);
    const button = page.locator(".feed-refresh:enabled");
    await button.waitFor();
    await page.evaluate(async () => { await document.fonts.ready; });
    for (const width of [1320, 896, 721, 720, 491, 441, 440, 390, 385, 351, 320]) {
      await page.setViewportSize({ width, height: 550 });
      const clearance = await button.evaluate(element => {
        // The track covers every knob position, including the pull animation.
        const track = document.querySelector(".theme-cord-track")!.getBoundingClientRect();
        const rect = element.getBoundingClientRect();
        return Math.max(track.left - rect.right, rect.top - track.bottom);
      });
      assert.ok(clearance >= 8, `${path} at ${width}px: only ${clearance}px clear of the cord`);
    }
  }
}));

test("Home and Songs share a request, keep usable results on refresh, and revalidate on a stale visit", options, () => withPage(async page => {
  let requests = 0;
  let reply = (route: Route) => route.fulfill({ json: songs("First") });
  await page.route("/api/songs", route => { requests++; return reply(route); });
  await page.goto(`${base}/`);
  await page.locator(".played strong", { hasText: "First" }).waitFor();
  await visit(page, "/songs");
  const recent = page.locator(".tracklist tbody strong").first();
  assert.equal(await recent.textContent(), "First");
  assert.equal(requests, 1);

  const held = Promise.withResolvers<Route>();
  reply = async route => held.resolve(route);
  const button = refresh(page, "songs");
  await button.click();
  const request = await held.promise;
  assert.ok(await button.isDisabled());
  assert.equal(await recent.textContent(), "First");
  assert.equal(await page.locator(".loading-rows").count(), 0);
  await visit(page, "/");
  await page.locator(".played strong").waitFor();
  assert.equal(requests, 2, "route hand-off must not cancel and restart a shared refresh");
  await request.fulfill({ json: songs("Second") });
  await page.locator(".played strong", { hasText: "Second" }).waitFor();

  reply = route => route.fulfill({ headers: unavailable, json: songs() });
  await button.click();
  await page.locator(".played-state", { hasText: "refresh" }).waitFor();
  assert.equal(await page.locator(".played strong").textContent(), "Second");
  reply = route => route.fulfill({ json: songs("Third") });
  await button.click();
  await page.locator(".played strong", { hasText: "Third" }).waitFor();
  await visit(page, "/songs");
  assert.equal(await recent.textContent(), "Third");
  assert.equal(requests, 4);

  await page.clock.setFixedTime(new Date(Date.now() + 120_000));
  const stale = Promise.withResolvers<Route>();
  reply = async route => stale.resolve(route);
  await visit(page, "/");
  const revalidation = await stale.promise;
  assert.equal(await page.locator(".played strong").textContent(), "Third");
  await revalidation.fulfill({ json: songs() });
  await page.getByText("No recent track is available.").waitFor();
  assert.equal(requests, 5);
}));

test("transient image failures recover in place without reloading the gallery", options, () => withPage(async page => {
  let requests = 0;
  let failedImageRequests = 0;
  let reply = (route: Route) => route.fulfill({ json: [image("a"), image("b")] });
  await page.route("/api/photos", route => { requests++; return reply(route); });
  const png = await (await page.request.get(`${base}/icon.png`)).body();
  await page.route("https://img.vsco.co/*", route => {
    if (route.request().url() === image("b").photo_url && ++failedImageRequests <= 2) {
      return route.fulfill({
        status: 403, contentType: "text/html", body: "Not an image",
        headers: { "Cross-Origin-Resource-Policy": "same-origin", "Cache-Control": "no-store" },
      });
    }
    return route.fulfill({ contentType: "image/png", body: png });
  });
  await page.goto(`${base}/photos`);
  const first = await page.locator(".frame").first().locator("img").elementHandle();
  const recovered = page.locator(".frame").nth(1);
  await page.locator(".frame:enabled").nth(1).waitFor();
  assert.ok(await recovered.locator("img").evaluate(img => img instanceof HTMLImageElement && img.naturalWidth > 0));
  assert.equal(await recovered.locator("img").getAttribute("src"), image("b").photo_url);
  assert.equal(failedImageRequests, 3);
  assert.equal(requests, 1);
  assert.ok(await first!.evaluate(node => node === document.querySelector(".frame img")));
  const button = refresh(page, "photos");
  reply = route => route.fulfill({ json: [image("c"), image("a"), image("b"), image("a")] });
  await button.click();
  await page.locator(".frame:enabled").nth(2).waitFor();
  assert.equal(await page.locator(".frame").count(), 3);
  assert.equal(await page.locator(".exposures").textContent(), "03 frames");
  assert.equal(failedImageRequests, 3);
  assert.ok(await first!.evaluate(node => node === document.querySelectorAll(".frame img")[1]));
  reply = route => route.fulfill({ headers: unavailable, json: [] });
  await button.click();
  await page.locator(".feed-error").waitFor();
  assert.equal(await page.locator(".frame:enabled").count(), 3);

  const held = Promise.withResolvers<Route>();
  reply = async route => held.resolve(route);
  await button.click();
  const request = await held.promise;
  await page.locator(".frame").first().click();
  await page.getByRole("dialog").waitFor();
  assert.equal(await page.evaluate(() => document.body.style.overflow), "hidden");
  await request.fulfill({ json: [image("b")] });
  await page.getByRole("dialog").waitFor({ state: "detached" });
  assert.equal(await page.evaluate(() => document.body.style.overflow), "");
  await visit(page, "/about");
  await page.locator(".about-layout").waitFor();
  await visit(page, "/photos");
  await page.locator(".frame:enabled").waitFor();
  assert.equal(requests, 4);
  reply = route => route.fulfill({ json: [] });
  await button.click();
  await page.getByText("No photos found.").waitFor();
  assert.equal(await page.locator(".frame").count(), 0);
  reply = route => route.fulfill({ headers: unavailable, json: [] });
  await button.click();
  await page.locator(".feed-error").waitFor();
  assert.equal(await page.locator(".empty-state").count(), 0);
}));

test("a saved VSCO list seeds a cold gallery but never replaces a live result", options, () => withPage(async page => {
  const saved = { headers: { "X-Feed-Status": "stale" }, json: [image("saved")] };
  let reply: (route: Route) => Promise<void> = route => route.fulfill(saved);
  await page.route("/api/photos", route => reply(route));
  const png = await (await page.request.get(`${base}/icon.png`)).body();
  const attempts = new Map<string, number>();
  await page.route("https://img.vsco.co/*", route => {
    const url = route.request().url();
    const count = (attempts.get(url) ?? 0) + 1;
    attempts.set(url, count);
    return count <= 3 ? route.fulfill({ status: 403 }) : route.fulfill({ contentType: "image/png", body: png });
  });
  await page.goto(`${base}/photos`);
  const notice = page.getByText(/saved VSCO list/);
  const button = refresh(page, "photos");
  await notice.waitFor();
  await page.getByRole("button", { name: "Photo 1 unavailable" }).waitFor();
  assert.equal(attempts.get(image("saved").photo_url), 3, "stop after two automatic retries");
  await button.click();
  await page.locator(".frame:enabled").waitFor();
  assert.equal(await page.locator(".frame img").getAttribute("src"), image("saved").photo_url);
  assert.equal(attempts.get(image("saved").photo_url), 4);

  reply = route => route.fulfill({ json: [image("live")] });
  await button.click();
  await notice.waitFor({ state: "detached" });
  await page.getByRole("button", { name: "Photo 1 unavailable" }).waitFor();
  assert.equal(await page.locator(".frame img").getAttribute("src"), image("live").photo_url);
  reply = route => route.fulfill(saved);
  await button.click();
  await page.locator(".feed-error").waitFor();
  await page.locator(".frame:enabled").click();
  assert.equal(attempts.get(image("live").photo_url), 4, "retry the current image even if the list refresh failed");
  const preview = page.getByRole("dialog");
  assert.equal(await preview.locator("img").getAttribute("src"), image("live").photo_url);
  await page.keyboard.press("Escape");
  reply = route => route.fulfill({ json: [] });
  await button.click();
  await page.getByText("No photos found.").waitFor();
  reply = route => route.fulfill(saved);
  await button.click();
  await page.locator(".feed-error").waitFor();
  assert.equal(await page.locator(".frame").count(), 0, "don't resurrect photos after a live empty list");
}));

test("leaving the last feed consumer aborts the request; an initial failure is retryable", options, () => withPage(async page => {
  const held = Promise.withResolvers<Route>();
  let requests = 0;
  await page.route("/api/songs", route => {
    requests++;
    if (requests === 1) return held.resolve(route);
    if (requests === 2) return route.fulfill({ status: 503 });
    return route.fulfill({ json: songs("Recovered") });
  });
  await page.addInitScript(() => {
    const original = window.fetch;
    window.fetch = (input, init) => {
      if (String(input).endsWith("/api/songs")) init?.signal?.addEventListener("abort", () => {
        document.documentElement.dataset.feedAborted = "true";
      }, { once: true });
      return original(input, init);
    };
  });
  await page.goto(`${base}/songs`, { waitUntil: "domcontentloaded" });
  const request = await held.promise;
  await page.locator(".loading-rows").first().waitFor();
  await visit(page, "/about");
  await page.waitForFunction(() => document.documentElement.dataset.feedAborted === "true");
  await visit(page, "/songs");
  await page.locator(".feed-error").waitFor();
  await refresh(page, "songs").click();
  await page.getByText("Recovered", { exact: true }).waitFor();
  await request.fulfill({ json: songs("Obsolete") });
  assert.equal(await page.locator(".tracklist tbody strong").first().textContent(), "Recovered");
  assert.equal(requests, 3);
}));
