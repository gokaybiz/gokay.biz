import { defineEventHandler } from "h3";
import { useRuntimeConfig } from "#imports";
import { createVscoService, resolveVscoUsername } from "~/../server/services/vsco";
import { runNitroFeed } from "~/../server/services/nitroFeed";
import { presentPhotos } from "~/../server/services/liveFeeds";

export default defineEventHandler(async (event) => {
	const config = useRuntimeConfig();
	const service = createVscoService({ username: resolveVscoUsername(config.public.vscoUser) });
	return runNitroFeed(event, unavailable => presentPhotos(service.getImages(), unavailable));
});
