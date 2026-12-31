import type { ThemeRegistrationRaw } from "shiki";
import type { ModulesConfig } from "./types";

const codeTheme: ThemeRegistrationRaw = {
	name: "gokay-ink",
	type: "dark",
	settings: [
		{ settings: { foreground: "#f6f1fc", background: "#2c2d41" } },
		{ scope: ["keyword", "keyword.control", "storage.type"], settings: { foreground: "#ffa799" } },
		{ scope: ["string", "string.quoted"], settings: { foreground: "#f9da9a" } },
		{ scope: ["constant.numeric"], settings: { foreground: "#9edbfc" } },
		{ scope: ["comment"], settings: { foreground: "#cdcbc4" } },
	],
};

export const modulesConfig: ModulesConfig = {
	modules: [
		"@nuxt/content",
		"@nuxt/image",
		"@nuxt/icon",
		"@nuxt/scripts",
		"dayjs-nuxt",
	],
	image: {
		provider: "none",
		quality: 70,
	},
	dayjs: {
		locales: ["en"],
		plugins: ["timezone", "utc"],
		defaultLocale: "en",
	},
	content: {
		build: {
			markdown: {
				highlight: {
					theme: { default: codeTheme },
				},
				toc: {
					depth: 5,
					searchDepth: 5,
				},
				rehypePlugins: {
					"rehype-slug": {},
				},
			},
		},
		renderer: {
			anchorLinks: true,
			alias: {
				a: "ContentAnchor",
				img: "UtilImg",
			},
		},
		experimental: {
			sqliteConnector: "native",
		},
	},
};
