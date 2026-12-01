import assert from "node:assert/strict";
import test from "node:test";
import { chromium, devices, type Page } from "playwright";

const baseURL = process.env.BASE_URL ?? "http://127.0.0.1:3000";
const cord = (page: Page) => page.getByRole("button", { name: "Toggle dark mode" });
const openHome = async (page: Page) => {
    const origin = new URL(baseURL).origin;
    await page.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    await page.goto(baseURL, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => "__vue_app__" in (document.querySelector("#__nuxt") ?? {}));
};
const waitForPaint = (page: Page) => page.waitForFunction(() =>
    document.getAnimations().some(a => a instanceof CSSAnimation && a.animationName === "cord-theme-spread"),
    undefined, { timeout: 4_000 });
const waitForCleanup = (page: Page) => page.waitForFunction(() => {
    const root = document.documentElement;
    return !root.classList.contains("cord-theme-reveal") && !root.classList.contains("cord-theme-live")
        && !root.style.getPropertyValue("--cord-reveal-x") && !root.style.getPropertyValue("--cord-controls-shape");
}, undefined, { timeout: 4_000 });

test("keyboard pulls paint quick links ahead of the page, from the knob, in both directions", async t => {
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const page = await browser.newPage();
    await openHome(page);
    for (const expected of ["dark", "light"]) {
        const bounds = await cord(page).boundingBox();
        assert.ok(bounds);
        await cord(page).press("Enter");
        await waitForPaint(page);
        const paint = await page.evaluate(() => {
            const root = document.documentElement;
            const durations = Object.fromEntries(document.getAnimations().filter(a => a instanceof CSSAnimation)
                .map(a => [(a as CSSAnimation).animationName, Number(a.effect?.getComputedTiming().endTime)]));
            return {
                durations, mask: getComputedStyle(root, "::view-transition-old(root)").maskImage,
                x: Number.parseFloat(root.style.getPropertyValue("--cord-reveal-x")),
                y: Number.parseFloat(root.style.getPropertyValue("--cord-reveal-y")),
            };
        });
        assert.match(paint.mask, /radial-gradient.*radial-gradient/);
        assert.ok(paint.durations["cord-controls-first"] > 0 && paint.durations["cord-controls-first"] < paint.durations["cord-theme-spread"]);
        assert.ok(Math.abs(paint.x - (bounds.x + bounds.width / 2)) < 1);
        assert.ok(Math.abs(paint.y - (bounds.y + bounds.height / 2)) < 1);
        await waitForCleanup(page);
        assert.equal(await page.evaluate(() => localStorage.getItem("themeStyle")), expected);
    }
});

test("a second touch reaches the moving cord during paint; skipped snapshots don't retoggle", async t => {
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const page = await browser.newPage(devices["Pixel 5"]);
    const errors: string[] = [];
    page.on("pageerror", e => errors.push(e.message));
    await openHome(page);
    await page.locator('a[href="/blog"]').first().scrollIntoViewIfNeeded();
    const tapKnob = async () => {
        const b = await cord(page).boundingBox();
        assert.ok(b);
        await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
    };
    await tapKnob();
    await waitForPaint(page);
    assert.ok(await cord(page).evaluate(el => {
        const b = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
    }), "The snapshot must not intercept taps");
    await tapKnob();
    await waitForCleanup(page);
    assert.equal(await page.evaluate(() => localStorage.getItem("themeStyle")), "light");
    // Also cover two activations before Chromium even calls the update callback.
    await cord(page).evaluate(b => {
        if (!(b instanceof HTMLButtonElement)) throw new Error("Expected a native button");
        b.click(); b.click();
    });
    await waitForCleanup(page);
    assert.equal(await page.evaluate(() => document.documentElement.classList.contains("dark")), false);
    assert.deepEqual(errors, []);
});

test("links remain usable and navigation cleans up the reveal", async t => {
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const page = await browser.newPage();
    await openHome(page);
    await cord(page).click();
    await waitForPaint(page);
    await page.getByRole("link", { name: "About", exact: true }).click({ timeout: 3_000 });
    await page.waitForURL(url => url.pathname === "/about");
    await waitForCleanup(page);
    assert.equal(await page.evaluate(() => localStorage.getItem("themeStyle")), "dark");
});

test("reduced motion and unavailable or failing snapshot APIs toggle without an animation", async t => {
    const browser = await chromium.launch();
    t.after(() => browser.close());
    for (const mode of ["reduced", "unsupported", "throws"] as const) {
        const page = await browser.newPage({ reducedMotion: mode === "reduced" ? "reduce" : "no-preference" });
        await openHome(page);
        if (mode !== "reduced") {
            await page.evaluate(mode => {
                Object.defineProperty(document, "startViewTransition", {
                    value: mode === "unsupported" ? undefined : () => { throw new Error("snapshot unavailable"); },
                });
            }, mode);
        }
        // A listener registered after Vue's handler observes the state before click dispatch returns.
        await cord(page).evaluate(button => button.addEventListener("click", () => {
            button.setAttribute("data-end-of-click", JSON.stringify({
                dark: document.documentElement.classList.contains("dark"),
                active: document.documentElement.classList.contains("cord-theme-reveal"),
                saved: localStorage.getItem("themeStyle"),
            }));
        }, { once: true }));
        await cord(page).press("Space");
        assert.deepEqual(JSON.parse(await cord(page).getAttribute("data-end-of-click") ?? "null"), { dark: true, active: false, saved: "dark" });
        await waitForCleanup(page);
        await page.close();
    }
});
