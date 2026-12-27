export const projectSlug = (id: string): string =>
  id.split("/").at(-1)?.replace(/\.yml$/, "") ?? "";
