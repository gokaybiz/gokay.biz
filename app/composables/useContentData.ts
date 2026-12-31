import type { ContentReader, ContentOperations } from "~/lib/content/program";
import type { PagesCollectionItem, PostsCollectionItem, ProjectsCollectionItem } from "@nuxt/content";
import type { Effect } from "effect";

import { byPublication } from "../../shared/publication";

/** Capture Nuxt context during setup; every query is created and started within its originating app context. */
export const useContentData = () => {
  const nuxtApp = useNuxtApp();
  const reader: ContentReader = {
    latestPosts: (count): Promise<PostsCollectionItem[]> => nuxtApp.runWithContext(async () =>
      (await queryCollection("posts").all()).filter((post) => post.publication !== "draft")
        .sort(byPublication).slice(0, count)),
    postsPage: (page, pageSize) => nuxtApp.runWithContext(async () => {
      const posts = (await queryCollection("posts").all()).filter((post) => post.publication !== "draft");
      posts.sort(byPublication);
      const skip = (page - 1) * pageSize;
      return { items: posts.slice(skip, skip + pageSize), total: posts.length };
    }),
    requiredPost: (path) => nuxtApp.runWithContext(async () => {
      const post = await queryCollection("posts").path(path).first();
      return post && post.publication !== "draft" && !post.url ? post : null;
    }),
    optionalPage: (path) => nuxtApp.runWithContext(() => queryCollection("pages").path(path).first()),
    projects: (): Promise<ProjectsCollectionItem[]> => nuxtApp.runWithContext(async () =>
      (await queryCollection("projects").order("order", "ASC").all()).filter((project) => project.publication !== "draft"),
    ),
  };

  const runProgram = async <A, E>(program: Effect.Effect<A, E>, signal: AbortSignal): Promise<A> => {
    const { runContentProgram } = await import("~/lib/content/program");
    return runContentProgram(program, signal);
  };
  const operations = async (): Promise<ContentOperations> => {
    const { createContentOperations } = await import("~/lib/content/program");
    return createContentOperations(reader);
  };

  return {
    latestPosts: async (count: number, signal: AbortSignal) => runProgram((await operations()).latestPosts(count), signal),
    postsPage: async (page: number, size: number, signal: AbortSignal) => runProgram((await operations()).postsPage(page, size), signal),
    requiredPost: async (path: string, signal: AbortSignal) => runProgram((await operations()).requiredPost(path), signal),
    optionalPage: async (path: string, signal: AbortSignal) => runProgram((await operations()).optionalPage(path), signal),
    projects: async (signal: AbortSignal) => runProgram((await operations()).projects(), signal),
  };
};
