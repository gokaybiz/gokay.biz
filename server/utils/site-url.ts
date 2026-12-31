import { queryCollection } from "@nuxt/content/nitro";
import type { H3Event } from "h3";
import { siteBaseUrl } from "../../shared/publication";

// Match the browser's canonical origin, including a repository subpath.
export async function siteRoot(event: H3Event) {
  const config = useRuntimeConfig(event);
  const website = config.public.siteUrl || (await queryCollection(event, "profile").first())?.website || "https://gokay.biz";
  return siteBaseUrl(String(website), config.app.baseURL);
}
