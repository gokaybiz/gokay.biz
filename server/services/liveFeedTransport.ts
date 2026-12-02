import { Context, Effect, Layer, Schema } from "effect";
import { tlsRequest } from "~/../server/services/utils/tlsHandler";

export class LiveFeedError extends Schema.TaggedError<LiveFeedError>()("LiveFeedError", {
	message: Schema.String,
	status: Schema.optional(Schema.Number),
}) {}

export interface LiveFeedTransportService {
	readonly requestJson: (url: string, headers?: Record<string, string>) => Effect.Effect<unknown, LiveFeedError>;
	readonly head: (url: string, headers?: Record<string, string>) => Effect.Effect<string, LiveFeedError>;
}

export class LiveFeedTransport extends Context.Service<LiveFeedTransport, LiveFeedTransportService>()(
	"gokay/live-feed/LiveFeedTransport",
) {
	static readonly live = Layer.succeed(LiveFeedTransport, LiveFeedTransport.of({
		requestJson: (url, headers) => Effect.tryPromise({
			try: async (signal) => {
				const response = await tlsRequest(url, { headers, signal });
				if (response.statusCode < 200 || response.statusCode >= 300) {
					await response.body.dump({ limit: 131072, signal });
					throw new LiveFeedError({ message: "Upstream request failed", status: response.statusCode });
				}
				return await response.body.json();
			},
			catch: (cause) => cause instanceof LiveFeedError
				? cause
				: new LiveFeedError({ message: "Upstream request failed" }),
		}),
		head: (url, headers) => Effect.tryPromise({
			try: async (signal) => {
				const response = await fetch(url, { method: "HEAD", redirect: "follow", signal, headers });
				if (!response.ok) throw new LiveFeedError({ message: "Media redirect failed", status: response.status });
				return response.url;
			},
			catch: (cause) => cause instanceof LiveFeedError
				? cause
				: new LiveFeedError({ message: "Media redirect failed" }),
		}),
	}));
}

export const decodeUpstream = <S extends Schema.Constraint>(schema: S) => {
	const decode = Schema.decodeUnknownEffect(schema);
	return (input: unknown): Effect.Effect<S["Type"], LiveFeedError, S["DecodingServices"]> =>
		decode(input).pipe(
			Effect.mapError(() => new LiveFeedError({ message: "Invalid upstream response" })),
		);
};
