import assert from "node:assert/strict";
import test from "node:test";
import { Effect, Fiber } from "effect";
import { TestClock } from "effect/testing";
import { createTimeUpdates, startTimeUpdates, type TimeData } from "../app/lib/profile/clock";

const sample = (localTime: string): TimeData => ({ localTime, gmtOffset: "GMT+0" });

test("profile clock publishes immediately, recovers from formatting errors, and stops on cancellation", async () => {
  const published: string[] = [];
  let reads = 0;
  const program = createTimeUpdates(() => {
    reads += 1;
    if (reads === 2) throw new Error("transient formatter error");
    return sample(`tick-${reads}`);
  }, (time) => published.push(time.localTime));

  await Effect.runPromise(Effect.gen(function* () {
    const fiber = yield* program.pipe(Effect.forkChild);
    yield* TestClock.adjust("0 seconds");
    assert.deepEqual(published, ["tick-1"]);
    yield* TestClock.adjust("1 second");
    assert.deepEqual(published, ["tick-1"]);
    yield* TestClock.adjust("1 second");
    assert.deepEqual(published, ["tick-1", "tick-3"]);
    yield* Fiber.interrupt(fiber);
    yield* TestClock.adjust("10 seconds");
    assert.deepEqual(published, ["tick-1", "tick-3"]);
    assert.equal(reads, 3);
  }).pipe(Effect.scoped, Effect.provide(TestClock.layer())));
});

test("callback runner returns an idempotent synchronous cancellation handle", () => {
  const published: TimeData[] = [];
  const cancel = startTimeUpdates(() => sample("now"), (time) => published.push(time));
  assert.deepEqual(published, [sample("now")]);
  cancel();
  cancel();
});
