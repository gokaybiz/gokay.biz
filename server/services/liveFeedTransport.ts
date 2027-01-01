import { Context, Duration, Effect, Layer, Schema } from "effect";
import { tlsRequest, type ClientConnection } from "~/../server/services/utils/tlsHandler";

export const LiveFeedStageSchema = Schema.Literals(["site-lookup", "media-list", "image-head"]);
export const LiveFeedFailureKindSchema = Schema.Literals(["http", "invalid-json", "invalid-schema", "timeout", "network", "tls", "unknown"]);
export type LiveFeedStage = Schema.Schema.Type<typeof LiveFeedStageSchema>;
export type LiveFeedFailureKind = Schema.Schema.Type<typeof LiveFeedFailureKindSchema>;

export class LiveFeedError extends Schema.TaggedError<LiveFeedError>()("LiveFeedError", {
	message: Schema.String,
	status: Schema.optional(Schema.Number),
	stage: Schema.optional(LiveFeedStageSchema),
	kind: Schema.optional(LiveFeedFailureKindSchema),
	code: Schema.optional(Schema.String),
}) {}

const safeCodes = new Set([
	"ECONNRESET", "ECONNREFUSED", "EHOSTUNREACH", "ENETUNREACH", "EAI_AGAIN", "ENOTFOUND", "ETIMEDOUT",
	"UND_ERR_CONNECT_TIMEOUT", "UND_ERR_HEADERS_TIMEOUT", "UND_ERR_BODY_TIMEOUT", "UND_ERR_SOCKET",
	"CERT_HAS_EXPIRED", "DEPTH_ZERO_SELF_SIGNED_CERT", "SELF_SIGNED_CERT_IN_CHAIN", "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
	"ERR_TLS_CERT_ALTNAME_INVALID", "ERR_SSL_WRONG_VERSION_NUMBER", "ERR_SSL_SSLV3_ALERT_HANDSHAKE_FAILURE",
]);

const recordLike = (value: unknown): Record<string, unknown> | undefined =>
	typeof value === "object" && value !== null ? value as Record<string, unknown> : undefined;

export const classifyVscoFailure = (cause: unknown): { kind: LiveFeedFailureKind; code?: string } => {
	let current = cause;
	for (let depth = 0; depth < 4; depth++) {
		const record = recordLike(current);
		if (!record) break;
		const code = typeof record.code === "string" && safeCodes.has(record.code) ? record.code : undefined;
		if (code) {
			if (code === "ETIMEDOUT" || code.includes("TIMEOUT")) return { kind: "timeout", code };
			if (code.startsWith("ERR_SSL_") || code.startsWith("ERR_TLS_") || code.startsWith("CERT_") || code.startsWith("DEPTH_") || code.startsWith("SELF_SIGNED") || code.startsWith("UNABLE_TO_VERIFY")) return { kind: "tls", code };
			return { kind: "network", code };
		}
		if (record.name === "TimeoutError") return { kind: "timeout" };
		current = record.cause;
	}
	return { kind: "unknown" };
};

export interface LiveFeedTransportService {
	readonly requestJson: (url: string, headers?: Record<string, string>, options?: { connection?: ClientConnection }) => Effect.Effect<unknown, LiveFeedError>;
	readonly head: (url: string, headers?: Record<string, string>) => Effect.Effect<string, LiveFeedError>;
}

const attemptTimeout = Duration.seconds(8);
const errorDrainLimit = 128 * 1024;
const errorDrainTimeoutMs = 100;

export class LiveFeedTransport extends Context.Service<LiveFeedTransport, LiveFeedTransportService>()(
	"gokay/live-feed/LiveFeedTransport",
) {
	static readonly live = LiveFeedTransport.layer();
	static layer(timeout = attemptTimeout) {
		const attempt = <A>(operation: string, run: (signal: AbortSignal) => Promise<A>) =>
			Effect.tryPromise({
				try: run,
				catch: (cause) => {
					if (cause instanceof LiveFeedError) return cause;
					return new LiveFeedError({ message: `${operation} failed`, ...classifyVscoFailure(cause) });
				},
			}).pipe(Effect.timeoutOrElse({
				duration: timeout,
				orElse: () => Effect.fail(new LiveFeedError({ message: `${operation} timed out`, kind: "timeout" })),
			}));

		return Layer.succeed(LiveFeedTransport, LiveFeedTransport.of({
			requestJson: (url, headers, options) => attempt("Upstream request", async (signal) => {
				const response = await tlsRequest(url, { headers, signal }, options ?? {});
				if (response.statusCode < 200 || response.statusCode >= 300) {
					// Drain small bodies for connection reuse. Cleanup must not mask a known HTTP status.
					void response.body.dump({
						limit: errorDrainLimit,
						signal: AbortSignal.timeout(errorDrainTimeoutMs),
					}).catch(() => undefined);
					throw new LiveFeedError({ message: "Upstream request failed", status: response.statusCode, kind: "http" });
				}
				try {
					return await response.body.json();
				} catch (cause) {
					if (cause instanceof SyntaxError) throw new LiveFeedError({ message: "Invalid upstream JSON", kind: "invalid-json" });
					throw cause;
				}
			}),
			head: (url, headers) => attempt("Media redirect", async (signal) => {
				const response = await fetch(url, { method: "HEAD", redirect: "follow", signal, headers });
				if (!response.ok) throw new LiveFeedError({ message: "Media redirect failed", status: response.status, kind: "http" });
				return response.url;
			}),
		}));
	}
}

export const decodeUpstream = <S extends Schema.Constraint>(schema: S) => {
	const decode = Schema.decodeUnknownEffect(schema);
	return (input: unknown): Effect.Effect<S["Type"], LiveFeedError, S["DecodingServices"]> =>
		decode(input).pipe(
			Effect.mapError(() => new LiveFeedError({ message: "Invalid upstream response", kind: "invalid-schema" })),
		);
};
