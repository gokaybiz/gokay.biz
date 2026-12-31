import { createServer } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import { join, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Netlify-static uses flat `about.html` files rather than `about/index.html`.
export async function preview(dist, base = '/', port = 0) {
  const files = new Set((await readdir(dist, { recursive: true, withFileTypes: true }))
    .filter(file => file.isFile()).map(file => join(file.parentPath, file.name)));
  const mime = { '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png',
    '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.gif': 'image/gif',
    '.html': 'text/html; charset=utf-8', '.json': 'application/json', '.xml': 'application/xml', '.woff': 'font/woff', '.txt': 'text/plain' };
  const server = createServer(async (req, res) => {
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405).end();
      const path = new URL(req.url, 'http://localhost').pathname;
      if (!path.startsWith(base)) return res.writeHead(404).end();
      const target = join(dist, path.slice(base.length) || 'index.html');
      const file = files.has(target) ? target : target + '.html';
      const found = files.has(file);
      const data = await readFile(found ? file : join(dist, '404.html'));
      res.writeHead(found ? 200 : 404, { 'Content-Type': found ? mime[extname(file)] || 'application/octet-stream' : mime['.html'] });
      res.end(data);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((ok, reject) => server.once('error', reject).listen(port, '127.0.0.1', ok));
  return server;
}

if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const base = process.env.NUXT_APP_BASE_URL || '/';
  if (!/^\/(?:[A-Za-z0-9_-]+\/)*$/.test(base)) throw new Error('Use / or a base path like /portfolio/');
  await preview(resolve('dist', '.' + base), base, 4173);
  console.log(`Static preview: http://127.0.0.1:4173${base}`);
}
