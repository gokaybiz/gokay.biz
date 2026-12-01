import * as Effect from "effect/Effect";
import type { PagesCollectionItem, PostsCollectionItem, ProjectsCollectionItem } from "@nuxt/content";

export class ContentReadFailure extends Error {
  readonly _tag = "ContentReadFailure";
  constructor(readonly operation: string, override readonly cause?: unknown) {
    super(`Failed to read content (${operation}).`);
    this.name = "ContentReadFailure";
  }
}

export class ContentMissing extends Error {
  readonly _tag = "ContentMissing";
  constructor(readonly path: string) {
    super(`Content not found at path: ${path}`);
    this.name = "ContentMissing";
  }
}

export interface ContentReader {
  latestPosts(count: number): Promise<PostsCollectionItem[]>;
  postsPage(page: number, pageSize: number): Promise<{ items: PostsCollectionItem[]; total: number }>;
  requiredPost(path: string): Promise<PostsCollectionItem | null | undefined>;
  optionalPage(path: string): Promise<PagesCollectionItem | null | undefined>;
  projects(): Promise<ProjectsCollectionItem[]>;
}

const read = <A>(operation: string, run: () => Promise<A>) => Effect.tryPromise({
  try: run,
  catch: (cause) => new ContentReadFailure(operation, cause),
});

export const createContentOperations = (reader: ContentReader) => ({
  latestPosts: (count: number) => read("latest posts", () => reader.latestPosts(count)),
  postsPage: (page: number, pageSize: number) => read("posts page", () => reader.postsPage(page, pageSize)),
  requiredPost: (path: string) => read("required post", () => reader.requiredPost(path)).pipe(
    Effect.flatMap((post) => post ? Effect.succeed(post) : Effect.fail(new ContentMissing(path))),
  ),
  optionalPage: (path: string) => read("optional page", () => reader.optionalPage(path)),
  projects: () => read("projects", () => reader.projects()),
});

export const runContentProgram = <A, E>(program: Effect.Effect<A, E>, signal: AbortSignal): Promise<A> =>
  Effect.runPromise(program, { signal });

export type ContentOperations = ReturnType<typeof createContentOperations>;
