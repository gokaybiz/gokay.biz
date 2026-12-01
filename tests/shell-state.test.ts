import assert from "node:assert/strict";
import test from "node:test";
import { createThemeBrowser } from "../app/lib/shell/browser";
import { createShellState, transitionShellState } from "../app/lib/shell/state";

test("shell transitions keep navbar and theme intents in one immutable state", () => {
  const initial = createShellState();
  const hidden = transitionShellState(initial, { type: "navbar/visibility", hidden: false });
  const selected = transitionShellState(hidden, { type: "theme/selected", theme: "dark" });
  assert.deepEqual(initial, { navbarHidden: true, theme: null });
  assert.deepEqual(selected, { navbarHidden: false, theme: "dark" });
  assert.notEqual(createShellState(), selected);
});

test("browser theme command applies synchronously and safely reports denied storage", () => {
  let dark = false;
  const root = { classList: { contains: () => dark, toggle: (_name: string, value: boolean) => { dark = value; } } };
  const browser = createThemeBrowser(() => ({ documentElement: root as unknown as HTMLElement }), () => {
    throw new Error("storage denied");
  });
  assert.equal(browser.readTheme(), "light");
  browser.applyTheme("dark");
  assert.equal(dark, true);
  assert.equal(browser.persistTheme("dark"), false);
});

test("theme persistence uses the existing key and unavailable browser ports are safe", () => {
  const writes: [string, string][] = [];
  const browser = createThemeBrowser(() => undefined, () => ({
    getItem: () => null,
    setItem: (key, value) => { writes.push([key, value]); },
  }));
  assert.equal(browser.readTheme(), null);
  browser.applyTheme("dark");
  assert.equal(browser.persistTheme("dark"), true);
  assert.deepEqual(writes, [["themeStyle", "dark"]]);
  assert.equal(createThemeBrowser(() => undefined, () => undefined).persistTheme("light"), false);
});
