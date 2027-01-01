import { Clock, Duration, Effect, Schedule, Schema } from "effect";
import { frequentTracksSince } from "./lastfm/frequentTracks";
import { decodeUpstream, LiveFeedError, LiveFeedTransport } from "./liveFeedTransport";
import type { FrequentTrack, LastfmResponse, LastfmTrack } from "~/types/lastfm";
import type { VscoImage } from "~/types/vsco";
import { normalizeVscoMediaUrl, vscoApiHeaders, vscoMediaHeaders, vscoConnectionProfile } from "./vscoHttp";
import { stageVscoFailure } from "./vscoDiagnostics";

const StringOrNumber = Schema.Union([Schema.Number, Schema.NumberFromString]);
const isRetryableJsonFailure = (error: LiveFeedError): boolean =>
	error.kind === "network" || (error.kind === "http" && [408, 500, 502, 503, 504].includes(error.status ?? -1)) ||
	(error.kind === undefined && error.status === undefined);
const retryJson = <A>(effect: Effect.Effect<A, LiveFeedError>) => effect.pipe(Effect.retry({
	times: 2,
	while: isRetryableJsonFailure,
	schedule: Duration.seconds(0.5).pipe(Schedule.exponential),
}));
const LastfmArtistSchema = Schema.Struct({
	name: Schema.String,
	mbid: Schema.optional(Schema.String),
	url: Schema.optional(Schema.String),
});
const LastfmDateSchema = Schema.Struct({
	uts: StringOrNumber,
	text: Schema.optional(Schema.String),
});
const LastfmImageSchema = Schema.Struct({
	size: Schema.Literals(["small", "medium", "large", "extralarge", "mega"]),
	"#text": Schema.String,
});
const LastfmTrackSchema = Schema.Struct({
	name: Schema.String,
	artist: LastfmArtistSchema,
	url: Schema.optional(Schema.String),
	mbid: Schema.optional(Schema.String),
	playcount: Schema.optional(StringOrNumber),
	listeners: Schema.optional(StringOrNumber),
	image: Schema.optional(Schema.Array(LastfmImageSchema)),
	date: Schema.optional(LastfmDateSchema),
});
const RecentResponseSchema = Schema.Struct({ recenttracks: Schema.Struct({ track: Schema.Array(LastfmTrackSchema) }) });
const TopResponseSchema = Schema.Struct({ toptracks: Schema.Struct({ track: Schema.Array(LastfmTrackSchema) }) });
const SitesResponseSchema = Schema.Struct({ sites: Schema.Array(Schema.Struct({ id: Schema.Number })) });
const MediaImageSchema = Schema.Struct({
	responsive_url: Schema.String,
	capture_date: Schema.optional(Schema.Number),
	upload_date: Schema.optional(Schema.Number),
	is_video: Schema.optional(Schema.Boolean),
});
const MediaItemSchema = Schema.Struct({
	type: Schema.String,
	image: Schema.optional(Schema.NullOr(MediaImageSchema)),
});
const MediaResponseSchema = Schema.Struct({
	media: Schema.Array(MediaItemSchema),
	previous_cursor: Schema.optional(Schema.NullOr(Schema.String)),
});
const decodeRecentResponse = decodeUpstream(RecentResponseSchema);
const decodeTopResponse = decodeUpstream(TopResponseSchema);
const decodeSitesResponse = decodeUpstream(SitesResponseSchema);
const decodeMediaResponse = decodeUpstream(MediaResponseSchema);

type DecodedTrack = Schema.Schema.Type<typeof LastfmTrackSchema>;
const toLastfmTrack = (track: DecodedTrack): LastfmTrack => ({
	...track,
	url: track.url ?? "",
	playcount: track.playcount === undefined ? undefined : Number(track.playcount),
	listeners: track.listeners === undefined ? undefined : Number(track.listeners),
	image: track.image ? [...track.image] : [],
	date: track.date === undefined ? undefined : { ...track.date, uts: String(track.date.uts) },
});

const LASTFM_URL = "https://ws.audioscrobbler.com/2.0/";
const lastfmUrl = (method: string, params: Record<string, string>, apiKey: string) => {
	const search = new URLSearchParams({ method, api_key: apiKey, format: "json", ...params });
	return `${LASTFM_URL}?${search.toString()}`;
};
const VSCO_URL = "https://vsco.co/api/";
const vscoUrl = (version: string, path: string, params: Record<string, string | number> = {}) => {
	const url = new URL(`${VSCO_URL}${version}/${path}`);
	for (const [key, value] of Object.entries(params)) url.searchParams.set(key, String(value));
	return url.toString();
};

export const loadSongs = (apiKey: string, username: string): Effect.Effect<LastfmResponse, LiveFeedError, LiveFeedTransport> =>
	Effect.gen(function*() {
		const transport = yield* LiveFeedTransport;
		const [recentRaw, topRaw] = yield* Effect.all([
			retryJson(transport.requestJson(lastfmUrl("user.getrecenttracks", { user: username, limit: "50", extended: "1" }, apiKey))),
			retryJson(transport.requestJson(lastfmUrl("user.gettoptracks", { user: username, period: "1month", limit: "10" }, apiKey))),
		], { concurrency: "unbounded" });
		const recent = (yield* decodeRecentResponse(recentRaw)).recenttracks.track.map(toLastfmTrack);
		const topMonthly = (yield* decodeTopResponse(topRaw)).toptracks.track.map(toLastfmTrack);
		const now = yield* Clock.currentTimeMillis;
		const recentTracks = recent.filter((track) => track.date?.uts !== undefined).slice(0, 15);
		return {
			recentTracks,
			frequentRecent: frequentTracksSince(recent, now - Duration.toMillis(Duration.days(3))),
			topMonthly,
		};
	});

export const loadPhotos = (username: string, siteIdCache: { value?: number } = {}): Effect.Effect<VscoImage[], LiveFeedError, LiveFeedTransport> =>
	Effect.gen(function*() {
		const transport = yield* LiveFeedTransport;
		let siteId = siteIdCache.value;
		if (siteId === undefined) {
			const sitesRaw = yield* retryJson(transport.requestJson(vscoUrl("2.0", "sites", { subdomain: username }), {
				...vscoApiHeaders(username),
				Authorization: "Bearer 7356455548d0a1d886db010883388d08be84d0c9",
			}, { connection: vscoConnectionProfile })).pipe(Effect.mapError((error) => stageVscoFailure(error, "site-lookup")));
			const sites = yield* decodeSitesResponse(sitesRaw).pipe(Effect.mapError((error) => stageVscoFailure(error, "site-lookup")));
			siteId = sites.sites[0]?.id;
			if (siteId === undefined) return yield* new LiveFeedError({ message: "VSCO site not found", stage: "site-lookup", kind: "unknown" });
			siteIdCache.value = siteId;
		}

		const media: Schema.Schema.Type<typeof MediaItemSchema>[] = [];
		const cursors = new Set<string>();
		let cursor: string | undefined;
		while (true) {
			const raw = yield* retryJson(transport.requestJson(vscoUrl("3.0", "medias/profile", { site_id: siteId, ...(cursor ? { cursor } : {}) }), {
				...vscoApiHeaders(username),
				Authorization: "Bearer 7356455548d0a1d886db010883388d08be84d0c9",
			}, { connection: vscoConnectionProfile })).pipe(Effect.mapError((error) => stageVscoFailure(error, "media-list")));
			const page = yield* decodeMediaResponse(raw).pipe(Effect.mapError((error) => stageVscoFailure(error, "media-list")));
			media.push(...page.media);
			const next = page.previous_cursor;
			if (!next || cursors.has(next)) break;
			cursors.add(next);
			cursor = next;
		}

		const images = media.flatMap((item) => {
			const image = item.image;
			if (item.type !== "image" || !image || image.is_video || image.responsive_url.length === 0) return [];
			const date = image.capture_date ?? image.upload_date;
			return date === undefined ? [] : [{ url: image.responsive_url, date }];
		});
		return yield* Effect.all(images.map((image) => Effect.try({
			try: () => normalizeVscoMediaUrl(image.url),
			catch: (cause) => cause instanceof LiveFeedError ? stageVscoFailure(cause, "image-head") : new LiveFeedError({ message: "Invalid VSCO media URL", stage: "image-head", kind: "invalid-schema" }),
		}).pipe(
			Effect.flatMap((url) => transport.head(url, vscoMediaHeaders).pipe(Effect.mapError((error) => stageVscoFailure(error, "image-head")))),
			Effect.map((url) => ({ photo_url: url, date: image.date })),
		)), { concurrency: 8 }).pipe(Effect.map((resolved) => resolved.sort((a, b) => b.date - a.date)));
	});

export const emptySongs = (): LastfmResponse => ({ recentTracks: [], frequentRecent: [], topMonthly: [] });
export const presentSongs = <R>(
	program: Effect.Effect<LastfmResponse, LiveFeedError, R>,
	onFailure: (error: LiveFeedError) => void = () => undefined,
) => program.pipe(Effect.catch((error) => {
	onFailure(error);
	return Effect.succeed(emptySongs());
}));
export const presentPhotos = <R>(
	program: Effect.Effect<VscoImage[], LiveFeedError, R>,
	onFailure: (error: LiveFeedError) => void = () => undefined,
) => program.pipe(Effect.catch((error) => {
	onFailure(error);
	return Effect.succeed([]);
}));
export type { FrequentTrack, LastfmTrack };
