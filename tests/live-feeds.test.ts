import assert from "node:assert/strict";
import { createServer, type IncomingHttpHeaders } from "node:http";
import { test } from "node:test";
import { Duration, Effect, Layer } from "effect";
import { createEvent } from "h3";
import { runNitroFeed } from "../server/services/nitroFeed";
import { loadPhotos, loadSongs, presentPhotos, presentSongs } from "../server/services/liveFeeds";
import { classifyVscoFailure, LiveFeedError, LiveFeedTransport, type LiveFeedTransportService } from "../server/services/liveFeedTransport";
import { createVscoService, resolveVscoUsername } from "../server/services/vsco";
import { normalizeVscoMediaUrl, vscoMediaHeaders } from "../server/services/vscoHttp";
import type { ClientConnection } from "../server/services/utils/tlsHandler";
import { logVscoFailure } from "../server/services/vscoDiagnostics";

const withTransport = <A, E>(program: Effect.Effect<A, E, LiveFeedTransport>, service: LiveFeedTransportService) =>
	Effect.runPromise(program.pipe(Effect.provide(Layer.succeed(LiveFeedTransport, LiveFeedTransport.of(service)))));

const track = (name: string) => ({
	name,
	artist: { name: "artist-name", mbid: "artist-id", url: "https://last.fm/artist" },
	url: "https://last.fm/track",
	playcount: "23",
	listeners: "12",
	image: [],
});

test("Last.fm decodes string counts and returns the established songs envelope", async () => {
	const service: LiveFeedTransportService = {
		requestJson: (url) => Effect.succeed(url.includes("getrecenttracks")
			? { recenttracks: { track: [{ ...track("hyphen-title"), date: { uts: "0", text: "now" } }] } }
			: { toptracks: { track: [track("popular")] } }),
		head: (url) => Effect.succeed(url),
	};
	const result = await withTransport(loadSongs("api-key", "user-name"), service);
	assert.equal(result.topMonthly[0]?.playcount, 23);
	assert.equal(result.topMonthly[0]?.listeners, 12);
	assert.equal(result.recentTracks[0]?.name, "hyphen-title");
	assert.deepEqual(Object.keys(result).sort(), ["frequentRecent", "recentTracks", "topMonthly"]);
});

test("Last.fm upstream error envelopes use the shared empty presenter", async () => {
	const service: LiveFeedTransportService = {
		requestJson: () => Effect.succeed({ error: 6, message: "Invalid parameters" }),
		head: (url) => Effect.succeed(url),
	};
	assert.deepEqual(await withTransport(presentSongs(loadSongs("key", "user")), service), {
		recentTracks: [], frequentRecent: [], topMonthly: [],
	});
});

test("presenters distinguish upstream failures from legitimate empty successes", async () => {
	const failedSongs: LiveFeedError[] = [];
	const failedPhotos: LiveFeedError[] = [];
	const error = new LiveFeedError({ message: "upstream unavailable", kind: "network" });
	assert.deepEqual(await Effect.runPromise(presentSongs(Effect.fail(error), (failure) => { failedSongs.push(failure); })), {
		recentTracks: [], frequentRecent: [], topMonthly: [],
	});
	assert.deepEqual(await Effect.runPromise(presentPhotos(Effect.fail(error), (failure) => { failedPhotos.push(failure); })), []);
	assert.deepEqual(failedSongs, [error]);
	assert.deepEqual(failedPhotos, [error]);

	const successfulEmptySongs = await Effect.runPromise(presentSongs(Effect.succeed({
		recentTracks: [], frequentRecent: [], topMonthly: [],
	}), () => { assert.fail("empty success must not be marked unavailable"); }));
	const successfulEmptyPhotos = await Effect.runPromise(presentPhotos(Effect.succeed([]), () => {
		assert.fail("empty success must not be marked unavailable");
	}));
	assert.deepEqual(successfulEmptySongs, { recentTracks: [], frequentRecent: [], topMonthly: [] });
	assert.deepEqual(successfulEmptyPhotos, []);
});

test("Nitro marks only failed feeds, removes the listener and interrupts on disconnect", { timeout: 5000 }, async () => {
	const started = Promise.withResolvers<void>();
	const stopped = Promise.withResolvers<void>();
	const finished = Promise.withResolvers<void>();
	const server = createServer(async (req, res) => {
		const before = res.listenerCount("close");
		try {
			const result = await runNitroFeed(createEvent(req, res), unavailable => {
				if (req.url === "/empty") return presentPhotos(Effect.succeed([]), unavailable);
				if (req.url === "/failure") return presentPhotos(Effect.fail(new LiveFeedError({ message: "offline" })), unavailable);
				return Effect.promise<never>(signal => new Promise(() => {
					signal.addEventListener("abort", () => stopped.resolve(), { once: true });
					started.resolve();
				}));
			});
			assert.equal(res.listenerCount("close"), before);
			if (!res.destroyed) res.end(JSON.stringify(result));
			else finished.resolve();
		} catch (error) {
			finished.reject(error);
			res.destroy();
		}
	});
	await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
	try {
		const address = server.address();
		assert.ok(address && typeof address !== "string");
		const origin = `http://127.0.0.1:${address.port}`;
		for (const path of ["/empty", "/failure"]) {
			const response = await fetch(origin + path);
			assert.equal(response.status, 200);
			assert.equal(response.headers.get("X-Feed-Status"), path === "/failure" ? "unavailable" : null);
			assert.deepEqual(await response.json(), []);
		}
		const controller = new AbortController();
		const pending = fetch(origin + "/pending", { signal: controller.signal });
		await started.promise;
		controller.abort();
		await assert.rejects(pending);
		await Promise.all([stopped.promise, finished.promise]);
	} finally {
		server.closeAllConnections();
		await new Promise<void>(resolve => server.close(() => resolve()));
	}
});

test("invalid upstream Last.fm shapes use the shared empty presenter", async () => {
	const service: LiveFeedTransportService = {
		requestJson: () => Effect.succeed({ recenttracks: { track: "not-an-array" } }),
		head: (url) => Effect.succeed(url),
	};
	assert.deepEqual(await withTransport(presentSongs(loadSongs("key", "user")), service), {
		recentTracks: [], frequentRecent: [], topMonthly: [],
	});
});

test("VSCO filters non-image/video rows, falls back to upload date and terminates repeated cursors", async () => {
	const calls: string[] = [];
	const redirects: string[] = [];
	const service: LiveFeedTransportService = {
		requestJson: (url) => {
			calls.push(url);
			if (url.includes("/sites?")) return Effect.succeed({ sites: [{ id: 8 }] });
			if (url.includes("cursor=next")) return Effect.succeed({
				media: [{ type: "image", image: { responsive_url: "//im.vsco.co/aws-us-west-2/photo-two.jpg", upload_date: 20 } }],
				previous_cursor: "next",
			});
			return Effect.succeed({
				media: [
					{ type: "video", image: { responsive_url: "https://im.vsco.co/video.jpg", upload_date: 30 } },
					{ type: "image", image: { responsive_url: "im.vsco.co/photo-one.jpg", capture_date: 10, is_video: false } },
					{ type: "image", image: { responsive_url: "im.vsco.co/incomplete.jpg" } },
					{ type: "text" },
					{ type: "video", image: null },
				],
				previous_cursor: "next",
			});
		},
		head: (url, headers) => {
			redirects.push(url);
			assert.match(headers?.["User-Agent"] ?? "", /^com\.vsco\.cam\//);
			assert.equal(headers?.["x-client-platform"], "android");
			assert.equal(headers?.["x-client-build"], "3036858");
			assert.equal(headers?.["x-client-locale"], "en-US");
			assert.equal(headers?.Accept, "*/*");
			assert.equal(headers?.Referer, undefined);
			assert.equal(headers?.["Sec-Fetch-Dest"], undefined);
			assert.equal(headers?.Authorization, undefined);
			return Effect.succeed(url.replace("im.vsco.co", "img.vsco.co"));
		},
	};
	const result = await withTransport(presentPhotos(loadPhotos("gokaybiz")), service);
	assert.deepEqual(result, [
		{ photo_url: "https://img.vsco.co/aws-us-west-2/photo-two.jpg", date: 20 },
		{ photo_url: "https://img.vsco.co/photo-one.jpg", date: 10 },
	]);
	assert.equal(calls.filter((url) => url.includes("medias/profile")).length, 2);
	assert.deepEqual(redirects.sort(), ["https://im.vsco.co/aws-us-west-2/photo-two.jpg", "https://im.vsco.co/photo-one.jpg"]);
});

test("VSCO service caches successful site IDs per instance and sends auth on both requests", async () => {
	const calls: Array<{ url: string; headers?: Record<string, string>; options?: { connection?: ClientConnection } }> = [];
	const service: LiveFeedTransportService = {
		requestJson: (url, headers, options) => {
			calls.push({ url, headers, options });
			return Effect.succeed(url.includes("/sites?")
				? { sites: [{ id: calls.length }] }
				: { media: [], previous_cursor: null });
		},
		head: (url) => Effect.succeed(url),
	};
	const first = createVscoService({ username: "first-user" });
	await withTransport(first.getImages(), service);
	await withTransport(first.getImages(), service);
	const second = createVscoService({ username: "second-user" });
	await withTransport(second.getImages(), service);

	assert.equal(calls.filter(({ url }) => url.includes("/sites?")).length, 2);
	assert.equal(calls.filter(({ url }) => url.includes("medias/profile")).length, 3);
	assert.ok(calls.every(({ headers }) => headers?.Authorization === "Bearer 7356455548d0a1d886db010883388d08be84d0c9"));
	assert.ok(calls.every(({ headers }) => headers?.["x-client-platform"] === "android" && headers?.Origin === undefined));
	assert.ok(calls.every(({ headers }) => headers?.["x-client-build"] === "3036858" && headers?.["x-client-locale"] === "en-US"));
	assert.ok(calls.every(({ options }) => options?.connection === "android"));
	for (const { headers } of calls) {
		assert.match(headers?.["User-Agent"] ?? "", /^com\.vsco\.cam\/3036858-508 /);
		assert.match(headers?.Accept ?? "", /application\/json/);
		assert.equal(headers?.["Sec-Fetch-Mode"], undefined);
		assert.equal(headers?.Referer, undefined);
	}
	assert.ok(calls.some(({ url }) => url.includes("subdomain=first-user")));
	assert.ok(calls.some(({ url }) => url.includes("subdomain=second-user")));
});

test("cancellation interrupts an in-flight production Last.fm request", async () => {
	const controller = new AbortController();
	let cancellationObserved = false;
	const service: LiveFeedTransportService = {
		requestJson: () => Effect.tryPromise({
			try: (signal) => new Promise(() => signal.addEventListener("abort", () => { cancellationObserved = true; }, { once: true })),
			catch: () => new LiveFeedError({ message: "unexpected fake transport failure" }),
		}),
		head: (url) => Effect.succeed(url),
	};
	const running = Effect.runPromise(
		presentSongs(loadSongs("key", "user")).pipe(Effect.provide(Layer.succeed(LiveFeedTransport, LiveFeedTransport.of(service)))),
		{ signal: controller.signal },
	);
	await new Promise((resolve) => setTimeout(resolve, 0));
	controller.abort();
	await assert.rejects(running);
	assert.equal(cancellationObserved, true);
});

test("VSCO Netlify failure observer logs one sanitized record for each stage and preserves the empty response", async () => {
	const secret = "private-secret-marker";
	const records: unknown[] = [];
	const originalWarn = console.warn;
	console.warn = (record?: unknown) => { records.push(record); };
	try {
		const failure = (message: string, extra: Partial<ConstructorParameters<typeof LiveFeedError>[0]> = {}) =>
			new LiveFeedError({ message, ...extra });
		const siteService: LiveFeedTransportService = {
			requestJson: () => Effect.fail(failure(`url=${secret}`, { status: 403, kind: "http" })),
			head: (url) => Effect.succeed(url),
		};
		assert.deepEqual(await withTransport(presentPhotos(loadPhotos(secret), logVscoFailure), siteService), []);
		const mediaService: LiveFeedTransportService = {
			requestJson: (url) => Effect.succeed(url.includes("/sites?") ? { sites: [{ id: 8 }] } : { media: "invalid" }),
			head: (url) => Effect.succeed(url),
		};
		assert.deepEqual(await withTransport(presentPhotos(loadPhotos("user"), logVscoFailure), mediaService), []);
		const imageService: LiveFeedTransportService = {
			requestJson: (url) => Effect.succeed(url.includes("/sites?") ? { sites: [{ id: 8 }] } : { media: [{ type: "image", image: { responsive_url: "https://im.vsco.co/secret", upload_date: 1 } }] }),
			head: () => Effect.fail(failure(`${secret} at https://private.invalid`, { kind: "network", code: `ERR_SSL_${secret}` })),
		};
		assert.deepEqual(await withTransport(presentPhotos(loadPhotos("user"), logVscoFailure), imageService), []);
		assert.equal(records.length, 3);
		assert.deepEqual(records.map((record) => (record as { stage: string }).stage), ["site-lookup", "media-list", "image-head"]);
		assert.equal((records[0] as { status: number }).status, 403);
		const serialized = JSON.stringify(records);
		assert.equal(serialized.includes(secret), false);
		assert.equal(serialized.includes("private.invalid"), false);
		assert.equal(serialized.includes("ERR_SSL_"), false);
		assert.ok(records.every((record) => (record as { event: string }).event === "vsco.request_failed"));
	} finally {
		console.warn = originalWarn;
	}
});

test("VSCO presenter default is silent on success and empty results", async () => {
	let observed = 0;
	const service: LiveFeedTransportService = {
		requestJson: (url) => Effect.succeed(url.includes("/sites?") ? { sites: [{ id: 8 }] } : { media: [], previous_cursor: null }),
		head: (url) => Effect.succeed(url),
	};
	const result = await withTransport(presentPhotos(loadPhotos("user"), () => { observed++; }), service);
	assert.deepEqual(result, []);
	assert.equal(observed, 0);
	assert.deepEqual(await withTransport(presentPhotos(Effect.succeed([])), service), []);
});

test("VSCO diagnostics classify only allowlisted nested network and timeout codes", async () => {
	assert.deepEqual(classifyVscoFailure({ cause: { code: "ECONNRESET" } }), { kind: "network", code: "ECONNRESET" });
	assert.deepEqual(classifyVscoFailure({ cause: { code: "ETIMEDOUT" } }), { kind: "timeout", code: "ETIMEDOUT" });
	assert.deepEqual(classifyVscoFailure({ cause: { code: "ERR_SSL_SSLV3_ALERT_HANDSHAKE_FAILURE" } }), { kind: "tls", code: "ERR_SSL_SSLV3_ALERT_HANDSHAKE_FAILURE" });
	assert.deepEqual(classifyVscoFailure({ cause: { code: "ERR_SSL_private-secret-marker" } }), { kind: "unknown" });
	assert.deepEqual(classifyVscoFailure({ code: "PRIVATE_SECRET", name: "Error" }), { kind: "unknown" });
});

test("VSCO diagnostics retain invalid JSON classification without body text", () => {
	const records: unknown[] = [];
	const originalWarn = console.warn;
	console.warn = (record?: unknown) => { records.push(record); };
	try { logVscoFailure(new LiveFeedError({ message: "secret body", stage: "media-list", kind: "invalid-json" })); }
	finally { console.warn = originalWarn; }
	assert.deepEqual(records.map((record) => ({ stage: (record as { stage: string }).stage, kind: (record as { kind: string }).kind })), [{ stage: "media-list", kind: "invalid-json" }]);
	assert.equal(JSON.stringify(records).includes("secret body"), false);
});

test("native JSON transport distinguishes invalid JSON from an interrupted response body", async () => {
	const secret = "private-response-body-marker";
	const server = createServer((request, response) => {
		response.writeHead(200, { "Content-Type": "application/json" });
		if (request.url === "/invalid") {
			response.end(secret);
			return;
		}
		response.write(`{\"private\":\"${secret}`);
		setTimeout(() => response.destroy(), 10);
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	try {
		const address = server.address();
		assert.ok(address && typeof address === "object");
		const origin = `http://127.0.0.1:${address.port}`;
		const requestFailure = (path: string) => Effect.runPromise(Effect.gen(function* () {
			const transport = yield* LiveFeedTransport;
			return yield* transport.requestJson(`${origin}${path}`).pipe(Effect.match({
				onSuccess: () => undefined,
				onFailure: (error) => error,
			}));
		}).pipe(Effect.provide(LiveFeedTransport.live)));
		const invalid = await requestFailure("/invalid");
		assert.equal(invalid?.kind, "invalid-json");
		const interrupted = await requestFailure("/interrupted");
		assert.equal(interrupted?.kind, "network");
		assert.equal(interrupted?.code, "UND_ERR_SOCKET");
		assert.equal(JSON.stringify([invalid, interrupted]).includes(secret), false);
	} finally {
		server.closeAllConnections();
		await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
	}
});

test("VSCO default presenter remains silent on failure", async () => {
	let logged = 0;
	const originalWarn = console.warn;
	console.warn = () => { logged++; };
	try {
		assert.deepEqual(await Effect.runPromise(presentPhotos(Effect.fail(new LiveFeedError({
			message: "private-failure", stage: "site-lookup", kind: "http", status: 403,
		}))).pipe(Effect.provide(LiveFeedTransport.live))), []);
		assert.equal(logged, 0);
	} finally {
		console.warn = originalWarn;
	}
});

test("VSCO diagnostic boundary rejects arbitrary metadata and allows known nested transport codes", () => {
	const malicious = new LiveFeedError({ message: "secret body https://private.invalid", stage: "image-head", kind: "tls", code: "ERR_SSL_private-secret-marker" });
	const records: unknown[] = [];
	const originalWarn = console.warn;
	console.warn = (record?: unknown) => { records.push(record); };
	try { logVscoFailure(malicious); } finally { console.warn = originalWarn; }
	assert.equal(JSON.stringify(records).includes("private-secret-marker"), false);
	assert.equal((records[0] as { code?: string }).code, undefined);
});

test("VSCO cancellation remains interruption and does not invoke the failure observer", async () => {
	const controller = new AbortController();
	let observed = 0;
	const service: LiveFeedTransportService = {
		requestJson: () => Effect.tryPromise({ try: (signal) => new Promise(() => signal.addEventListener("abort", () => undefined, { once: true })), catch: () => new LiveFeedError({ message: "cancelled" }) }),
		head: (url) => Effect.succeed(url),
	};
	const running = Effect.runPromise(presentPhotos(loadPhotos("user"), () => { observed++; }).pipe(Effect.provide(Layer.succeed(LiveFeedTransport, LiveFeedTransport.of(service)))), { signal: controller.signal });
	await new Promise((resolve) => setTimeout(resolve, 0));
	controller.abort();
	await assert.rejects(running);
	assert.equal(observed, 0);
});

test("VSCO site lookup failures retry without poisoning later lookups", async () => {
	let attempts = 0;
	const service: LiveFeedTransportService = {
		requestJson: () => Effect.suspend(() => {
			attempts++;
			return attempts === 1
				? Effect.fail(new LiveFeedError({ message: "temporary upstream failure" }))
				: Effect.succeed({ sites: [] });
		}),
		head: (url) => Effect.succeed(url),
	};
	assert.deepEqual(await withTransport(presentPhotos(loadPhotos("retry-user")), service), []);
	assert.equal(attempts, 2);
});

test("JSON terminal failures execute once and transient failures have two retries", async () => {
	for (const [kind, status, expected] of [
		["http", 403, 1], ["http", 429, 1], ["tls", undefined, 1], ["timeout", undefined, 1],
		["invalid-json", undefined, 1], ["http", 503, 3],
	] as const) {
		let attempts = 0;
		const service: LiveFeedTransportService = {
			requestJson: () => Effect.suspend(() => {
				attempts++;
				return Effect.fail(new LiveFeedError({ message: "fixture", status, kind }));
			}),
			head: (url) => Effect.succeed(url),
		};
		assert.deepEqual(await withTransport(presentPhotos(loadPhotos("fixture")), service), []);
		assert.equal(attempts, expected, `${kind} ${status}`);
	}
});

test("JSON recovers after a transient 503 and requests the media list once", async () => {
	let lookups = 0;
	let lists = 0;
	const service: LiveFeedTransportService = {
		requestJson: (url) => Effect.suspend((): Effect.Effect<unknown, LiveFeedError> => {
			if (url.includes("/sites?")) {
				lookups++;
				return lookups === 1
					? Effect.fail(new LiveFeedError({ message: "busy", status: 503, kind: "http" }))
					: Effect.succeed({ sites: [{ id: 8 }] });
			}
			lists++;
			return Effect.succeed({ media: [] });
		}),
		head: (url) => Effect.succeed(url),
	};
	assert.deepEqual(await withTransport(loadPhotos("recover"), service), []);
	assert.deepEqual({ lookups, lists }, { lookups: 2, lists: 1 });
});

test("native JSON preserves a refused status and closes a stalled error body", { timeout: 5000 }, async () => {
	let attempts = 0;
	const closed = Promise.withResolvers<void>();
	const server = createServer((_request, response) => {
		attempts++;
		response.socket?.once("close", () => closed.resolve());
		response.writeHead(403, { "Content-Type": "text/plain" });
		response.write("refused");
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	try {
		const address = server.address();
		assert.ok(address && typeof address === "object");
		const result = await Effect.runPromise(Effect.gen(function* () {
			const transport = yield* LiveFeedTransport;
			return yield* transport.requestJson(`http://127.0.0.1:${address.port}/refused`).pipe(Effect.match({ onSuccess: () => undefined, onFailure: (error) => error }));
		}).pipe(Effect.provide(LiveFeedTransport.live)));
		assert.equal(result?.status, 403);
		assert.equal(attempts, 1);
		await closed.promise;
	} finally {
		server.closeAllConnections();
		await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
	}
});

test("native JSON caller cancellation closes the stalled request", { timeout: 5000 }, async () => {
	const started = Promise.withResolvers<void>();
	const closed = Promise.withResolvers<void>();
	const server = createServer((_request, response) => {
		response.socket?.once("close", () => closed.resolve());
		started.resolve();
		response.writeHead(200, { "Content-Type": "application/json" });
		response.write("{");
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	try {
		const address = server.address();
		assert.ok(address && typeof address === "object");
		const controller = new AbortController();
		const running = Effect.runPromise(Effect.gen(function* () {
			const transport = yield* LiveFeedTransport;
			return yield* transport.requestJson(`http://127.0.0.1:${address.port}/cancel`);
		}).pipe(Effect.provide(LiveFeedTransport.live)), { signal: controller.signal });
		await started.promise;
		controller.abort();
		await assert.rejects(running);
		await closed.promise;
	} finally {
		server.closeAllConnections();
		await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
	}
});

test("native JSON and HEAD attempts time out stalled loopback requests", { timeout: 5000 }, async () => {
	const jsonClosed = Promise.withResolvers<void>();
	const headClosed = Promise.withResolvers<void>();
	const server = createServer((request, response) => {
		if (request.url === "/head") response.socket?.once("close", () => headClosed.resolve());
		if (request.url === "/json") {
			response.socket?.once("close", () => jsonClosed.resolve());
			response.writeHead(200, { "Content-Type": "application/json" });
			response.write("{");
			return;
		}
		if (request.url === "/ok") {
			response.writeHead(200, { "Content-Type": "application/json" });
			response.end("{}");
		}
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	try {
		const address = server.address();
		assert.ok(address && typeof address === "object");
		const origin = `http://127.0.0.1:${address.port}`;
		const layer = LiveFeedTransport.layer(Duration.millis(250));
		const requestFailure = (effect: Effect.Effect<unknown, LiveFeedError, LiveFeedTransport>) => Effect.runPromise(
			effect.pipe(Effect.match({ onSuccess: () => undefined, onFailure: (error) => error }), Effect.provide(layer)),
		);
		const json = await requestFailure(Effect.gen(function* () { return yield* (yield* LiveFeedTransport).requestJson(`${origin}/json`); }));
		assert.equal(json?.kind, "timeout");
		const head = await requestFailure(Effect.gen(function* () { return yield* (yield* LiveFeedTransport).head(`${origin}/head`); }));
		assert.equal(head?.kind, "timeout");
		await Promise.all([jsonClosed.promise, headClosed.promise]);
		const usable = await requestFailure(Effect.gen(function* () { return yield* (yield* LiveFeedTransport).requestJson(`${origin}/ok`); }));
		assert.equal(usable, undefined);
	} finally {
		server.closeAllConnections();
		await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
	}
});

test("VSCO service does not cache a failed site lookup", async () => {
	let siteAttempts = 0;
	const service: LiveFeedTransportService = {
		requestJson: (url) => {
			if (url.includes("/sites?")) {
				siteAttempts++;
				return Effect.succeed(siteAttempts === 1 ? { sites: [] } : { sites: [{ id: 8 }] });
			}
			return Effect.succeed({ media: [], previous_cursor: null });
		},
		head: (url) => Effect.succeed(url),
	};
	const vsco = createVscoService({ username: "retry-user" });
	assert.deepEqual(await withTransport(presentPhotos(vsco.getImages()), service), []);
	assert.deepEqual(await withTransport(presentPhotos(vsco.getImages()), service), []);
	assert.equal(siteAttempts, 2);
});

test("VSCO usernames trim candidates and fall back when configured values are blank", () => {
	assert.equal(resolveVscoUsername("  configured-user ", "legacy-user"), "configured-user");
	assert.equal(resolveVscoUsername("  ", " legacy-user "), "legacy-user");
	assert.equal(resolveVscoUsername("", "  "), "gokaybiz");
});

test("VSCO media URLs normalize supported forms and reject unsupported protocols", () => {
	assert.equal(normalizeVscoMediaUrl("im.vsco.co/path/photo.jpg"), "https://im.vsco.co/path/photo.jpg");
	assert.equal(normalizeVscoMediaUrl("//im.vsco.co/path/photo.jpg"), "https://im.vsco.co/path/photo.jpg");
	assert.equal(normalizeVscoMediaUrl("https://img.vsco.co/photo.jpg"), "https://img.vsco.co/photo.jpg");
	assert.throws(() => normalizeVscoMediaUrl("javascript:alert(1)"), LiveFeedError);
	assert.throws(() => normalizeVscoMediaUrl("not a url://"), LiveFeedError);
});

test("unsupported VSCO media URLs fail in the typed channel", async () => {
	const service: LiveFeedTransportService = {
		requestJson: (url) => Effect.succeed(url.includes("/sites?")
			? { sites: [{ id: 8 }] }
			: { media: [{ type: "image", image: { responsive_url: "file:///etc/passwd", upload_date: 1 } }], previous_cursor: null }),
		head: (url) => Effect.succeed(url),
	};
	await assert.rejects(withTransport(loadPhotos("invalid-url"), service), (error: unknown) =>
		error instanceof LiveFeedError && error.message === "Invalid VSCO media URL");
});

test("native HEAD transport forwards media headers through redirects and accepts omitted headers", async () => {
	const received: Array<{ method: string | undefined; headers: IncomingHttpHeaders }> = [];
	const server = createServer((request, response) => {
		received.push({ method: request.method, headers: request.headers });
		if (request.url === "/redirect") response.writeHead(302, { Location: "/photo.jpg" });
		else response.writeHead(200, { "Content-Type": "image/jpeg" });
		response.end();
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	try {
		const address = server.address();
		assert.ok(address && typeof address === "object");
		const origin = `http://127.0.0.1:${address.port}`;
		const urls = await Effect.runPromise(Effect.gen(function* () {
			const transport = yield* LiveFeedTransport;
			const redirected = yield* transport.head(`${origin}/redirect`, vscoMediaHeaders);
			const withoutHeaders = yield* transport.head(`${origin}/photo.jpg`);
			return [redirected, withoutHeaders];
		}).pipe(Effect.provide(LiveFeedTransport.live)));
		assert.deepEqual(urls, [`${origin}/photo.jpg`, `${origin}/photo.jpg`]);
		assert.equal(received.length, 3);
		assert.ok(received.every(({ method }) => method === "HEAD"));
		for (const { headers } of received.slice(0, 2)) {
			assert.equal(headers["user-agent"], vscoMediaHeaders["User-Agent"]);
			assert.equal(headers.accept, vscoMediaHeaders.Accept);
			assert.equal(headers["x-client-platform"], "android");
			assert.equal(headers["x-client-build"], "3036858");
			assert.equal(headers["x-client-locale"], "en-US");
			assert.equal(headers.referer, undefined);
			assert.equal(headers.authorization, undefined);
		}
		assert.equal(received[2]?.headers.referer, undefined);
	} finally {
		server.closeAllConnections();
		await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
	}
});

test("empty VSCO sites fail in the typed channel and present as an empty list", async () => {
	const service: LiveFeedTransportService = {
		requestJson: () => Effect.succeed({ sites: [] }),
		head: (url) => Effect.succeed(url),
	};
	assert.deepEqual(await withTransport(presentPhotos(loadPhotos("nobody")), service), []);
});
