import assert from "node:assert/strict";
import test from "node:test";
import { chromium, type Request } from "playwright";

const baseURL = process.env.BASE_URL ?? "http://127.0.0.1:3000";
const avatarURL = process.env.NUXT_PUBLIC_AVATAR_URL || "https://github.com/gokaybiz.png";
const isAvatar = (request: Request): boolean => {
  const url = new URL(request.url());
  return request.resourceType() === "image" && (url.href === avatarURL || url.searchParams.get("u") === avatarURL);
};

test("the mounted profile clock advances twice with its avatar still pending", async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => {
    if (["warning", "error"].includes(m.type()) && /hydrat.*mismatch/i.test(m.text())) errors.push(m.text());
  });

  const origin = new URL(baseURL).origin;
  await page.route("**/*", route => {
    // Deliberately leave this image in flight until the page closes. Aborting here wouldn't test a slow avatar.
    if (isAvatar(route.request())) return;
    return new URL(route.request().url()).origin === origin ? route.continue() : route.abort();
  });
  await Promise.all([
    page.waitForRequest(isAvatar, { timeout: 15_000 }),
    page.goto(baseURL, { waitUntil: "commit" }),
  ]);

  const clock = page.locator("p").filter({ hasText: "⏲️" });
  const timePattern = /\d{2}:\d{2}:\d{2}/;
  for (let tick = 0; tick < 2; tick++) {
    const previous = (await clock.innerText()).match(timePattern)?.[0];
    assert.ok(previous, "clock should display a time");
    await clock.filter({ hasText: timePattern, hasNotText: previous }).waitFor({ timeout: 4_000 });
  }
  assert.deepEqual(errors, []);
});
