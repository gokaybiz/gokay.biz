import assert from "node:assert/strict";
import test from "node:test";
import { isFresh, readFeed, readFeedSnapshot } from "../app/lib/feeds/live-feed";

test("freshness expires on later visits, including after clock rollback", () => {
    assert.equal(isFresh("/api/songs", 10, 60_009), true);
    assert.equal(isFresh("/api/songs", 10, 60_010), false);
    assert.equal(isFresh("/api/photos", 10, 60_010), true);
    assert.equal(isFresh("/api/photos", 10, 300_010), false);
    assert.equal(isFresh("/api/photos", 10, 9), false);
});

test("only genuine successful empties replace a snapshot", () => {
    const songs = { recentTracks: [], topMonthly: [], frequentRecent: [] };
    const ok = new Headers();
    const unavailable = new Headers({ "X-Feed-Status": "unavailable" });
    assert.equal(readFeed("/api/songs", songs, ok), songs);
    assert.deepEqual(readFeed("/api/photos", [], ok), []);
    assert.throws(() => readFeed("/api/songs", songs, unavailable), /unavailable/);
    assert.throws(() => readFeed("/api/photos", [], unavailable), /unavailable/);
    assert.throws(() => readFeed("/api/songs", undefined, ok), /Invalid/);
    assert.throws(() => readFeed("/api/photos", undefined, ok), /Invalid/);
});

test("a saved photo list is useful only before the first live result", () => {
    const photos = [{ photo_url: "https://img.vsco.co/a.jpg", date: 200 }];
    const stale = new Headers({ "X-Feed-Status": "stale" });
    const first = readFeedSnapshot("/api/photos", photos, stale);
    assert.ok(first.savedList);
    const retry = readFeedSnapshot("/api/photos", photos, stale, first);
    assert.deepEqual(retry.data, photos);
    assert.notEqual(retry.data, first.data);
    assert.throws(() => readFeedSnapshot("/api/photos", [], stale), /unavailable/);
    for (const live of [[], photos]) {
        const current = readFeedSnapshot("/api/photos", live, new Headers(), first);
        assert.ok(!current.savedList);
        assert.deepEqual(current.data, live);
        assert.throws(() => readFeedSnapshot("/api/photos", photos, stale, current), /unavailable/);
    }
});

test("overlapping photo pages keep the first frame and its original date", () => {
    const first = { photo_url: "https://img.vsco.co/a", date: 200 };
    const second = { photo_url: "https://img.vsco.co/b", date: 100 };
    assert.deepEqual(readFeed("/api/photos", [first, second, { ...first, date: 10 }], new Headers()), [first, second]);
});
