<script lang="ts">
import { useHead, useRuntimeConfig, useState } from "#imports";
import type { InlineModuleScript } from "unhead/types";
import { defineComponent, h, onMounted, onScopeDispose, ref } from "vue";
import clockSource from "~/lib/profile/clock?raw";
import { formatProfileTime, startProfileClock } from "~/lib/profile/clock";

export default defineComponent({
  props: {
    timeZone: { type: String, required: true },
    location: { type: String, default: "Local" },
  },
  setup(props, { attrs }) {
    const config = useRuntimeConfig();
    const timeZone = props.timeZone || (config.public.timezone as string) || "Europe/Stockholm";
    const location = props.location || (config.public.location as string) || "Stockholm";
    const timeElement = ref<HTMLTimeElement>();
    const initial = useState("profile-clock-initial", () => formatProfileTime(new Date(), timeZone));
    if (import.meta.client) {
      const preHydrationTime = (window as Window & { __profileClockTime?: typeof initial.value }).__profileClockTime;
      if (preHydrationTime) initial.value = preHydrationTime;
    }
    let stop: (() => void) | undefined;

    if (import.meta.server) {
      const bootstrap = {
        key: "profile-clock-bootstrap",
        type: "module",
        async: true,
        tagPosition: "bodyClose",
        textContent: `${clockSource}\nfor (const element of document.querySelectorAll('time[data-profile-clock]')) startProfileClock(element, { pauseDuringHydration: true });`,
      } satisfies Omit<InlineModuleScript, "async"> & { async: true; key: string; tagPosition: "bodyClose" };
      useHead({ script: [bootstrap as unknown as InlineModuleScript] });
    }

    onMounted(() => {
      if (timeElement.value) stop = startProfileClock(timeElement.value);
    });
    onScopeDispose(() => stop?.());

    return () => {
      const host = {
        ref: timeElement,
        "data-profile-clock": timeZone,
        "data-profile-location": location,
        "aria-label": `${location} time, ${initial.value.localTime} ${initial.value.gmtOffset}`,
        datetime: initial.value.dateTime,
      };
      const digits = Array.from(initial.value.localTime, (character) => character >= "0" && character <= "9"
        ? h("b", { "aria-hidden": "true" }, character)
        : character);
      return h("span", { class: "clock-readout" }, [
        h("time", { ...host, class: attrs.class || "counter" }, digits),
        h("span", { class: "clock-zone", "aria-label": "GMT offset" }, initial.value.gmtOffset),
      ]);
    };
  },
});
</script>
