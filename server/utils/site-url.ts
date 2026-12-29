import { queryCollection } from "@nuxt/content/nitro";
import type { H3Event } from "h3";

// Match the browser's canonical origin, including a repository subpath.
export async function siteRoot(event: H3Event) {
  const config = useRuntimeConfig(event);
  const origin = config.public.siteUrl || (await queryCollection(event, "profile").first())?.website || "https://gokay.biz";
  return String(origin).replace(/\/$/, "") + config.app.baseURL.replace(/\/$/, "");
}
