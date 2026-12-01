import type { FrequentTrack, LastfmTrack } from "~/types/lastfm";

export function frequentTracksSince(
	tracks: readonly LastfmTrack[],
	sinceMillis: number,
): FrequentTrack[] {
	const counts = new Map<string, FrequentTrack>();
	for (const { name, artist, date } of tracks) {
		if (!date || !(Number(date.uts) * 1000 > sinceMillis)) continue;

		// Encode the pair, not a delimited string: titles and artists can both contain "-".
		const key = JSON.stringify([name, artist.name]);
		const previous = counts.get(key);
		counts.set(key, { name, artist: artist.name, playcount: (previous?.playcount ?? 0) + 1 });
	}

	return [...counts.values()]
		.filter(({ playcount }) => playcount >= 3)
		.sort((a, b) => b.playcount - a.playcount)
		.slice(0, 10);
}
