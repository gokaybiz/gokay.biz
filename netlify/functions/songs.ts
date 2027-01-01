import { Effect } from "effect";
import type { Context, Config } from "@netlify/functions";
import { createLastfmService } from "@@/server/services/lastfm";
import { LiveFeedTransport } from "@@/server/services/liveFeedTransport";
import { emptySongs, presentSongs } from "@@/server/services/liveFeeds";
import { createResponse, isValidMethod } from "../utils";

export const config: Config = { path: "/api/songs" };

export default async (req: Request, _context: Context) => {
	if (req.method === "OPTIONS") return createResponse(null, 200);
	if (!isValidMethod(req.method)) return createResponse({ error: "Method not allowed" }, 405);

	const url = new URL(req.url);
	const apiKey = process.env.LASTFM_API_KEY || process.env.NUXT_LASTFM_API_KEY;
	const username = url.searchParams.get("user") || process.env.NUXT_PUBLIC_LASTFM_USER || "gokaybiz";
	if (!apiKey) return createResponse(emptySongs(), 200);
	const service = createLastfmService({ apiKey, user: username });
	let unavailable = false;
	const result = await Effect.runPromise(presentSongs(service.getListeningData(), () => { unavailable = true; }).pipe(Effect.provide(LiveFeedTransport.live)), { signal: req.signal });
	return createResponse(result, 200, unavailable ? { "X-Feed-Status": "unavailable" } : undefined);
};
