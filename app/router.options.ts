import { START_LOCATION } from "vue-router";
import type { RouterConfig } from "nuxt/schema";

const titleAlignedPaths = new Set(["/about", "/contact"]);
const isArticle = (path: string) => path.startsWith("/blog/");

export default <RouterConfig>{
  scrollBehavior(to, from, savedPosition) {
    if (savedPosition) return savedPosition;
    if (to.hash) {
      const target = document.querySelector<HTMLElement>(decodeURIComponent(to.hash));
      const top = target ? Number.parseFloat(getComputedStyle(target).scrollMarginTop) + Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) : 0;
      return { el: to.hash, top: Number.isFinite(top) ? top : 0, behavior: from === START_LOCATION ? "instant" : "auto" };
    }

    const shouldAlignStatus = isArticle(to.path) || titleAlignedPaths.has(to.path);
    if (!shouldAlignStatus) return { left: 0, top: 0 };

    const align = () => {
      const status = document.querySelector<HTMLElement>(".status");
      const initialNavigation = from === START_LOCATION && useNuxtApp().isHydrating;
      const behavior: ScrollBehavior = initialNavigation || window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth";
      return status ? { el: status, top: 16, behavior } : { left: 0, top: 0 };
    };
    if (from === START_LOCATION) return align();

    const nuxtApp = useNuxtApp();
    return new Promise((resolve) => {
      nuxtApp.hooks.hookOnce("page:loading:end", () => {
        requestAnimationFrame(() => resolve(align()));
      });
    });
  },
};
