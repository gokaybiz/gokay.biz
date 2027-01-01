import { Effect } from "effect";
import type { Context, Config } from "@netlify/functions";
import { createVscoService, resolveVscoUsername } from "@@/server/services/vsco";
import { LiveFeedTransport, type LiveFeedError } from "@@/server/services/liveFeedTransport";
import { presentPhotos } from "@@/server/services/liveFeeds";
import { logVscoFailure } from "@@/server/services/vscoDiagnostics";
import { createResponse, isValidMethod } from "../utils";
import { savedVscoPhotos } from "../utils/vscoIndex";
import index from "../vsco-photos.json" with { type: "json" };

export const config: Config = { path: "/api/photos" };

export default async (req: Request, _context: Context) => {
	if (req.method === "OPTIONS") return createResponse(null, 200);
	if (!isValidMethod(req.method)) return createResponse({ error: "Method not allowed" }, 405);

	const username = resolveVscoUsername(process.env.NUXT_PUBLIC_VSCO_USER, process.env.VSCO_USER);
	const service = createVscoService({ username });
	let failure: LiveFeedError | undefined;
	const result = await Effect.runPromise(presentPhotos(service.getImages(), (error) => {
		failure = error;
		logVscoFailure(error);
	}).pipe(Effect.provide(LiveFeedTransport.live)), { signal: req.signal });
	if (!failure) return createResponse(result);

	const saved = savedVscoPhotos(index, username, failure);
	return createResponse(saved ?? [], 200, { "X-Feed-Status": saved ? "stale" : "unavailable" });
};
