import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

// Exclude before Content indexes sources, not just when rendering. Its SQL dumps
// are public, and the prerender crawler cannot discover every paginated post.
export function publicationFields(source: string, markdown: boolean) {
  const header = markdown ? /^---\r?\n([\s\S]*?)^---[ \t]*(?:\r?\n|$)/m.exec(source)?.[1] : source;
  if (!header) throw new Error("Missing content metadata");
  const fields = parse(header, { maxAliasCount: 0 });
  if (!fields || (fields.publication !== undefined && !["draft", "published"].includes(fields.publication))) {
    throw new Error("Invalid publication state");
  }
  return fields;
}

export function publicationIndex(folder: "blog" | "projects") {
  const markdown = folder === "blog";
  const extension = markdown ? ".md" : ".yml";
  const directory = join(process.cwd(), "content", folder);
  const exclude: string[] = [];
  const routes: string[] = [];
  for (const file of readdirSync(directory, { withFileTypes: true })) {
    if (!file.name.endsWith(extension)) continue;
    if (!file.isFile() || !/^[a-z0-9][a-z0-9_-]*\.(md|yml)$/.test(file.name)) throw new Error(`Invalid content file: ${file.name}`);
    const fields = publicationFields(readFileSync(join(directory, file.name), "utf8"), markdown);
    if (fields.publication === "draft") exclude.push(`${folder}/${file.name}`);
    else if (markdown && !fields.url) routes.push(`/blog/${file.name.slice(0, -3)}`);
  }
  return { exclude, routes };
}
