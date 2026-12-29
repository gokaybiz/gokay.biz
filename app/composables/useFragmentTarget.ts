import { useNuxtApp, useRoute } from "#imports";
import { onMounted, watch } from "vue";

// A new history entry can point to the same hash as an earlier visit. Only
// reveal it once: the router restores the reader's own position on traversal.
const revealed = new Set<string>();

export function useFragmentTarget(selector: string) {
  const route = useRoute();
  const nuxt = useNuxtApp();

  onMounted(() => {
    watch(() => route.hash, (hash, _, onCleanup) => {
      if (!hash) return;
      // Vue Router already decoded the hash. Avoid treating IDs as CSS selectors.
      const target = document.getElementById(hash.slice(1))?.closest<HTMLElement>(selector);
      if (!target) return;

      // pushState doesn't set :target. Apply the same ink after the destination
      // (including any projects just unhidden by the filters) has rendered.
      target.classList.add("route-target");
      onCleanup(() => target.classList.remove("route-target"));

      const { navigation } = window as Window & { navigation?: { currentEntry: NavigationHistoryEntry | null } };
      const key = navigation?.currentEntry?.key;
      if (key && revealed.has(key)) return;
      if (key) revealed.add(key);
      if (!nuxt.isHydrating && !target.matches(":target")) target.scrollIntoView();
    }, { immediate: true, flush: "post" });
  });
}
