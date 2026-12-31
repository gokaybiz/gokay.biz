import { createServer } from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { chat, listModels } from './assistant-provider.mjs';
import { readFile, readdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { createStore } from './store.mjs';
import { parseEntry, prepareEntry } from './entries.mjs';
import { choices, saveContent } from './taxonomy.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = dirname(here);
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };

// Build a fresh in-memory editor from the installed standalone distribution. No public admin directory.
async function editorFiles() {
  const dist = dirname(createRequire(import.meta.url).resolve('decap-cms'));
  const files = new Map();
  for (const name of await readdir(dist)) {
    if (/^(?:\d+\.)?decap-cms\.js$/.test(name)) files.set('/' + name, await readFile(join(dist, name)));
  }
  for (const name of ['client.mjs', 'config.mjs', 'images.mjs', 'choices.mjs',
    'assistant.mjs', 'assistant-ui.mjs', 'assistant-fields.mjs', 'assistant-review.mjs', 'markdown.mjs', 'assistant.css']) {
    files.set('/' + name, await readFile(join(here, name)));
  }
  return files;
}

async function json(req) {
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > 16 * 1024 * 1024) fail(413, 'File too large');
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString()); }
  catch { fail(400, 'Invalid request'); }
}

// Chat has its own cancellation and concurrency limits. A slow model must never
// hold the checkout's write queue, and it has no filesystem or save interface.
async function streamChat(res, input, options, active) {
  if (active.size >= 2) fail(429, 'Two responses are in progress. Stop one and try again.');
  const controller = new AbortController();
  const { signal } = controller;
  active.add(controller);
  res.once('close', () => controller.abort());
  res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8' });
  try {
    const operation = input.operation === 'models' ? listModels : chat;
    for await (const event of operation(input, { ...options, signal })) {
      if (signal.aborted) return;
      if (!res.write(JSON.stringify(event) + '\n')) await once(res, 'drain', { signal });
    }
    res.end('{"done":true}\n');
  } catch (error) {
    // The provider adapter emits public errors only, never upstream bodies.
    if (!signal.aborted) res.end(JSON.stringify({ error: error.message }) + '\n');
  } finally {
    if (signal.aborted && !res.writableEnded) res.destroy();
    active.delete(controller);
  }
}

export async function start(project = root, port = 4815, {
  localPort = Number(process.env.CMS_AI_LOCAL_PORT ?? 1234), fetchImpl = globalThis.fetch,
  assistant = process.env.CMS_AI_DISABLED !== '1',
} = {}) {
  const files = await editorFiles();
  const store = await createStore(project);
  const token = randomBytes(32).toString('hex');
  const nonce = randomBytes(18).toString('base64');
  const scope = createHash('sha256').update(resolve(project)).digest('hex').slice(0, 24);
  const assistantConfig = assistant ? { scope, localPort } : null;
  const active = new Set();
  let pending = Promise.resolve();
  async function handle(input) {
    const { op, path, version, data, attachments = [] } = input;
    if (op === 'choices') return choices(store);
    if (op === 'list') return store.list();
    if (op === 'images') {
      const files = await store.list();
      const indexed = new Map();
      for (const { path } of files.filter(f => f.path.startsWith('settings/media/'))) {
        const { fields } = parseEntry(path, (await store.read(path)).data.toString());
        const imagePath = 'public' + fields.image;
        indexed.set(imagePath, [...new Set([...(indexed.get(imagePath) ?? []), ...(fields.tags ?? [])])]);
      }
      return files.filter(f => f.path.startsWith('public/')).map(f => ({ ...f, tags: indexed.get(f.path) }));
    }
    if (typeof path !== 'string') fail(400, 'A file is required');
    const media = path.startsWith('public/');
    if (op === 'read') {
      const file = await store.read(path);
      return { path, version: file.version, data: media ? file.data.toString('base64') : prepareEntry(path, file.data.toString()) };
    }
    if (op !== 'save' || typeof data !== 'string' || !(version === null || /^[a-f0-9]{64}$/.test(version))) fail(400, 'Invalid save');
    if (!Array.isArray(attachments) || (media && attachments.length)) fail(400, 'Invalid attachments');
    const assets = attachments.map(item => {
      if (typeof item?.path !== 'string' || typeof item.data !== 'string') fail(400, 'Invalid attachment');
      return { path: item.path, data: Buffer.from(item.data, 'base64') };
    });
    if (media) return store.save({ path, version, data: Buffer.from(data, 'base64') });
    return saveContent(store, input, assets);
  }
  const server = createServer(async (req, res) => {
    const host = `127.0.0.1:${server.address().port}`;
    const origin = `http://${host}`;
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Content-Security-Policy', `default-src 'none'; script-src 'self' 'nonce-${nonce}'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self' blob: https://commons.wikimedia.org https://upload.wikimedia.org https://picsum.photos https://fastly.picsum.photos; font-src 'self' data:; frame-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'`);
    try {
      if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== origin)) fail(403, 'Invalid host or origin');
      if (req.method === 'GET' && req.url === '/') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Local editor · Gökay.biz</title></head><body><script nonce="${nonce}">window.CMS_MANUAL_INIT=true;window.checkoutSession="${token}";window.checkoutAssistant=${JSON.stringify(assistantConfig)}</script><script src="/decap-cms.js"></script><script type="module" src="/client.mjs"></script></body></html>`);
        return;
      }
      if (req.method === 'GET' && files.has(req.url)) {
        res.writeHead(200, { 'Content-Type': req.url.endsWith('.css') ? 'text/css; charset=utf-8' : 'text/javascript; charset=utf-8' });
        res.end(files.get(req.url));
        return;
      }
      const isChat = assistant && req.url === '/assistant';
      if (req.method !== 'POST' || (req.url !== '/files' && !isChat)) fail(404, 'Not found');
      if (req.headers.origin !== origin || req.headers.authorization !== `Bearer ${token}` || req.headers['content-type'] !== 'application/json') fail(403, 'Session expired. Reload the editor.');
      const input = await json(req);
      if (!input || typeof input !== 'object') fail(400, 'Invalid request');
      if (isChat) return await streamChat(res, input, { localPort, fetchImpl }, active);
      // Serialize validation and replacement together, including cross-record checks.
      const result = pending.then(() => handle(input));
      pending = result.then(() => {}, () => {});
      const value = await result;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(value));
    } catch (error) {
      if (res.destroyed || res.headersSent) return res.destroy();
      const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 500 ? error.status : 500;
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: status === 500 ? 'Operation failed. Check file permissions and disk space.' : error.message }));
    }
  });
  server.stopAssistant = () => { for (const controller of active) controller.abort(); };
  await new Promise((ok, reject) => server.once('error', reject).listen(port, '127.0.0.1', ok));
  return server;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const server = await start();
    const url = `http://127.0.0.1:${server.address().port}/`;
    console.log(`Editing ${root}\n${url}\nSaves write to disk only. Press Ctrl+C to stop.`);
    for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => {
      server.stopAssistant();
      server.close();
    });
    if (!process.env.CI && process.stdout.isTTY && !process.argv.includes('--no-open')) {
      const { default: open } = await import('open');
      await open(url).catch(() => console.warn(`Open ${url} in your browser.`));
    }
  } catch (error) {
    console.error(error.code === 'EADDRINUSE' ? 'Port 4815 is already in use. Stop the other editor first.' : error.message);
    process.exitCode = 1;
  }
}
