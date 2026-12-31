import { byPublication } from "../../../shared/publication";
import rss from "rss";
import { queryCollection } from "@nuxt/content/nitro";

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig();
  const root = await siteRoot(event);
  const absolutePath = (path: string) => root + path;
  const siteName = `${config.public.siteName || "Gökay Biz"}'s Blog`;

  try {
    const feed = new rss({ title: siteName, feed_url: absolutePath("/blog/rss.xml"), site_url: absolutePath("/") });
    const posts = (await queryCollection(event, "posts").all())
      .filter((post) => post.publication !== "draft")
      .sort(byPublication);

    for (const post of posts) {
      const date = post.createdAt || post.writtenAt;
      const item = { title: post.title, description: post.description, url: post.url || absolutePath(post.path) };
      // rss omits pubDate for an empty date; don't turn an undated post into today's post.
      feed.item({ ...item, date: date || "" });
    }
    setHeader(event, "Content-Type", "application/rss+xml; charset=utf-8");
    setHeader(event, "Cache-Control", "max-age=3600");
    return feed.xml();
  } catch {
    throw createError({ statusCode: 500, statusMessage: "Error generating RSS feed" });
  }
});
