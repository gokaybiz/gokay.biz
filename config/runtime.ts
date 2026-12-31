import type { RuntimeConfigType } from "./types";
import { readFileSync } from "node:fs";
import { parse } from "yaml";
import { z } from "zod";

// Pick public values explicitly: never serialize the settings directory or private metadata.
const text = z.string().min(1);
const site = z.object({
  siteName: text, homeTitle: text, homeDescription: text, timezone: text, location: text,
  activities: z.array(text),
}).parse(parse(readFileSync("settings/site.yml", "utf8")));

export const runtimeConfig: RuntimeConfigType = {
	runtimeConfig: {
		// Server-side only private config
		lastfmApiKey: "",
		googleSiteVerification: "",

		// Config that is also exposed to the client side
		public: {
			...site,
			avatarUrl: "",
			lastfmUser: "",
			vscoUser: "",
			siteUrl: "",
		},
	},
};
