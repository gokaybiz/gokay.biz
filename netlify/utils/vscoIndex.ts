import { Option, Schema } from "effect";
import type { LiveFeedError } from "../../server/services/liveFeedTransport";

// Persist only direct public media URLs and dates, never an upstream response,
// signed query strings, temporary redirect credentials or profile metadata.
const decodeIndex = Schema.decodeUnknownOption(Schema.Struct({
	username: Schema.String.check(Schema.isPattern(/^[\w.-]+$/)),
	photos: Schema.Array(Schema.Struct({
		photo_url: Schema.String.check(Schema.isPattern(/^https:\/\/img\.vsco\.co\/[\w./-]+\.(?:jpe?g|png|webp|avif|gif)$/i)),
		date: Schema.Int.check(Schema.isBetween({ minimum: -8.64e15, maximum: 8.64e15 })),
	})),
}));

export const readVscoIndex = (input: unknown) => Option.getOrUndefined(decodeIndex(input));

export function savedVscoPhotos(input: unknown, username: string, failure: LiveFeedError) {
	// Don't resurrect a missing profile or a removed image. Only the list
	// request (including the initial site lookup) can use the saved index.
	if (failure.stage !== "site-lookup" && failure.stage !== "media-list") return;
	if (failure.kind === "http") {
		const status = failure.status ?? 0;
		if (![403, 408, 429].includes(status) && status < 500) return;
	} else if (!failure.kind || failure.kind === "unknown") return;

	const index = readVscoIndex(input);
	return index?.username === username && index.photos.length ? index.photos : undefined;
}
