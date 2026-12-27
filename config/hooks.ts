import type { HooksConfig } from "./types";

export const hooksConfig: HooksConfig = {
  hooks: {
    "vite:extendConfig": (viteConfig) => {
      const css = viteConfig.css;
      const legacyCssSourcemap = css?.devSourcemap;
      if (legacyCssSourcemap === undefined || !css) return;

      const devSourcemap = viteConfig.dev?.sourcemap;
      if (devSourcemap === undefined) {
        Object.assign(viteConfig, {
          dev: { ...(viteConfig.dev ?? {}), sourcemap: { css: legacyCssSourcemap } },
        });
      } else if (typeof devSourcemap === "object" && devSourcemap.css === undefined) {
        devSourcemap.css = legacyCssSourcemap;
      }

      delete css.devSourcemap;
    },
    "build:manifest": (manifest) => {
      for (const item of Object.values(manifest)) {
        if (item.isEntry && item.css) {
          item.css = item.css.filter((css) => {
            return true;
          });

          item.preload = true;

          if (item.prefetch !== false) {
            item.prefetch = true;
          }
        }

        if (!item.isEntry && item.css) {
          item.preload = true;
        }

      }
    },
  },
};
