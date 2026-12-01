import assert from "node:assert/strict";
import test from "node:test";
import { projectFeedState } from "../app/lib/feeds/live-feed";

test("feed projection uses Nuxt status/error/data as its single authority", () => {
    assert.deepEqual(projectFeedState({ status: "idle", data: undefined, error: null }), { tag: "idle" });
    assert.deepEqual(projectFeedState({ status: "pending", data: undefined, error: null }), { tag: "pending" });
    assert.deepEqual(projectFeedState({ status: "success", data: [1], error: null }), { tag: "success", data: [1] });
    const failure = new Error("offline");
    assert.deepEqual(projectFeedState({ status: "error", data: undefined, error: failure }), { tag: "failure", error: failure });
    assert.deepEqual(projectFeedState({ status: "success", data: undefined, error: failure }), { tag: "failure", error: failure });
});
