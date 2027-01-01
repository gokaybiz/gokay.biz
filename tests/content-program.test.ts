import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { ContentMissing, ContentReadFailure, createContentOperations, type ContentReader } from "../app/lib/content/program";

const post = (path: string) => ({ id: path, path, title: path, description: "Intro", tags: [], readingTime: null });

const readerWith = (overrides: Partial<ContentReader> = {}): ContentReader => ({
  postSummaries: async () => [],
  postListing: async () => [],
  requiredPost: async () => null,
  optionalPage: async () => null,
  projects: async () => [],
  ...overrides,
});

test("Home reads summaries only, while blog reads one ordered published listing", async () => {
  const posts = [
    post("/z-undated"),
    { ...post("/new"), writtenAt: "2024-02-01" },
    { ...post("/draft"), publication: "draft" as const, writtenAt: "2026-03-01" },
    post("/a-undated"),
    { ...post("/old"), createdAt: "2023-01-01" },
  ];
  let listingReads = 0;
  const operations = createContentOperations(readerWith({
    postSummaries: async () => posts,
    postListing: async () => { listingReads++; return posts; },
  }));
  assert.deepEqual((await Effect.runPromise(operations.latestPosts(2))).map(p => p.path), ["/new", "/old"]);
  assert.equal(listingReads, 0);
  assert.deepEqual((await Effect.runPromise(operations.publishedPosts())).map(p => p.path),
    ["/new", "/old", "/a-undated", "/z-undated"]);
  assert.equal(listingReads, 1);
});

test("the Home reel includes only ranked public cards, not the full project records", async () => {
  const project = {
    id: "one", stem: "one", extension: "yml", meta: {}, title: "One",
    techs: [], description: " Short. ", category: "Tools", order: 1, links: [],
  };
  const ops = createContentOperations(readerWith({
    projects: async () => [
      project, { ...project, id: "two", featured: 2 }, { ...project, id: "three", featured: 1 },
      { ...project, id: "draft", featured: 0, publication: "draft" },
    ],
  }));
  assert.equal((await Effect.runPromise(ops.projects())).length, 3);
  assert.deepEqual(await Effect.runPromise(ops.featuredProjects(1)), [
    { id: "three", title: "One", techs: [], summary: "Short.", links: [] },
  ]);
});

test("required post distinguishes missing from a source read failure; optional pages preserve missing", async () => {
  const missingProgram = createContentOperations(readerWith()).requiredPost("/missing").pipe(
    Effect.catch((error) => Effect.succeed(error)),
  );
  assert.ok(await Effect.runPromise(missingProgram) instanceof ContentMissing);
  const failureProgram = createContentOperations(readerWith({
    requiredPost: async () => { throw new Error("offline"); },
  })).requiredPost("/post").pipe(Effect.catch((error) => Effect.succeed(error)));
  assert.ok(await Effect.runPromise(failureProgram) instanceof ContentReadFailure);
  assert.equal(await Effect.runPromise(createContentOperations(readerWith()).optionalPage("/pages/missing")), null);
});

test("content programs keep injected request sources isolated", async () => {
  const first = createContentOperations(readerWith({ postSummaries: async () => [post("/first")] }));
  const second = createContentOperations(readerWith({ postSummaries: async () => [post("/second")] }));
  assert.equal((await Effect.runPromise(first.latestPosts(1)))[0]?.path, "/first");
  assert.equal((await Effect.runPromise(second.latestPosts(1)))[0]?.path, "/second");
});

test("aborting an obsolete content read interrupts the Effect result", async () => {
  const controller = new AbortController();
  const operations = createContentOperations(readerWith({
    postSummaries: () => new Promise(() => {}),
  }));
  const pending = Effect.runPromise(operations.latestPosts(5), { signal: controller.signal });
  await new Promise((resolve) => setTimeout(resolve, 0));
  controller.abort();
  await assert.rejects(pending);
});
