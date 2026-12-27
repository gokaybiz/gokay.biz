import assert from "node:assert/strict";
import test from "node:test";
import { formatProfileTime, startProfileClock } from "../app/lib/profile/clock";

const makeClockFixture = () => {
  const zone = {
    textContent: "",
    classList: { contains: (name: string) => name === "clock-zone" },
  };
  const children: Array<{ textContent?: string } | string> = [];
  const attributes: Record<string, string> = {};
  const element = {
    dataset: { profileClock: "UTC", profileLocation: "Test" },
    isConnected: true,
    dateTime: "",
    nextElementSibling: zone,
    replaceChildren: (...nodes: Array<{ textContent?: string } | string>) => { children.splice(0, children.length, ...nodes); },
    setAttribute: (name: string, value: string) => { attributes[name] = value; },
    get textContent() { return children.map((node) => typeof node === "string" ? node : node.textContent ?? "").join(""); },
    getAttribute: (name: string) => attributes[name] ?? null,
  };
  const document = {
    createElement: (tag: string) => ({ tagName: tag.toUpperCase(), textContent: "", setAttribute: () => undefined }),
    createTextNode: (text: string) => text,
  };
  return { element, zone, document };
};

const installDocument = (value: object) => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", { configurable: true, value });
  return () => {
    if (previous) Object.defineProperty(globalThis, "document", previous);
    else Reflect.deleteProperty(globalThis, "document");
  };
};

test("formats wall time with hour 00 and correct fractional/DST offset", () => {
  const midnight = formatProfileTime(new Date("2024-01-01T23:00:00.000Z"), "Europe/Stockholm");
  assert.equal(midnight.localTime, "00:00:00");
  assert.equal(midnight.gmtOffset, "GMT+1");
  assert.equal(midnight.dateTime, "2024-01-01T23:00:00.000Z");
  assert.equal(formatProfileTime(new Date("2024-07-01T22:00:00.000Z"), "Europe/Stockholm").gmtOffset, "GMT+2");
  assert.equal(formatProfileTime(new Date("2024-01-01T00:00:00.000Z"), "Asia/Kathmandu").gmtOffset, "GMT+5:45");
  assert.equal(formatProfileTime(new Date("2024-01-01T00:00:00.000Z"), "not/a-zone").gmtOffset, "GMT+0");
});

test("one element adopts the same controller and cancellation is idempotent", () => {
  const NativeDate = globalThis.Date;
  const originalNow = Date.now;
  const originalSetTimeout = globalThis.setTimeout;
  const originalClearTimeout = globalThis.clearTimeout;
  let now = 1_700_000_000_000;
  let nextTimer = 0;
  const timers = new Map<number, () => void>();
  Date.now = () => now;
  globalThis.Date = class extends NativeDate {
    constructor(...args: ConstructorParameters<typeof NativeDate>) {
      if (args.length) super(...args);
      else super(now);
    }
    static now() { return now; }
  } as DateConstructor;
  globalThis.setTimeout = ((callback: TimerHandler) => {
    const id = ++nextTimer;
    timers.set(id, callback as () => void);
    return id as unknown as ReturnType<typeof setTimeout>;
  }) as typeof setTimeout;
  globalThis.clearTimeout = ((id: number) => timers.delete(id)) as typeof clearTimeout;
  const fixture = makeClockFixture();
  const restoreDocument = installDocument(fixture.document);
  const element = fixture.element as unknown as HTMLTimeElement;
  try {
    const stop = startProfileClock(element);
    assert.equal(element.textContent, "22:13:20");
    assert.equal(element.dateTime, new Date(now).toISOString());
    assert.equal(fixture.zone.textContent, "GMT+0");
    assert.match(element.getAttribute("aria-label") ?? "", /Test time, .* GMT\+0/);
    const adopted = startProfileClock(element);
    assert.equal(adopted, stop);
    assert.equal(timers.size, 1);
    const tick = [...timers.values()][0]!;
    timers.clear();
    now += 1_000;
    tick();
    assert.equal(element.textContent, "22:13:21");
    assert.equal(timers.size, 1);
    stop();
    stop();
    assert.equal(timers.size, 0);
  } finally {
    globalThis.Date = NativeDate;
    Date.now = originalNow;
    globalThis.setTimeout = originalSetTimeout;
    globalThis.clearTimeout = originalClearTimeout;
    restoreDocument();
  }
});

test("detached elements stop on their next scheduled tick", () => {
  const originalSetTimeout = globalThis.setTimeout;
  const originalClearTimeout = globalThis.clearTimeout;
  let scheduled: (() => void) | undefined;
  let cleared = false;
  globalThis.setTimeout = ((callback: TimerHandler) => {
    scheduled = callback as () => void;
    return 7 as unknown as ReturnType<typeof setTimeout>;
  }) as typeof setTimeout;
  globalThis.clearTimeout = ((id: number) => { if (id === 7) cleared = true; }) as typeof clearTimeout;
  const fixture = makeClockFixture();
  const restoreDocument = installDocument(fixture.document);
  const element = fixture.element as unknown as HTMLTimeElement;
  try {
    startProfileClock(element);
    element.isConnected = false;
    scheduled!();
    assert.equal(cleared, true);
  } finally {
    globalThis.setTimeout = originalSetTimeout;
    globalThis.clearTimeout = originalClearTimeout;
    restoreDocument();
  }
});
