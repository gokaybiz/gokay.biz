import { Effect } from "effect";
import { defineEventHandler, getQuery } from "h3";
import { useRuntimeConfig } from "#imports";
import { createLastfmService } from "~/../server/services/lastfm";
import { LiveFeedTransport } from "~/../server/services/liveFeedTransport";
import { emptySongs, presentSongs } from "~/../server/services/liveFeeds";

export default defineEventHandler(async (event) => {
	const query = getQuery(event);
	const config = useRuntimeConfig();
	if (!config.lastfmApiKey) return emptySongs();
	const username = query.user?.toString() || config.public.lastfmUser || "gokaybiz";
	const service = createLastfmService({ apiKey: config.lastfmApiKey, user: username });
	return Effect.runPromise(presentSongs(service.getListeningData()).pipe(Effect.provide(LiveFeedTransport.live)));
});
