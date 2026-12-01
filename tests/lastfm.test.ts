import assert from "node:assert/strict";
import { test } from "node:test";
import type { LastfmTrack } from "../app/types/lastfm";
import { frequentTracksSince } from "../server/services/lastfm/frequentTracks";

function plays(name: string, artist: string, count: number, uts = "101"): LastfmTrack[] {
	return Array.from({ length: count }, () => ({
		name, artist: { name: artist }, url: "", image: [], date: { uts },
	}));
}

test("hyphenated track/artist pairs keep their names and never share counts", () => {
	const tracks = [
		...plays("A-B", "C", 3),
		...plays("A", "B-C", 4),
		...plays("only two", "B-C", 2),
	];
	assert.deepEqual(frequentTracksSince(tracks, 100_000), [
		{ name: "A", artist: "B-C", playcount: 4 },
		{ name: "A-B", artist: "C", playcount: 3 },
	]);
});

test("only dated plays strictly inside the window count, up to ten results", () => {
	const tracks = Array.from({ length: 11 }, (_, i) => plays(String(i), "artist", 3)).flat();
	tracks.push(...plays("0", "artist", 3, "100"), ...plays("0", "artist", 3, "invalid"));
	tracks.push({ name: "0", artist: { name: "artist" }, image: [], url: "" });
	assert.deepEqual(frequentTracksSince(tracks, 100_000),
		Array.from({ length: 10 }, (_, i) => ({ name: String(i), artist: "artist", playcount: 3 })));
});
