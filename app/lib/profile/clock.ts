import { Data, Duration, Effect } from "effect";

export interface TimeData {
  readonly localTime: string;
  readonly gmtOffset: string;
}

export class TimeUpdateError extends Data.TaggedError("TimeUpdateError")<{
  readonly message: string;
  readonly cause?: unknown;
}> {}

export type ReadTime = () => TimeData;
export type PublishTime = (time: TimeData) => void;

const readTimeEffect = (readTime: ReadTime) =>
  Effect.try({
    try: readTime,
    catch: (cause: unknown) =>
      new TimeUpdateError({ message: "Failed to format time", cause }),
  });

export const createTimeUpdates = (
  readTime: ReadTime,
  publish: PublishTime,
) => {
  const tick = readTimeEffect(readTime).pipe(
    Effect.tap((time) => Effect.sync(() => publish(time))),
    Effect.catch((error: TimeUpdateError) =>
      Effect.logError(`Time update error: ${error.message}`).pipe(Effect.as(undefined)),
    ),
  );

  return Effect.forever(tick.pipe(Effect.andThen(Effect.sleep(Duration.seconds(1)))));
};

export const startTimeUpdates = (readTime: ReadTime, publish: PublishTime) =>
  Effect.runCallback(createTimeUpdates(readTime, publish));
