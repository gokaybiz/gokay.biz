import type { AppConfig } from "./types";

const base = (process.env.NUXT_APP_BASE_URL || "/").replace(/\/$/, "");

export const appConfig: AppConfig = {
  app: {
    head: {
      charset: "utf-8",
      viewport: "width=device-width, initial-scale=1",
      htmlAttrs: {
        lang: "en",
      },
      meta: [
        { name: "format-detection", content: "telephone=no" },
        { name: "msapplication-TileColor", content: "#da532c" },
        { name: "theme-color", content: "#ffffff" },
        {
          name: "google-site-verification",
          content: process.env.GOOGLE_SITE_VERIFICATION || "",
        },
      ],
      link: [
        { rel: "preload", href: `${base}/assets/biz-fineliner.woff`, as: "font", type: "font/woff", crossorigin: "anonymous" },
        { rel: "preload", href: `${base}/assets/Caveat_400Regular.woff`, as: "font", type: "font/woff", crossorigin: "anonymous" },
        { rel: "preload", href: `${base}/assets/DMMono_400Regular.woff`, as: "font", type: "font/woff", crossorigin: "anonymous" },
        { rel: "icon", type: "image/svg+xml", href: `${base}/favicon.svg` },
        {
          rel: "apple-touch-icon",
          sizes: "180x180",
          href: `${base}/apple-touch-icon.png`,
        },
        { rel: "manifest", href: `${base}/site.webmanifest` },
      ],
      script: [
        {
          textContent:
            "(function(){try{if(localStorage.getItem('themeStyle')==='dark'){document.documentElement.classList.add('dark')}}catch(_){}})()",
          tagPosition: "head",
          type: "text/javascript",
        },
        {
          defer: true,
          src: "https://kontroll.gokay.biz/flare.min.js",
          "data-cf-beacon": `{"token": "${process.env.CLOUDFLARE_WEB_ANALYTICS_TOKEN}"}`,
        },
      ],
    },
    pageTransition: false,
  },
};
