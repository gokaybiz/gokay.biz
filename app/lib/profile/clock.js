/** @typedef {{ localTime: string, gmtOffset: string, dateTime: string }} ProfileTime */
/** @typedef {HTMLTimeElement & { __profileClockStop?: () => void }} ClockElement */

const formatterCache = new Map();

/**
 * @param {Date} date
 * @param {string} timeZone
 * @returns {ProfileTime}
 */
export function formatProfileTime(/** @type {Date} */ date, /** @type {string} */ timeZone) {
  let formatter = formatterCache.get(timeZone);
  if (!formatter) {
    try {
      formatter = new Intl.DateTimeFormat("en-GB", {
        timeZone,
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23",
        timeZoneName: "shortOffset",
      });
    } catch {
      formatter = new Intl.DateTimeFormat("en-GB", {
        timeZone: "UTC",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23",
        timeZoneName: "shortOffset",
      });
    }
    formatterCache.set(timeZone, formatter);
  }
  const parts = Object.fromEntries(formatter.formatToParts(date).map((part) => [part.type, part.value]));
  const offset = parts.timeZoneName === "GMT" ? "GMT+0" : parts.timeZoneName;
  return {
    localTime: `${parts.hour}:${parts.minute}:${parts.second}`,
    gmtOffset: offset,
    dateTime: date.toISOString(),
  };
}

/**
 * Start or adopt the single clock controller owned by this time element.
 * @param {HTMLTimeElement} element
 * @returns {() => void}
 */
export function startProfileClock(/** @type {HTMLTimeElement} */ element) {
  const clockElement = /** @type {ClockElement} */ (element);
  if (clockElement.__profileClockStop) return clockElement.__profileClockStop;
  const timeZone = element.dataset.profileClock || "UTC";
  /** @type {ReturnType<typeof setTimeout>} */
  let timer;
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    if (clockElement.__profileClockStop === stop) delete clockElement.__profileClockStop;
  };
  const update = () => {
    if (stopped) return;
    if (!element.isConnected) return stop();
    const time = formatProfileTime(new Date(), timeZone);
    element.textContent = `${time.localTime} (${time.gmtOffset})`;
    element.dateTime = time.dateTime;
    timer = setTimeout(update, 1000 - (Date.now() % 1000));
  };
  clockElement.__profileClockStop = stop;
  update();
  return stop;
}
