// tlsHandler.ts
import { Agent, buildConnector, interceptors, request, setGlobalDispatcher, type Dispatcher } from "undici";
import { constants as cryptoConstants } from "node:crypto";

export interface ChromeClientProfile {
	version: string;
	platform: "macOS" | "Windows";
	locale: string;
}

export const defaultChromeProfile: ChromeClientProfile = {
	version: "154",
	platform: "macOS",
	locale: "en-US",
};

const CHROME_UA_TEMPLATE: Record<ChromeClientProfile["platform"], string> = {
	macOS:
		"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/{v}.0.0.0 Safari/537.36",
	Windows:
		"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/{v}.0.0.0 Safari/537.36",
};

const CHROME_PLATFORM: Record<ChromeClientProfile["platform"], string> = {
	macOS: '"macOS"',
	Windows: '"Windows"',
};

/* ---------------------------------------------------------------- */
/* TLS                                                               */
/* ---------------------------------------------------------------- */

// TLS 1.3 first, then 1.2.
const CHROME_CIPHER_SUITES = [
	"TLS_AES_128_GCM_SHA256",
	"TLS_AES_256_GCM_SHA384",
	"TLS_CHACHA20_POLY1305_SHA256",
	"ECDHE-ECDSA-AES128-GCM-SHA256",
	"ECDHE-RSA-AES128-GCM-SHA256",
	"ECDHE-ECDSA-AES256-GCM-SHA384",
	"ECDHE-RSA-AES256-GCM-SHA384",
	"ECDHE-ECDSA-CHACHA20-POLY1305",
	"ECDHE-RSA-CHACHA20-POLY1305",
	"ECDHE-RSA-AES128-SHA",
	"ECDHE-RSA-AES256-SHA",
	"AES128-GCM-SHA256",
	"AES256-GCM-SHA384",
	"AES128-SHA",
	"AES256-SHA",
].join(":");

// Chrome: ECDSA/RSA PSS/PKCS1 in its order (ML-DSA entries skipped, OpenSSL can't encode them).
const CHROME_SIGNATURE_ALGORITHMS = [
	"ECDSA+SHA256",
	"RSA-PSS+SHA256",
	"RSA+SHA256",
	"ECDSA+SHA384",
	"RSA-PSS+SHA384",
	"RSA+SHA384",
	"RSA-PSS+SHA512",
	"RSA+SHA512",
].join(":");

const opensslSupportsMlKem = (): boolean => {
	const [major = 0, minor = 0] = (process.versions.openssl ?? "0.0")
		.split(".")
		.map(Number);
	return major > 3 || (major === 3 && minor >= 5);
};

const chromeConnectorOptions = {
	ciphers: CHROME_CIPHER_SUITES,
	sigalgs: CHROME_SIGNATURE_ALGORITHMS,
	ecdhCurve: opensslSupportsMlKem()
		? "X25519MLKEM768:X25519:P-256:P-384"
		: "X25519:P-256:P-384",
	minVersion: "TLSv1.2",
	maxVersion: "TLSv1.3",
	requestOCSP: true,
	maxCachedSessions: 300,
	secureOptions:
		cryptoConstants.SSL_OP_NO_COMPRESSION | cryptoConstants.SSL_OP_NO_SSLv3,
} satisfies buildConnector.BuildOptions;

// VSCO Android 508: TLS 1.2 only with OkHttp's six ECDHE-RSA suites.
const ANDROID_CIPHER_SUITES = [
	"ECDHE-RSA-AES128-GCM-SHA256",
	"ECDHE-RSA-AES128-SHA256",
	"ECDHE-RSA-AES256-GCM-SHA384",
	"ECDHE-RSA-AES256-SHA384",
	"ECDHE-RSA-AES128-SHA",
	"ECDHE-RSA-AES256-SHA",
].join(":");

const androidConnectorOptions = {
	ciphers: ANDROID_CIPHER_SUITES,
	ecdhCurve: "X25519:P-256:P-384",
	minVersion: "TLSv1.2",
	maxVersion: "TLSv1.2",
	secureOptions: cryptoConstants.SSL_OP_NO_COMPRESSION | cryptoConstants.SSL_OP_NO_SSLv3,
} satisfies buildConnector.BuildOptions;

/* ---------------------------------------------------------------- */
/* Headers — flat [name, value, ...] because that is what undici takes */
/* ---------------------------------------------------------------- */

export type ChromeRequestMode = "navigate" | "fetch";

const NAVIGATE_ACCEPT =
	"text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7";

function chromeHeaders(
	profile: ChromeClientProfile,
	mode: ChromeRequestMode,
	useH2: boolean,
	extra: { referer?: string; origin?: string } = {},
): string[] {
	const userAgent = CHROME_UA_TEMPLATE[profile.platform].replace("{v}", profile.version);
	const chUa = `"Chromium";v="${profile.version}", "Google Chrome";v="${profile.version}", "Not A(Brand";v="99"`;
	const navigate = mode === "navigate";

	const headers = navigate
		? [
			"sec-ch-ua", chUa,
			"sec-ch-ua-mobile", "?0",
			"sec-ch-ua-platform", CHROME_PLATFORM[profile.platform],
			"upgrade-insecure-requests", "1",
			"user-agent", userAgent,
			"accept", NAVIGATE_ACCEPT,
			"sec-fetch-site", extra.referer ? "same-origin" : "none",
			"sec-fetch-mode", "navigate",
			"sec-fetch-user", "?1",
			"sec-fetch-dest", "document",
		]
		: [
			"accept", "*/*",
			"sec-ch-ua", chUa,
			"sec-ch-ua-mobile", "?0",
			"sec-ch-ua-platform", CHROME_PLATFORM[profile.platform],
			"sec-fetch-site", extra.referer ? "same-origin" : "cross-site",
			"sec-fetch-mode", "cors",
			"sec-fetch-dest", "empty",
			"user-agent", userAgent,
		];

	if (!navigate && extra.referer) headers.push("referer", extra.referer);
	if (!navigate && extra.origin) headers.push("origin", extra.origin);

	headers.push("accept-encoding", "gzip, deflate, br, zstd");
	headers.push("accept-language", `${profile.locale},en;q=0.9`);

	// Chrome only emits the RFC 9218 priority header on h2/h3.
	if (useH2) headers.push("priority", navigate ? "u=0, i" : "u=1, i");

	return headers;
}

function toPairs(
	user: Dispatcher.RequestOptions["headers"],
): Array<[string, string]> {
	if (!user) return [];
	if (user instanceof Headers) return [...user.entries()];

	if (Array.isArray(user)) {
		const flat = user as unknown[];
		if (flat.length > 0 && typeof flat[0] === "string") {
			const out: Array<[string, string]> = [];
			for (let i = 0; i < flat.length; i += 2) {
				out.push([String(flat[i]), String(flat[i + 1])]);
			}
			return out;
		}
		return (flat as Array<[string, string]>).map(([k, v]) => [k, String(v)]);
	}

	return Object.entries(user as Record<string, string>);
}

/** User-supplied headers win, but keep the default ordering for everything else. */
function mergeHeaders(
	defaults: string[],
	user: Dispatcher.RequestOptions["headers"],
): string[] {
	const overrides = new Map<string, string>();
	for (const [k, v] of toPairs(user)) overrides.set(k.toLowerCase(), v);

	const out: string[] = [];
	for (let i = 0; i < defaults.length; i += 2) {
		const k = defaults[i]!;
		const v = defaults[i + 1]!;
		const override = overrides.get(k);
		if (override === undefined) {
			out.push(k, v);
		} else {
			out.push(k, override);
			overrides.delete(k);
		}
	}
	for (const [k, v] of overrides) out.push(k, v);
	return out;
}

/* ---------------------------------------------------------------- */
/* Dispatchers                                                       */
/* ---------------------------------------------------------------- */

export type ClientConnection = "chrome" | "android";

export interface TlsRequestOptions {
	/** Header/User-Agent identity used by the Chrome connection. */
	chromeProfile?: ChromeClientProfile;
	/** TLS + default header profile. Defaults to Chrome. */
	connection?: ClientConnection;
	/** Prefer h2. Turn off for targets that mishandle undici's h2 frames. */
	useH2?: boolean;
	/** Header shape: full document navigation, or a fetch/XHR-style request. */
	mode?: ChromeRequestMode;
	referer?: string;
	origin?: string;
}

const POOL_TIMEOUTS = {
	keepAliveTimeout: 30_000,
	keepAliveMaxTimeout: 300_000,
	headersTimeout: 10_000,
	bodyTimeout: 10_000,
} as const;

const createAgentPool = (connectorOptions: buildConnector.BuildOptions, connections: number) => {
	const agent = (allowH2: boolean) => new Agent({
		// buildConnector must see allowH2 so ALPN matches the agent's protocol mode.
		connect: buildConnector({ ...connectorOptions, allowH2 }),
		allowH2,
		connections,
		...POOL_TIMEOUTS,
	});
	return { h2: agent(true), h1: agent(false) };
};

const chromePool = createAgentPool(chromeConnectorOptions, 32);
const androidPool = createAgentPool(androidConnectorOptions, 16);
const pools: Record<ClientConnection, typeof chromePool> = {
	chrome: chromePool,
	android: androidPool,
};

setGlobalDispatcher(chromePool.h2);

const responseDecompression = interceptors.decompress({ maxSize: 16 * 1024 * 1024 });

export async function tlsRequest(
	url: string,
	opts: Parameters<typeof request>[1] = {},
	options: TlsRequestOptions | ChromeRequestMode = {},
) {
	const normalized: TlsRequestOptions =
		typeof options === "string" ? { mode: options } : options;

	const useH2 = normalized.useH2 ?? true;
	const connection = normalized.connection ?? "chrome";
	const pool = pools[connection];
	const dispatcher = opts.dispatcher ?? (useH2 ? pool.h2 : pool.h1);
	const defaults = connection === "android"
		? ["accept-encoding", "gzip"]
		: chromeHeaders(
			normalized.chromeProfile ?? defaultChromeProfile,
			normalized.mode ?? "fetch",
			useH2,
			normalized,
		);

	return request(url, {
		...opts,
		headers: mergeHeaders(defaults, opts.headers),
		dispatcher: dispatcher.compose(responseDecompression),
	});
}
