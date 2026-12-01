import assert from "node:assert/strict";
import test from "node:test";
import { chromium, type Page } from "playwright";

const baseUrl = process.env.BASE_URL;
type ClockElement = HTMLTimeElement & { __profileClockStop?: () => void };

const waitForHydration = (page: Page) => page.waitForFunction(() => {
  // Nuxt's async entry may finish after window.load. Do not click an unhydrated
  // link: that performs a full navigation instead of exercising SPA disposal.
  const root = document.querySelector("#__nuxt") as (HTMLElement & {
    __vue_app__?: { $nuxt?: { isHydrating: boolean } };
  }) | null;
  return root?.__vue_app__?.$nuxt?.isHydrating === false;
}, undefined, { timeout: 15_000 });

test("profile clock ticks before app chunks, survives hydration, and starts on SPA entry", { skip: !baseUrl, timeout: 60_000 }, async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const appRequests: Array<() => void> = [];
  const avatarRequests: Array<() => void> = [];
  let releaseAppChunks = false;
  let releaseAvatar = false;
  let avatarCompleted = false;
  let documentRequests = 0;
  const hydrationErrors: string[] = [];
  page.on("console", (message) => {
    if (/hydration|mismatch/i.test(message.text())) hydrationErrors.push(`${message.type()}: ${message.text()}`);
  });
  page.on("pageerror", (error) => hydrationErrors.push(`pageerror: ${error.message}`));
  const origin = new URL(baseUrl!).origin;
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.resourceType() === "document") documentRequests += 1;
    if (url.origin === origin && url.pathname.startsWith("/_nuxt/") && request.resourceType() === "script" && !releaseAppChunks) {
      await new Promise<void>((resolve) => appRequests.push(resolve));
      await route.continue();
    } else if (request.resourceType() === "image") {
      avatarRequests.push(() => {});
      if (!releaseAvatar) await new Promise<void>((resolve) => avatarRequests[avatarRequests.length - 1] = resolve);
      await route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"/>' });
      avatarCompleted = true;
    } else if (url.origin !== origin) {
      await route.abort();
    } else {
      await route.continue();
    }
  });
  try {
    await page.goto(baseUrl!, { waitUntil: "commit" });
    const clock = page.locator("p").filter({ hasText: "⏲️" }).first();
    await clock.waitFor();
    const serverTime = await clock.evaluate((node) => {
      const time = node.querySelector("time");
      return { text: node.textContent, dateTime: time?.getAttribute("datetime"), zone: time?.getAttribute("data-profile-clock") };
    });
    if (serverTime.dateTime) assert.ok(Number.isFinite(Date.parse(serverTime.dateTime)), "SSR datetime must be valid");
    assert.ok(appRequests.length > 0, "Nuxt script requests must be intercepted and held");
    assert.equal(avatarRequests.length, 0, "avatar must not load before the script gate is released");

    const clockText = () => page.locator("p").filter({ hasText: "⏲️" }).first().textContent();
    await page.waitForFunction((previous) => [...document.querySelectorAll("p")].find((node) => node.textContent?.includes("⏲️"))?.textContent !== previous, serverTime.text, { timeout: 5_000 });
    const firstAdvance = await clockText();
    await page.waitForFunction((previous) => [...document.querySelectorAll("p")].find((node) => node.textContent?.includes("⏲️"))?.textContent !== previous, firstAdvance, { timeout: 5_000 });
    const beforeHydration = await clock.evaluate((node) => ({ text: node.textContent, dateTime: node.querySelector("time")?.getAttribute("datetime"), zone: node.querySelector("time")?.getAttribute("data-profile-clock") }));
    if (beforeHydration.dateTime) assert.ok(Number.isFinite(Date.parse(beforeHydration.dateTime)));
    const expectedClocks = await clock.evaluate((node) => [0, -1_000, 1_000].map((delta) => {
      const parts = new Intl.DateTimeFormat("en-GB", { timeZone: node.querySelector("time")?.getAttribute("data-profile-clock") || "UTC", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23", timeZoneName: "shortOffset" }).formatToParts(new Date(Date.now() + delta));
      const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
      return `${values.hour}:${values.minute}:${values.second} (${values.timeZoneName === "GMT" ? "GMT+0" : values.timeZoneName})`;
    }));
    assert.ok(expectedClocks.some((expected) => beforeHydration.text?.includes(expected)), "held-script ticks must show configured-zone wall time");
    if (beforeHydration.dateTime && serverTime.dateTime) assert.ok(Date.parse(beforeHydration.dateTime) >= Date.parse(serverTime.dateTime));

    const avatarStarted = page.waitForRequest((request) => request.resourceType() === "image", { timeout: 15_000 });
    releaseAppChunks = true;
    for (const release of appRequests.splice(0)) release();
    await avatarStarted;
    await waitForHydration(page);
    await page.waitForTimeout(1_500);
    const afterHydration = await clock.evaluate((node) => ({ text: node.textContent, dateTime: node.querySelector("time")?.getAttribute("datetime") }));
    assert.ok(afterHydration.dateTime && Number.isFinite(Date.parse(afterHydration.dateTime)));
    assert.ok(beforeHydration.dateTime && Date.parse(afterHydration.dateTime) >= Date.parse(beforeHydration.dateTime));
    assert.notEqual(afterHydration.text, beforeHydration.text);
    assert.equal(avatarCompleted, false, "avatar remains pending until explicitly released");
    assert.deepEqual(hydrationErrors, [], hydrationErrors.join("\n"));
    releaseAvatar = true;
    for (const release of avatarRequests.splice(0)) release();

    // A direct non-home entry has no inline profile-clock bootstrap.
    await page.goto(new URL("/projects", baseUrl).toString());
    await waitForHydration(page);
    const beforeSpaNavigation = documentRequests;
    assert.equal(await page.locator("time[data-profile-clock]").count(), 0);
    await page.locator('a[href="/"]').first().click();
    const spaClock = page.locator("time[data-profile-clock]");
    await spaClock.waitFor();
    await page.waitForFunction(() => Boolean((document.querySelector("time[data-profile-clock]") as ClockElement | null)?.__profileClockStop));
    assert.equal(documentRequests, beforeSpaNavigation, "home entry must be an SPA navigation");
    const oldElement = await spaClock.elementHandle();
    assert.ok(oldElement);
    const spaInitial = await spaClock.textContent();
    await page.waitForFunction((previous) => document.querySelector("time[data-profile-clock]")?.textContent !== previous, spaInitial, { timeout: 2_500 });
    await page.getByRole("link", { name: "Projects" }).click();
    await page.waitForURL(new URL("/projects", baseUrl!).toString());
    await page.getByRole("heading", { name: "Projects & Experiments" }).waitFor({ state: "visible", timeout: 10_000 });
    assert.equal(documentRequests, beforeSpaNavigation, "leaving home must not reload the document");
    await page.waitForFunction((element) => !element.isConnected, oldElement, { timeout: 5_000 });
    await page.waitForFunction((element) => !(element as ClockElement).__profileClockStop, oldElement, { timeout: 5_000 });
    assert.equal(await oldElement.evaluate((element) => Boolean((element as ClockElement).__profileClockStop)), false);
    const stoppedText = await oldElement.textContent();
    await page.waitForTimeout(1_200);
    assert.equal(await oldElement.textContent(), stoppedText, "leaving the page stops the detached clock");
    await page.locator('a[href="/"]').first().click();
    const remounted = page.locator("time[data-profile-clock]");
    await remounted.waitFor();
    const remountText = await remounted.textContent();
    await page.waitForFunction((previous) => document.querySelector("time[data-profile-clock]")?.textContent !== previous, remountText, { timeout: 2_500 });
    assert.equal(documentRequests, beforeSpaNavigation, "remount must also use the existing document");
    assert.deepEqual(hydrationErrors, [], hydrationErrors.join("\n"));
  } finally {
    releaseAppChunks = true;
    releaseAvatar = true;
    for (const release of [...appRequests, ...avatarRequests]) release();
    await browser.close();
  }
});
