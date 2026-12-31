import type { HooksConfig } from "./types";
import { publicationFields } from "./publication";

export const hooksConfig: HooksConfig = {
  hooks: {
    "content:file:beforeParse": ({ file }) => {
      const isPost = /(?:^|[\\/])blog[\\/].+\.md$/i.test(file.path);
      const isProject = /(?:^|[\\/])projects[\\/].+\.ya?ml$/i.test(file.path);
      if (!isPost && !isProject) return;
      // A file can become a draft while the local dev watcher is running.
      if (publicationFields(file.body, isPost).publication !== "draft") return;
      file.body = isPost
          ? `---\ntitle: Unpublished\ndescription: Unpublished\nrawbody: ""\npublication: draft\n---\n`
          : `title: Unpublished\ndescription: Unpublished\ntechs: [Unpublished]\npublication: draft\ncategory: Other\norder: 1\n`;
    },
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
