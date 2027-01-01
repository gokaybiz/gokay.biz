import * as Effect from "effect/Effect";
import { byPublication } from "../../../shared/publication";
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

type PostSummary = Pick<PostsCollectionItem,
  "path" | "url" | "publication" | "title" | "description" | "writtenAt" | "createdAt">;
type ListingPost = PostSummary & Pick<PostsCollectionItem,
  "id" | "thumbnail" | "thumbnailAlt" | "sourceLabel" | "linkLabel" | "tags"> & { readingTime: string | null };

export interface ContentReader {
  postSummaries(): Promise<PostSummary[]>;
  postListing(): Promise<ListingPost[]>;
  requiredPost(path: string): Promise<PostsCollectionItem | null | undefined>;
  optionalPage(path: string): Promise<PagesCollectionItem | null | undefined>;
  projects(): Promise<ProjectsCollectionItem[]>;
}

const read = <A>(operation: string, run: () => Promise<A>) => Effect.tryPromise({
  try: run,
  catch: (cause) => new ContentReadFailure(operation, cause),
});

const published = <T extends { publication?: string }>(items: T[]) =>
  items.filter(item => item.publication !== "draft");

export const createContentOperations = (reader: ContentReader) => {
  const projects = () => read("projects", () => reader.projects()).pipe(Effect.map(published));
  return {
    publishedPosts: () => read("published posts", () => reader.postListing()).pipe(
      Effect.map(posts => published(posts).sort(byPublication)),
    ),
    latestPosts: (count: number) => read("latest posts", () => reader.postSummaries()).pipe(
      Effect.map(posts => published(posts).sort(byPublication).slice(0, count)),
    ),
    requiredPost: (path: string) => read("required post", () => reader.requiredPost(path)).pipe(
      Effect.flatMap((post) => post ? Effect.succeed(post) : Effect.fail(new ContentMissing(path))),
    ),
    optionalPage: (path: string) => read("optional page", () => reader.optionalPage(path)),
    projects,
    featuredProjects: (count: number) => projects().pipe(Effect.map(items => items
      .filter(project => typeof project.featured === "number")
      .sort((a, b) => (a.featured ?? 0) - (b.featured ?? 0))
      .slice(0, count)
      .map(({ id, title, techs, summary, description, links }) => ({
        id, title, techs, summary: summary || description.trim(), links,
      })),
    )),
  };
};

export const runContentProgram = <A, E>(program: Effect.Effect<A, E>, signal: AbortSignal): Promise<A> =>
  Effect.runPromise(program, { signal });

export type ContentOperations = ReturnType<typeof createContentOperations>;
