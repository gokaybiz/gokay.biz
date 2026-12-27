import assert from "node:assert/strict";
import test from "node:test";
import {
    acquireGalleryResources,
    initialGalleryState,
    initialImageState,
    retainCurrentImageStates,
    resolveGalleryPhotos,
    transitionGallery,
    transitionImage,
    type GalleryResourceTarget,
} from "../app/lib/feeds/gallery";

class FakeTarget implements GalleryResourceTarget {
    readonly body = { style: { overflow: "clip" } };
    readonly listeners = new Set<(event: { key: string }) => void>();
    addEventListener(_type: "keydown", listener: (event: { key: string }) => void): void { this.listeners.add(listener); }
    removeEventListener(_type: "keydown", listener: (event: { key: string }) => void): void { this.listeners.delete(listener); }
    press(key: string): void { for (const listener of this.listeners) listener({ key }); }
}

test("local gallery originals replace matching dates without changing the feed", () => {
    const feed = [
        { photo_url: "https://img.vsco.co/original.jpg", date: 1700000000000 },
        { photo_url: "https://img.vsco.co/unmatched.jpg", date: 1700000000001 },
    ];
    const resolved = resolveGalleryPhotos(feed, { "1700000000000": "/_nuxt/photo-hash.jpg" });
    assert.deepEqual(resolved, [
        { photo_url: "/_nuxt/photo-hash.jpg", date: 1700000000000 },
        { photo_url: "https://img.vsco.co/unmatched.jpg", date: 1700000000001 },
    ]);
    assert.equal(feed[0].photo_url, "https://img.vsco.co/original.jpg");
});

test("gallery and image messages produce tagged state transitions", () => {
    const opened = transitionGallery(initialGalleryState, { type: "open", photoUrl: "/photo.jpg" });
    assert.deepEqual(opened, { tag: "open", photoUrl: "/photo.jpg" });
    assert.deepEqual(transitionGallery(opened, { type: "close" }), { tag: "closed" });
    assert.deepEqual(transitionImage(initialImageState, { type: "load" }), { tag: "loaded" });
    assert.deepEqual(transitionImage(initialImageState, { type: "error" }), { tag: "failed" });
    const retained = retainCurrentImageStates(["current"], {
        current: { tag: "loaded" }, obsolete: { tag: "failed" },
    });
    assert.deepEqual(retained, { current: { tag: "loaded" } });
});

test("modal resources restore prior overflow on Escape, navigation, and repeated disposal", () => {
    const target = new FakeTarget();
    let closes = 0;
    let dispose = acquireGalleryResources(target, () => { closes++; });
    assert.equal(target.body.style.overflow, "hidden");
    assert.equal(target.listeners.size, 1);
    target.press("Escape");
    assert.equal(closes, 1);
    dispose();
    dispose();
    assert.equal(target.body.style.overflow, "clip");
    assert.equal(target.listeners.size, 0);

    dispose = acquireGalleryResources(target, () => { closes++; });
    // Component scope disposal during SPA navigation closes without a key event.
    dispose();
    assert.equal(target.body.style.overflow, "clip");
    assert.equal(target.listeners.size, 0);

    dispose = acquireGalleryResources(target, () => { closes++; });
    dispose();
    dispose = acquireGalleryResources(target, () => { closes++; });
    target.press("Escape");
    dispose();
    assert.equal(target.body.style.overflow, "clip");
    assert.equal(target.listeners.size, 0);
});
