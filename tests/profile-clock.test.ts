import assert from "node:assert/strict";
import test from "node:test";
import { startTimeUpdates } from "../app/lib/profile/clock";

test("profile clock refreshes immediately, retries a failed read, and stops on disposal", (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const errors = t.mock.method(console, "error", () => {});
  const published: string[] = [];
  let reads = 0;
  const stop = startTimeUpdates(() => {
    if (++reads === 2) throw new Error("transient formatter error");
    return { localTime: `tick-${reads}`, gmtOffset: "GMT+0" };
  }, (time) => published.push(time.localTime));

  assert.deepEqual(published, ["tick-1"]);
  t.mock.timers.tick(1_000);
  assert.deepEqual(published, ["tick-1"]);
  assert.equal(errors.mock.callCount(), 1);
  t.mock.timers.tick(1_000);
  assert.deepEqual(published, ["tick-1", "tick-3"]);
  stop();
  stop();
  t.mock.timers.tick(10_000);
  assert.equal(reads, 3);
});
