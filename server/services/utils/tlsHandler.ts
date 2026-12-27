// tlsHandler.ts
import { constants } from "node:crypto";
import { Agent, buildConnector, request, setGlobalDispatcher } from "undici";

const ciphers = [
	"TLS_AES_128_GCM_SHA256",
	"TLS_CHACHA20_POLY1305_SHA256",
	"TLS_AES_256_GCM_SHA384",
	"ECDHE-ECDSA-AES128-GCM-SHA256",
	"ECDHE-RSA-AES128-GCM-SHA256",
	"ECDHE-ECDSA-CHACHA20-POLY1305",
	"ECDHE-RSA-CHACHA20-POLY1305",
	"ECDHE-ECDSA-AES256-GCM-SHA384",
	"ECDHE-RSA-AES256-GCM-SHA384",
	"AES128-GCM-SHA256",
	"AES256-GCM-SHA384",
].join(":");

const ecdhCurve = "X25519:P-256:P-384:P-521";
const poolOptions = {
	connections: 32,
	keepAliveTimeout: 30_000,
	keepAliveMaxTimeout: 300_000,
	headersTimeout: 10_000,
	bodyTimeout: 10_000,
};

export interface TlsHandlerOptions {
	useH2?: boolean;
}

export function createTlsAgent({ useH2 = true }: TlsHandlerOptions = {}): Agent {
	const connector = buildConnector({
		allowH2: useH2,
		ciphers,
		ecdhCurve,
		minVersion: "TLSv1.2",
		maxVersion: "TLSv1.3",
		requestOCSP: true,
		maxCachedSessions: 300,
		secureOptions: constants.SSL_OP_NO_COMPRESSION | constants.SSL_OP_NO_SSLv3,
	});
	return new Agent({ ...poolOptions, allowH2: useH2, connect: connector });
}

const agent = createTlsAgent();
const http1Agent = createTlsAgent({ useH2: false });
setGlobalDispatcher(agent);

export async function tlsRequest(
	url: string,
	opts: Parameters<typeof request>[1] = {},
	tlsOptions: TlsHandlerOptions = {},
) {
	return request(url, {
		...opts,
		dispatcher: opts.dispatcher ?? (tlsOptions.useH2 === false ? http1Agent : agent),
	});
}
