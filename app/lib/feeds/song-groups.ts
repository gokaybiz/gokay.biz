export interface DatedSongTrack {
  readonly name: string;
  readonly artist: string | { readonly name?: string };
  readonly date?: { readonly uts?: string };
}

export interface SongTrackRow<Track extends DatedSongTrack> {
  readonly track: Track;
  readonly time: string;
  readonly index: number;
}

export interface SongTrackGroup<Track extends DatedSongTrack> {
  readonly key: string;
  readonly label: string;
  readonly rows: readonly SongTrackRow<Track>[];
}

export const groupRecentTracks = <Track extends DatedSongTrack>(
  tracks: readonly Track[],
  timeZone: string,
): SongTrackGroup<Track>[] => {
  const groups = new Map<string, { label: string; rows: SongTrackRow<Track>[] }>();
  const dateFormatter = new Intl.DateTimeFormat("en-GB", { timeZone, day: "numeric", month: "long", year: "numeric" });
  const timeFormatter = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  for (const [index, track] of tracks.entries()) {
    const timestamp = Number(track.date?.uts);
    if (!track.date?.uts || !Number.isFinite(timestamp)) continue;
    const date = new Date(timestamp * 1000);
    if (!Number.isFinite(date.getTime())) continue;
    const key = dateFormatter.format(date);
    const label = key.replace(/\s+\d{4}$/, "");
    const group = groups.get(key) ?? { label, rows: [] };
    group.rows.push({ track, time: timeFormatter.format(date), index });
    groups.set(key, group);
  }
  return [...groups].map(([key, group]) => ({ key, ...group }));
};
