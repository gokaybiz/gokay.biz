/** @typedef {{ localTime: string, gmtOffset: string, dateTime: string }} ProfileTime */
/** @typedef {HTMLTimeElement & { __profileClockStop?: () => void }} ClockElement */
/** @typedef {{ pauseDuringHydration?: boolean }} ProfileClockOptions */

const formatterCache = new Map();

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
 * @param {ProfileClockOptions} [options]
 * @returns {() => void}
 */
export function startProfileClock(/** @type {HTMLTimeElement} */ element, /** @type {ProfileClockOptions} */ options = {}) {
  const clockElement = /** @type {ClockElement} */ (element);
  if (clockElement.__profileClockStop) return clockElement.__profileClockStop;
  const timeZone = element.dataset.profileClock || "UTC";
  const pauseDuringHydration = options.pauseDuringHydration === true;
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
    if (pauseDuringHydration) {
      const nuxtApp = /** @type {HTMLElement & { __vue_app__?: { $nuxt?: { isHydrating?: boolean } } }} */ (document.querySelector("#__nuxt"))?.__vue_app__?.$nuxt;
      if (nuxtApp?.isHydrating === true) {
        timer = setTimeout(update, 16);
        return;
      }
    }
    const time = formatProfileTime(new Date(), timeZone);
    if (typeof window !== "undefined") {
      /** @type {Window & { __profileClockTime?: ProfileTime }} */ (window).__profileClockTime = time;
    }
    const digits = time.localTime;
    const nodes = [];
    for (const character of digits) {
      if (character >= "0" && character <= "9") {
        const digit = document.createElement("b");
        digit.textContent = character;
        digit.setAttribute("aria-hidden", "true");
        nodes.push(digit);
      } else {
        nodes.push(document.createTextNode(character));
      }
    }
    element.replaceChildren(...nodes);
    element.dateTime = time.dateTime;
    element.setAttribute("aria-label", `${element.dataset.profileLocation || "Local"} time, ${time.localTime} ${time.gmtOffset}`);
    const zone = element.nextElementSibling;
    if (zone?.classList?.contains("clock-zone")) {
      zone.textContent = time.gmtOffset;
    }
    timer = setTimeout(update, 1000 - (Date.now() % 1000));
  };
  clockElement.__profileClockStop = stop;
  update();
  return stop;
}
