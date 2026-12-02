import { Effect } from "effect";
import { defineEventHandler } from "h3";
import { useRuntimeConfig } from "#imports";
import { createVscoService, resolveVscoUsername } from "~/../server/services/vsco";
import { LiveFeedTransport } from "~/../server/services/liveFeedTransport";
import { presentPhotos } from "~/../server/services/liveFeeds";

export default defineEventHandler(async () => {
	const config = useRuntimeConfig();
	const service = createVscoService({ username: resolveVscoUsername(config.public.vscoUser) });
	return Effect.runPromise(presentPhotos(service.getImages()).pipe(Effect.provide(LiveFeedTransport.live)));
});
