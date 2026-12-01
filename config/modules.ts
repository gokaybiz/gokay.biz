import type { ModulesConfig } from "./types";

export const modulesConfig: ModulesConfig = {
	modules: [
		"@nuxt/content",
		"@nuxt/image",
		"@nuxt/icon",
		"@nuxt/fonts",
		"@nuxt/scripts",
		"dayjs-nuxt",
	],
	fonts: {
		provider: "google",
		defaults: { styles: ["normal"] },
		families: [
			{ name: "Short Stack", weights: [400] },
			{ name: "Caveat", weights: [400, 700] },
			{ name: "Dancing Script", weights: [400, 700] },
			{ name: "Inter", weights: ["100 900"] },
		],
	},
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
					theme: "dracula-soft",
				},
				toc: {
					depth: 5,
					searchDepth: 5,
				},
				rehypePlugins: {
					"rehype-slug": {},
					"rehype-autolink-headings": {
						behavior: "wrap",
					},
				},
			},
		},
		renderer: {
			anchorLinks: true,
			alias: {
				a: "UtilLink",
				img: "UtilImg",
			},
		},
		experimental: {
			sqliteConnector: "native",
		},
	},
};
