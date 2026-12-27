import type { ContentReader, ContentOperations } from "~/lib/content/program";
import type { PagesCollectionItem, PostsCollectionItem, ProjectsCollectionItem } from "@nuxt/content";
import type { Effect } from "effect";

/** Capture Nuxt context during setup; every query is created and started within its originating app context. */
export const useContentData = () => {
  const nuxtApp = useNuxtApp();
  const reader: ContentReader = {
    latestPosts: (count): Promise<PostsCollectionItem[]> => nuxtApp.runWithContext(() =>
      queryCollection("posts").limit(count).order("createdAt", "DESC").order("updatedAt", "DESC").all()),
    postsPage: (page, pageSize) => nuxtApp.runWithContext(async () => {
      const skip = (page - 1) * pageSize;
      const [items, total] = await Promise.all([
        queryCollection("posts").order("updatedAt", "DESC").order("createdAt", "DESC").limit(pageSize).skip(skip).all(),
        queryCollection("posts").count(),
      ]);
      return { items, total };
    }),
    requiredPost: (path) => nuxtApp.runWithContext(() => queryCollection("posts").path(path).first()),
    optionalPage: (path) => nuxtApp.runWithContext(() => queryCollection("pages").path(path).first()),
    projects: (): Promise<ProjectsCollectionItem[]> => nuxtApp.runWithContext(() =>
      queryCollection("projects").order("order", "ASC").all(),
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
