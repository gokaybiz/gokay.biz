import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { ContentMissing, ContentReadFailure, createContentOperations, type ContentReader } from "../app/lib/content/program";

const readerWith = (overrides: Partial<ContentReader> = {}): ContentReader => ({
  latestPosts: async () => [],
  postsPage: async () => ({ items: [], total: 0 }),
  requiredPost: async () => null,
  optionalPage: async () => null,
  projects: async () => [],
  ...overrides,
});

test("content operations return latest posts, paginated posts/count and projects from injected reader", async () => {
  const post = { path: "/posts/example", title: "Example" } as Awaited<ReturnType<ContentReader["requiredPost"]>>;
  const project = { path: "/projects/example", title: "Project" } as Awaited<ReturnType<ContentReader["projects"]>>[number];
  const operations = createContentOperations(readerWith({
    latestPosts: async (count) => { assert.equal(count, 5); return [post!]; },
    postsPage: async (page, size) => { assert.deepEqual([page, size], [2, 2]); return { items: [post!], total: 3 }; },
    projects: async () => [project],
  }));
  assert.deepEqual(await Effect.runPromise(operations.latestPosts(5)), [post]);
  assert.deepEqual(await Effect.runPromise(operations.postsPage(2, 2)), { items: [post], total: 3 });
  assert.deepEqual(await Effect.runPromise(operations.projects()), [project]);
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
  const first = createContentOperations(readerWith({ latestPosts: async () => [{ path: "/first" } as never] }));
  const second = createContentOperations(readerWith({ latestPosts: async () => [{ path: "/second" } as never] }));
  assert.equal((await Effect.runPromise(first.latestPosts(1)))[0]?.path, "/first");
  assert.equal((await Effect.runPromise(second.latestPosts(1)))[0]?.path, "/second");
});

test("aborting an obsolete content read interrupts the Effect result", async () => {
  const controller = new AbortController();
  const operations = createContentOperations(readerWith({
    latestPosts: () => new Promise(() => {}),
  }));
  const pending = Effect.runPromise(operations.latestPosts(5), { signal: controller.signal });
  await new Promise((resolve) => setTimeout(resolve, 0));
  controller.abort();
  await assert.rejects(pending);
});
