type Post = { path: string; createdAt?: string | null; writtenAt?: string | null };

export function byPublication(a: Post, b: Post) {
  const time = (post: Post) => {
    const date = post.createdAt || post.writtenAt;
    return date ? Date.parse(date) : -Infinity;
  };
  return time(b) - time(a) || a.path.localeCompare(b.path, "en");
}

export function publicAsset(path: string, base: string) {
  if (/^https:\/\//i.test(path)) return path;
  return base.replace(/\/$/, "") + "/" + path.replace(/^\//, "");
}
