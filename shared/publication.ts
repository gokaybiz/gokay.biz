type Post = { path: string; createdAt?: string | null; writtenAt?: string | null };

export function byPublication(a: Post, b: Post) {
  const time = (post: Post) => {
    const date = post.createdAt || post.writtenAt;
    return date ? Date.parse(date) : -Infinity;
  };
  return time(b) - time(a) || a.path.localeCompare(b.path, "en");
}

// The profile can link to a specific page. Only its origin belongs in
// canonicals and feeds; Nuxt's baseURL owns the deployment path.
export function siteBaseUrl(website: string, base: string) {
  const url = new URL(website);
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Expected an HTTP(S) site URL");
  return url.origin + base.replace(/\/$/, "");
}

export function publicAsset(path: string, base: string) {
  if (/^https:\/\//i.test(path)) return path;
  return base.replace(/\/$/, "") + "/" + path.replace(/^\//, "");
}
