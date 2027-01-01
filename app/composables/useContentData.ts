import type { ContentReader, ContentOperations } from "~/lib/content/program";
import type * as Effect from "effect/Effect";

/** Start each query within the Nuxt app that owns its payload. */
export const useContentData = () => {
  const nuxtApp = useNuxtApp();
  const estimateReadingTime = useReadingTime();
  const summaryFields = ["path", "url", "publication", "title", "description", "writtenAt", "createdAt"] as const;
  const reader: ContentReader = {
    postSummaries: () => nuxtApp.runWithContext(() => queryCollection("posts").select(...summaryFields).all()),
    postListing: () => nuxtApp.runWithContext(async () => {
      const posts = await queryCollection("posts").select(
        ...summaryFields, "id", "rawbody", "thumbnail", "thumbnailAlt", "tags", "sourceLabel", "linkLabel",
      ).all();
      return posts.map(({ rawbody, ...post }) => ({
        ...post,
        readingTime: typeof rawbody === "string" && rawbody ? estimateReadingTime(rawbody) : null,
      }));
    }),
    requiredPost: (path) => nuxtApp.runWithContext(async () => {
      const post = await queryCollection("posts").path(path).first();
      return post && post.publication !== "draft" && !post.url ? post : null;
    }),
    optionalPage: (path) => nuxtApp.runWithContext(() => queryCollection("pages").path(path).first()),
    projects: () => nuxtApp.runWithContext(() => queryCollection("projects").order("order", "ASC").all()),
  };

  let operations: ContentOperations | undefined;
  const run = async <A, E>(select: (ops: ContentOperations) => Effect.Effect<A, E>, signal: AbortSignal) => {
    const { createContentOperations, runContentProgram } = await import("~/lib/content/program");
    signal.throwIfAborted();
    operations ??= createContentOperations(reader);
    return runContentProgram(select(operations), signal);
  };

  return {
    latestPosts: (count: number, signal: AbortSignal) => run(ops => ops.latestPosts(count), signal),
    publishedPosts: (signal: AbortSignal) => run(ops => ops.publishedPosts(), signal),
    requiredPost: (path: string, signal: AbortSignal) => run(ops => ops.requiredPost(path), signal),
    optionalPage: (path: string, signal: AbortSignal) => run(ops => ops.optionalPage(path), signal),
    projects: (signal: AbortSignal) => run(ops => ops.projects(), signal),
    featuredProjects: (count: number, signal: AbortSignal) => run(ops => ops.featuredProjects(count), signal),
  };
};
