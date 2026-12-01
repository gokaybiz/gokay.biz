<script lang="ts">
import { useHead, useRuntimeConfig } from "#imports";
import type { InlineModuleScript } from "unhead/types";
import { defineComponent, h, onMounted, onScopeDispose, ref } from "vue";
import clockSource from "~/lib/profile/clock?raw";
import { formatProfileTime, startProfileClock } from "~/lib/profile/clock";

export default defineComponent({
  props: { timeZone: { type: String, required: true } },
  setup(props, { attrs }) {
    const config = useRuntimeConfig();
    const timeZone = props.timeZone || (config.public.timezone as string) || "UTC";
    const timeElement = ref<HTMLTimeElement>();
    const initial = import.meta.server ? formatProfileTime(new Date(), timeZone) : undefined;
    let stop: (() => void) | undefined;

    if (import.meta.server) {
      const bootstrap = {
        key: "profile-clock-bootstrap",
        type: "module",
        async: true,
        tagPosition: "bodyClose",
        textContent: `${clockSource}\nfor (const element of document.querySelectorAll('time[data-profile-clock]')) startProfileClock(element);`,
      } satisfies Omit<InlineModuleScript, "async"> & { async: true; key: string; tagPosition: "bodyClose" };
      // Unhead's InlineModuleScript type forbids async, but the held-script browser test requires it.
      useHead({ script: [bootstrap as unknown as InlineModuleScript] });
    }

    onMounted(() => {
      if (timeElement.value) stop = startProfileClock(timeElement.value);
    });
    onScopeDispose(() => stop?.());

    return () => {
      const host = {
        ...attrs,
        ref: timeElement,
        "data-profile-clock": timeZone,
        ...(import.meta.server ? { datetime: initial!.dateTime } : {}),
      };
      return import.meta.server
        ? h("time", host, `${initial!.localTime} (${initial!.gmtOffset})`)
        : h("time", host);
    };
  },
});
</script>
