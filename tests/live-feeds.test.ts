import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect, Layer } from "effect";
import { loadPhotos, loadSongs, presentPhotos, presentSongs } from "../server/services/liveFeeds";
import { LiveFeedError, LiveFeedTransport, type LiveFeedTransportService } from "../server/services/liveFeedTransport";
import { createVscoService } from "../server/services/vsco";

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
				media: [{ type: "image", image: { responsive_url: "photo-two", upload_date: 20 } }],
				previous_cursor: "next",
			});
			return Effect.succeed({
				media: [
					{ type: "video", image: { responsive_url: "video", upload_date: 30 } },
					{ type: "image", image: { responsive_url: "photo-one", capture_date: 10, is_video: false } },
					{ type: "image", image: { responsive_url: "incomplete" } },
					{ type: "text" },
					{ type: "video", image: null },
				],
				previous_cursor: "next",
			});
		},
		head: (url) => { redirects.push(url); return Effect.succeed(`https://${url}`); },
	};
	const result = await withTransport(presentPhotos(loadPhotos("gokaybiz")), service);
	assert.deepEqual(result, [
		{ photo_url: "https://photo-two", date: 20 },
		{ photo_url: "https://photo-one", date: 10 },
	]);
	assert.equal(calls.filter((url) => url.includes("medias/profile")).length, 2);
	assert.deepEqual(redirects.sort(), ["photo-one", "photo-two"]);
});

test("VSCO service caches successful site IDs per instance and sends auth on both requests", async () => {
	const calls: Array<{ url: string; headers?: Record<string, string> }> = [];
	const service: LiveFeedTransportService = {
		requestJson: (url, headers) => {
			calls.push({ url, headers });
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

test("empty VSCO sites fail in the typed channel and present as an empty list", async () => {
	const service: LiveFeedTransportService = {
		requestJson: () => Effect.succeed({ sites: [] }),
		head: (url) => Effect.succeed(url),
	};
	assert.deepEqual(await withTransport(presentPhotos(loadPhotos("nobody")), service), []);
});
