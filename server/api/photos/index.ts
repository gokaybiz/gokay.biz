import { Effect } from "effect";
import { defineEventHandler } from "h3";
import { useRuntimeConfig } from "#imports";
import { createVscoService } from "~/../server/services/vsco";
import { LiveFeedTransport } from "~/../server/services/liveFeedTransport";
import { presentPhotos } from "~/../server/services/liveFeeds";

export default defineEventHandler(async () => {
	const config = useRuntimeConfig();
	const service = createVscoService({ username: config.public.vscoUser ?? "gokaybiz" });
	return Effect.runPromise(presentPhotos(service.getImages()).pipe(Effect.provide(LiveFeedTransport.live)));
});
