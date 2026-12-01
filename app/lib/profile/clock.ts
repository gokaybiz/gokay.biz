export interface TimeData {
  readonly localTime: string;
  readonly gmtOffset: string;
}

export type ReadTime = () => TimeData;
export type PublishTime = (time: TimeData) => void;

export const startTimeUpdates = (readTime: ReadTime, publish: PublishTime): (() => void) => {
  const tick = () => {
    let time: TimeData;
    try {
      time = readTime();
    } catch (error) {
      console.error("Time update error", error);
      return;
    }
    publish(time);
  };

  tick();
  const interval = setInterval(tick, 1_000);
  return () => clearInterval(interval);
};
