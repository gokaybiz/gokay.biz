import { Clock, Duration, Effect, Schedule } from "effect";
import { frequentTracksSince } from "./lastfm/frequentTracks";
import type { Dispatcher } from "undici";
import { tlsRequest } from "~/../server/services/utils/tlsHandler";
import type {
	LastfmResponse,
	LastfmTrack,
} from "~/types/lastfm";

type Response = Dispatcher.ResponseData<unknown>;

// Error classes
class FetchError {
	readonly _tag = "FetchError";
	constructor(
		readonly error: unknown,
		readonly url?: string,
	) {}
}

class ApiError {
	readonly _tag = "ApiError";
	constructor(
		readonly message: string,
		readonly status?: number,
	) {}
}

interface LastfmConfig {
	readonly apiKey: string;
	readonly user: string;
}

// Helper functions for Last.fm API
const BASE_URL = "https://ws.audioscrobbler.com/2.0/";

const buildUrl = (
	method: string,
	params: Record<string, string | number>,
	apiKey: string,
): string => {
	const searchParams = new URLSearchParams({
		method,
		api_key: apiKey,
		format: "json",
		...params,
	});
	return `${BASE_URL}?${searchParams.toString()}`;
};

const fetchJson = <T>(url: string): Effect.Effect<T, FetchError | ApiError> => {
	const fetchEffect = Effect.tryPromise({
		try: async () => tlsRequest(url),
		catch: (e) => new FetchError(e, url),
	});

	const handleResponse = (
		response: Response,
	): Effect.Effect<T, FetchError | ApiError> => {
		return Effect.tryPromise({
			try: () => response.body.json() as Promise<T>,
			catch: (e) => new FetchError(e, url),
		});
	};

	return fetchEffect.pipe(
		Effect.flatMap(handleResponse),
		Effect.tap(() => Effect.log("Request processed")),
		Effect.retry({
			times: 5,
			schedule: Duration.seconds(0.5).pipe(Schedule.exponential),
		}),
		Effect.tapError(() => Effect.logError("Last.fm fetch failed")),
	);
};

// Last.fm API functions
export const createLastfmService = ({ apiKey, user }: LastfmConfig) => {
	const getRecentTracks = (limit = 50) => {
		const url = buildUrl(
			"user.getrecenttracks",
			{
				user,
				limit: limit.toString(),
				extended: "1",
			},
			apiKey,
		);

		return fetchJson<{ recenttracks?: { track?: LastfmTrack[] } }>(url).pipe(
			Effect.flatMap((res) =>
				Array.isArray(res?.recenttracks?.track)
					? Effect.succeed(res.recenttracks.track)
					: Effect.fail(new ApiError("Invalid recent tracks response", 502)),
			),
			Effect.catchTag("ApiError", (error) =>
				Effect.fail(
					new ApiError(
						`Failed to fetch recent tracks: ${error.message}`,
						error.status,
					),
				),
			),
		);
	};

	const getTopTracks = (period = "1month", limit = 10) => {
		const url = buildUrl(
			"user.gettoptracks",
			{
				user,
				period,
				limit: limit.toString(),
			},
			apiKey,
		);

		return fetchJson<{ toptracks?: { track?: LastfmTrack[] } }>(url).pipe(
			Effect.flatMap((res) =>
				Array.isArray(res?.toptracks?.track)
					? Effect.succeed(res.toptracks.track)
					: Effect.fail(new ApiError("Invalid top tracks response", 502)),
			),
			Effect.catchTag("ApiError", (error) =>
				Effect.fail(
					new ApiError(
						`Failed to fetch top tracks: ${error.message}`,
						error.status,
					),
				),
			),
		);
	};

	const getListeningData = (): Effect.Effect<
		LastfmResponse,
		FetchError | ApiError
	> =>
		Effect.gen(function* () {
			// Fetch both track types in parallel for better performance
			const [recentTracks, topMonthly] = yield* Effect.all(
				[getRecentTracks(50), getTopTracks("1month", 10)],
				{
					concurrency: "unbounded",
				},
			);

			const now = yield* Clock.currentTimeMillis;
			const threeDaysAgo = now - Duration.toMillis(Duration.days(3));

			return {
				recentTracks: recentTracks
					.filter((track) => track.date?.uts !== undefined)
					.slice(0, 15),
				frequentRecent: frequentTracksSince(recentTracks, threeDaysAgo),
				topMonthly,
			};
		});

	return {
		getListeningData,
	};
};
