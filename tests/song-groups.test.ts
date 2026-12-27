import assert from "node:assert/strict";
import test from "node:test";
import { groupRecentTracks } from "../app/lib/feeds/song-groups";

test("groups recent tracks by configured-local calendar day and formats local HH:mm", () => {
  const rows = [
    { name: "Late", artist: "Artist", date: { uts: String(Date.UTC(2025, 11, 31, 22, 30) / 1000) } },
    { name: "Early", artist: "Artist", date: { uts: String(Date.UTC(2026, 0, 1, 1, 5) / 1000) } },
    { name: "No timestamp", artist: "Artist", date: undefined },
  ];
  const groups = groupRecentTracks(rows, "Europe/Stockholm");
  assert.deepEqual(groups.map((group) => group.label), ["31 December", "1 January"]);
  assert.deepEqual(groups.map((group) => group.rows[0]?.time), ["23:30", "02:05"]);
  assert.equal(groups[0]?.rows[0]?.track.name, "Late");
  assert.equal(groups[1]?.rows[0]?.track.name, "Early");
});

test("skips missing, invalid, and out-of-range timestamps without failing", () => {
  const groups = groupRecentTracks([
    { name: "missing", artist: "Artist" },
    { name: "invalid", artist: "Artist", date: { uts: "not-a-date" } },
    { name: "out-of-range", artist: "Artist", date: { uts: "999999999999999999999" } },
  ], "UTC");
  assert.deepEqual(groups, []);
});
