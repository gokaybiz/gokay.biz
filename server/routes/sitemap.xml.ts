import { queryCollection } from "@nuxt/content/nitro";

export default defineEventHandler(async (event) => {
  const root = await siteRoot(event);
  const location = (path: string) => (root + path)
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

  // routes with their priorities and change frequencies
  const staticRoutes = [
    { path: "/", priority: "1.0", changefreq: "weekly" },
    { path: "/blog", priority: "0.9", changefreq: "daily" },
    { path: "/projects", priority: "0.8", changefreq: "monthly" },
    { path: "/photos", priority: "0.7", changefreq: "weekly" },
    { path: "/songs", priority: "0.7", changefreq: "daily" },
  ];

  try {
    // Fetch blog posts
    const posts = (await queryCollection(event, "posts").all())
      .filter((post) => post.publication !== "draft" && !post.url);

    // Fetch pages
    const pages = await queryCollection(event, "pages")
      .order("createdAt", "DESC")
      .all();

    const currentDate = new Date().toISOString().split("T")[0];

    let xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:news="http://www.google.com/schemas/sitemap-news/0.9"
        xmlns:xhtml="http://www.w3.org/1999/xhtml"
        xmlns:mobile="http://www.google.com/schemas/sitemap-mobile/1.0"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"
        xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">`;

    // Add static routes
    for (const route of staticRoutes) {
      xml += `
  <url>
    <loc>${location(route.path)}</loc>
    <lastmod>${currentDate}</lastmod>
    <changefreq>${route.changefreq}</changefreq>
    <priority>${route.priority}</priority>
  </url>`;
    }

    // Add blog posts
    for (const post of posts) {
      const semanticTime = post.updatedAt || post.createdAt || post.writtenAt;
      const lastmod = semanticTime ? `\n    <lastmod>${new Date(semanticTime).toISOString().split("T")[0]}</lastmod>` : "";

      xml += `
  <url>
    <loc>${location(post.path)}</loc>${lastmod}
    <changefreq>monthly</changefreq>
    <priority>0.8</priority>
  </url>`;
    }

    // Add pages
    for (const page of pages) {
      const removePagePath = page.path.replace("/pages/", "/");
      const lastmod = page.updatedAt
        ? new Date(page.updatedAt).toISOString().split("T")[0]
        : page.createdAt
          ? new Date(page.createdAt).toISOString().split("T")[0]
          : currentDate;

      xml += `
  <url>
    <loc>${location(removePagePath)}</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.7</priority>
  </url>`;
    }

    xml += `
</urlset>`;

    setHeader(event, "Content-Type", "application/xml");
    setHeader(event, "Cache-Control", "max-age=3600"); // Cache for 1 hour

    return xml;
  } catch (error) {
    throw createError({
      statusCode: 500,
      statusMessage: "Error generating sitemap",
    });
  }
});
