import { LiveFeedError, type LiveFeedFailureKind, type LiveFeedStage } from "./liveFeedTransport";

const safeCodes = new Set([
	"ECONNRESET", "ECONNREFUSED", "EHOSTUNREACH", "ENETUNREACH", "EAI_AGAIN", "ENOTFOUND", "ETIMEDOUT",
	"UND_ERR_CONNECT_TIMEOUT", "UND_ERR_HEADERS_TIMEOUT", "UND_ERR_BODY_TIMEOUT", "UND_ERR_SOCKET",
	"CERT_HAS_EXPIRED", "DEPTH_ZERO_SELF_SIGNED_CERT", "SELF_SIGNED_CERT_IN_CHAIN", "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
	"ERR_TLS_CERT_ALTNAME_INVALID", "ERR_SSL_WRONG_VERSION_NUMBER", "ERR_SSL_SSLV3_ALERT_HANDSHAKE_FAILURE",
]);

export const stageVscoFailure = (error: LiveFeedError, stage: LiveFeedStage): LiveFeedError =>
	new LiveFeedError({ message: error.message, status: error.status, stage, kind: error.kind, code: error.code });

export const logVscoFailure = (error: unknown): void => {
	if (!(error instanceof LiveFeedError)) return;
	const stage: LiveFeedStage = error.stage === "site-lookup" || error.stage === "media-list" || error.stage === "image-head" ? error.stage : "media-list";
	const kind: LiveFeedFailureKind = error.kind === "http" || error.kind === "invalid-json" || error.kind === "invalid-schema" || error.kind === "timeout" || error.kind === "network" || error.kind === "tls" ? error.kind : "unknown";
	const status = typeof error.status === "number" && Number.isInteger(error.status) && error.status >= 100 && error.status <= 599 ? error.status : undefined;
	const code = typeof error.code === "string" && safeCodes.has(error.code) ? error.code : undefined;
	console.warn({
		event: "vsco.request_failed",
		stage,
		kind,
		...(status === undefined ? {} : { status }),
		...(code === undefined ? {} : { code }),
		node: process.versions.node,
		openssl: process.versions.openssl,
	});
};
