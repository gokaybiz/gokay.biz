import assert from "node:assert/strict";
import test from "node:test";
import { chromium, type Page } from "playwright";

const baseUrl = process.env.BASE_URL;
type ClockElement = HTMLTimeElement & { __profileClockStop?: () => void };
const waitForHydration = (page: Page) => page.waitForFunction(() => {
  const root = document.querySelector("#__nuxt") as (HTMLElement & { __vue_app__?: { $nuxt?: { isHydrating: boolean } } }) | null;
  return root?.__vue_app__?.$nuxt?.isHydrating === false;
}, undefined, { timeout: 15_000 });

test("header clock ticks before hydration and remains live across SPA routes", { skip: !baseUrl, timeout: 60_000 }, async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const appRequests: Array<() => void> = [];
  let releaseAppChunks = false;
  let documentRequests = 0;
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (/hydration|mismatch/i.test(message.text())) errors.push(message.text()); });
  const origin = new URL(baseUrl!).origin;
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.resourceType() === "document") documentRequests += 1;
    if (url.origin === origin && url.pathname.startsWith("/_nuxt/") && request.resourceType() === "script" && !releaseAppChunks) {
      await new Promise<void>((resolve) => appRequests.push(resolve));
      await route.continue();
    } else if (url.origin !== origin) await route.abort();
    else await route.continue();
  });
  try {
    await page.goto(baseUrl!, { waitUntil: "commit" });
    const clock = page.locator(".status .clock time[data-profile-clock]");
    await clock.waitFor();
    const serverTime = await clock.evaluate((node) => ({
      text: node.textContent,
      dateTime: node.getAttribute("datetime"),
      zone: node.getAttribute("data-profile-clock"),
    }));
    assert.ok(serverTime.dateTime && Number.isFinite(Date.parse(serverTime.dateTime)), "SSR datetime must be valid");
    assert.ok(appRequests.length > 0, "Nuxt script requests must be held before hydration");
    const nextClockText = (previous: string | null) => page.waitForFunction((value) => {
      return document.querySelector(".status .clock time[data-profile-clock]")?.textContent !== value;
    }, previous, { timeout: 5_000 });
    await nextClockText(serverTime.text);
    const afterTick = await clock.evaluate((node) => ({ text: node.textContent, dateTime: node.getAttribute("datetime"), zone: node.getAttribute("data-profile-clock") }));
    assert.ok(afterTick.dateTime && Number.isFinite(Date.parse(afterTick.dateTime)));
    assert.ok(afterTick.zone);
    const expected = await clock.evaluate((node) => new Intl.DateTimeFormat("en-GB", {
      timeZone: node.getAttribute("data-profile-clock") || "UTC", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    }).format(new Date()));
    assert.ok(afterTick.text?.includes(expected), "pre-hydration clock displays configured-zone wall time");

    releaseAppChunks = true;
    for (const release of appRequests.splice(0)) release();
    await waitForHydration(page);
    assert.equal(await page.locator(".status .clock time[data-profile-clock]").count(), 1);
    await page.locator('a[href="/projects"]').first().click();
    await page.getByRole("heading", { name: "Projects & experiments" }).waitFor({ state: "visible" });
    const navigationClock = page.locator(".status .clock time[data-profile-clock]");
    const before = await navigationClock.textContent();
    await nextClockText(before);
    assert.equal(await page.locator(".status .clock time[data-profile-clock]").count(), 1, "one shared header clock remains on the destination");
    assert.equal(documentRequests, 1, "navigation stays in the SPA");
    assert.deepEqual(errors, []);
  } finally {
    releaseAppChunks = true;
    for (const release of appRequests) release();
    await browser.close();
  }
});
