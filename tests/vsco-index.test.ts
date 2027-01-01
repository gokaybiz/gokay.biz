import assert from "node:assert/strict";
import test from "node:test";
import { readVscoIndex, savedVscoPhotos } from "../netlify/utils/vscoIndex";
import index from "../netlify/vsco-photos.json" with { type: "json" };
import { LiveFeedError } from "../server/services/liveFeedTransport";

const blocked = new LiveFeedError({ message: "blocked", stage: "media-list", kind: "http", status: 403 });
const photo = { photo_url: "https://img.vsco.co/gallery/a.jpg", date: 1700000000000 };
const fixture = { username: "test", photos: [photo] };

test("the deployed VSCO index contains only public, newest-first records", () => {
	assert.deepEqual(readVscoIndex(index), index);
	assert.deepEqual(index.photos, [...index.photos].sort((a, b) => b.date - a.date));
	assert.deepEqual(readVscoIndex({ ...fixture, extra: "private", photos: [{ ...photo, extra: "private" }] }), fixture);
});

test("an invalid row or temporary URL invalidates the entire saved list", () => {
	for (const invalid of [
		{ date: NaN }, { date: 8.65e15 }, { date: undefined }, { photo_url: "http://img.vsco.co/a.jpg" },
		{ photo_url: "https://img.vsco.co.example/a.jpg" }, { photo_url: "https://user@img.vsco.co/a.jpg" },
		{ photo_url: photo.photo_url + "?token=private" }, { photo_url: photo.photo_url + "#secret" },
	]) {
		const input = { ...fixture, photos: [photo, { ...photo, ...invalid }] };
		assert.equal(readVscoIndex(input), undefined);
		assert.equal(savedVscoPhotos(input, "test", blocked), undefined);
	}
});

test("only listing outages for the indexed VSCO account can use saved photos", () => {
	assert.deepEqual(savedVscoPhotos(fixture, "test", blocked), [photo]);
	assert.equal(savedVscoPhotos(fixture, "other", blocked), undefined);
	assert.equal(savedVscoPhotos({ ...fixture, photos: [] }, "test", blocked), undefined);
	assert.deepEqual(savedVscoPhotos(fixture, "test", new LiveFeedError({
		message: "offline", stage: "site-lookup", kind: "network",
	})), [photo]);
	for (const failure of [
		new LiveFeedError({ message: "missing", stage: "site-lookup", kind: "unknown" }),
		new LiveFeedError({ message: "deleted", stage: "media-list", kind: "http", status: 404 }),
		new LiveFeedError({ message: "blocked", stage: "image-head", kind: "http", status: 403 }),
	]) assert.equal(savedVscoPhotos(fixture, "test", failure), undefined);
});
