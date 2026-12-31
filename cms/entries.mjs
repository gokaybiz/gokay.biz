import { parseDocument, isMap } from 'yaml';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { config } from './config.mjs';
import { marked } from 'marked';
import { safeMarkdown } from './markdown.mjs';

const invalid = message => { throw Object.assign(new Error(message), { status: 422 }); };
const publishable = path => /^content\/(blog|projects)\//.test(path);
const unique = items => new Set(items.map(item => item.trim().toLowerCase())).size === items.length;
const https = value => {
  try { const u = new URL(value); return u.protocol === 'https:' && !u.username && !u.password; }
  catch { return false; }
};

export function parseEntry(path, text) {
  const markdown = path.endsWith('.md');
  const parts = markdown && /^---\r?\n([\s\S]*?)^---[ \t]*(?:\r?\n|$)([\s\S]*)$/m.exec(text);
  if (markdown && (!parts || parts.index !== 0)) invalid(`Invalid frontmatter: ${path}`);
  const doc = parseDocument(markdown ? parts[1] : text, { uniqueKeys: true });
  if (doc.errors.length || doc.warnings.length || !isMap(doc.contents)) invalid(`Invalid YAML: ${path}`);
  let fields;
  try { fields = doc.toJS({ maxAliasCount: 0 }); } catch { invalid(`Unsupported YAML alias: ${path}`); }
  return { doc, fields, body: markdown ? parts[2] : '' };
}

export function prepareEntry(path, text) {
  const { fields } = parseEntry(path, text);
  if (!publishable(path) || fields.publication != null) return text;
  // Legacy entries are already public. The create form, in contrast, defaults to draft.
  return path.endsWith('.md') ? text.replace(/^---\r?\n/, '$&publication: published\n') : `publication: published\n${text}`;
}

function fieldsFor(path) {
  for (const c of config.collections) {
    if (c.folder && path.startsWith(c.folder + '/')) return c.fields;
    const file = c.files?.find(f => f.file === path);
    if (file) return file.fields;
  }
  invalid('Unsupported collection');
}

function validateFields(fields, spec) {
  for (const field of spec) {
    const { name, label, widget } = field;
    if (name === 'body') continue;
    const v = fields[name];
    if (v == null || v === '') {
      if (field.required !== false && name !== 'publication') invalid(`${label} is required`);
      continue;
    }
    if (widget === 'object') { validateFields(v, field.fields); continue; }
    if (widget === 'list' || widget === 'choice-list' || field.multiple) {
      if (!Array.isArray(v)) invalid(`${label} must be a list`);
      for (const item of v) {
        if (field.fields) validateFields(item, field.fields);
        else if (typeof item !== 'string' || !item.trim()) invalid(`Invalid ${label} item`);
      }
      continue;
    }
    if (widget === 'number') {
      if (!Number.isSafeInteger(v) || v < field.min || v > field.max) invalid(`Invalid ${label}`);
      continue;
    }
    if (widget === 'boolean') { if (typeof v !== 'boolean') invalid(`Invalid ${label}`); continue; }
    if (typeof v !== 'string' || !v.trim()) invalid(`Invalid ${label}`);
    if (widget === 'select' && !field.options.some(o => (o.value ?? o) === v)) invalid(`Invalid ${label}`);
    if (widget === 'datetime' && !z.iso.datetime({ offset: true }).safeParse(v).success && !(name === 'writtenAt' && z.iso.date().safeParse(v).success)) invalid(`Invalid date: ${label}`);
    if (name === 'timezone') {
      try { new Intl.DateTimeFormat('en', { timeZone: v }); } catch { invalid('Invalid time zone'); }
    }
    if (name === 'email' && (!v.startsWith('mailto:') || !z.email().safeParse(v.slice(7)).success)) invalid('Use mailto:name@example.com');
    if (['website','github','linkedin','sourceUrl','url'].includes(name) && !https(v) && !(name === 'url' && /^\/(?![\/\\])/.test(v))) invalid(`Invalid URL: ${label}`);
  }
}

export async function validateRepository(store, replacements = new Map(), assets = []) {
  const records = new Map();
  const files = await store.list();
  const paths = new Set(files.map(f => f.path));
  for (const path of replacements.keys()) paths.add(path);
  for (const asset of assets) paths.add(asset.path);
  for (const path of paths) {
    if (path.startsWith('public/')) continue;
    const record = replacements.get(path) ?? parseEntry(path, (await store.read(path)).data.toString());
    validateFields(record.fields, fieldsFor(path));
    records.set(path, record);
  }
  for (const required of ['content/index.md', 'content/profile.yml', 'content/pages/about.md', 'content/pages/contact.md', 'content/pages/cv.md']) {
    if (!records.has(required)) invalid(`Missing required file: ${required}`);
  }
  const taxonomy = records.get('settings/taxonomy.yml')?.fields;
  if (!taxonomy || !records.has('settings/site.yml')) invalid('Missing site or taxonomy settings');
  for (const name of ['projectCategories', 'postCategories', 'tags']) {
    const values = taxonomy[name] ?? [];
    if (!unique(values)) invalid(`Duplicate choices: ${name}`);
    if (values.some(v => v !== v.trim() || /[\r\n]/.test(v))) invalid(`Invalid choice in ${name}`);
  }
  const reference = (target, path) => {
    const linked = records.get(path);
    if (!linked) invalid(`Missing reference: ${path}`);
    if (target.publication !== 'draft' && linked.fields.publication === 'draft') invalid(`Remove the public reference to ${path} first`);
  };
  for (const [path, { fields: f, body }] of records) {
    if (path.startsWith('content/blog/')) {
      if (f.url && !https(f.url)) invalid('External posts require an HTTPS URL');
      if (!f.url && !body.trim() && f.publication !== 'draft') invalid('A published post needs text or an external URL');
      if (f.category && !taxonomy.postCategories?.includes(f.category)) invalid(`Unknown category in ${path}`);
      if (!unique(f.tags ?? [])) invalid('Duplicate tags');
      for (const tag of f.tags ?? []) if (!taxonomy.tags?.includes(tag)) invalid(`Unknown tag in ${path}: ${tag}`);
      if (!unique(f.related ?? [])) invalid('Duplicate related posts');
      for (const slug of f.related ?? []) {
        const target = `content/blog/${slug}.md`;
        if (target === path) invalid('A post cannot link to itself as related');
        reference(f, target);
      }
      if (f.thumbnail && !f.thumbnailAlt) invalid('Provide alt text for the thumbnail');
    }
    if (path.startsWith('content/projects/')) {
      if (!taxonomy.projectCategories?.includes(f.category)) invalid(`Unknown category in ${path}`);
      if (!f.techs?.length) invalid('Add at least one technology');
    }
    for (const group of [...(f.cv?.projectGroups ?? []), ...(f.cv?.experience ?? [])]) {
      for (const slug of group.projectIds ?? group.researchIds ?? []) reference(f, `content/projects/${slug}.yml`);
    }
    const images = [f.image, f.thumbnail, ...(f.gallery ?? []).map(item => item.image)];
    const inspectLink = href => {
      if (!href || /^[?#]/.test(href)) return;
      if (/^(?:javascript|vbscript|data)\s*:/i.test(href)) invalid(`Unsafe link in ${path}`);
      if (/^[a-z][\w+.-]*:/i.test(href)) return;
      // Nuxt Content rewrites relative Markdown filenames to routes. Resolve
      // against the page visitors see, not content/pages or the checkout.
      const base = path.startsWith('content/blog/') ? '/blog/' : '/';
      // Match Nuxt Content's normaliseLink: bare http-prefixed names
      // keep their extension. Use ./http-client.md for a local article.
      const target = href.replace(/#.+$/, '');
      const link = !target.startsWith('/') && !target.startsWith('http') && target.endsWith('.md')
        ? target.slice(0, -3).replace(/(^|\/)index$/, '$1') : target;
      let route;
      try {
        const url = new URL(link, 'https://local.invalid' + base);
        if (url.origin === 'https://local.invalid') route = decodeURI(url.pathname).replace(/\/$/, '');
      } catch { /* Report malformed URLs and escapes with their source entry. */ }
      if (route === undefined) invalid(`Invalid local link in ${path}: ${href}`);
      if (['', '/about', '/blog', '/contact', '/cv', '/projects', '/songs', '/photos', '/blog/rss.xml'].includes(route)) return;
      if (route.startsWith('/blog/')) {
        const target = 'content' + route + '.md';
        reference(f, target);
        if (records.get(target).fields.url) invalid(`Use the external URL instead of ${route} in ${path}`);
      } else if (!paths.has('public' + route)) invalid(`Unknown local link in ${path}: ${href}`);
    };
    for (const link of f.links ?? []) inspectLink(link.url);
    marked.walkTokens(marked.lexer(body), token => {
      if (token.type === 'image') images.push(token.href);
      if (token.type === 'link') inspectLink(token.href);
    });
    for (const image of images.filter(Boolean)) {
      if (!https(image) && !paths.has('public' + image)) invalid(`Missing or unsupported image in ${path}: ${image}`);
    }
  }
  return records.size;
}

export async function prepareChange(store, path, version, raw) {
  const spec = fieldsFor(path);
  const next = parseEntry(path, raw);
  const old = version === null ? null : await store.read(path);
  if (old && old.version !== version) throw Object.assign(new Error('File changed on disk. Copy your edits and reload before saving.'), { status: 409 });
  const before = old && parseEntry(path, old.data.toString());
  const doc = before?.doc ?? parseDocument('{}');
  if (!before && path === 'content/blog/index.md') invalid('Choose another title: index is reserved for the blog listing');
  if (!before) doc.contents.flow = false;
  if (!before && publishable(path)) next.fields.publication ??= 'draft';
  for (const { name, widget } of spec) {
    if (name === 'body') continue;
    const was = before?.fields[name];
    const value = next.fields[name];
    if (name === 'publication' && before && was === undefined && value === 'published') continue;
    if (name === 'featured' && was === undefined && value === false) continue;
    if (value == null || value === '' || (was === undefined && Array.isArray(value) && !value.length)) {
      if (name === 'publication' && publishable(path)) invalid('Select draft or published');
      if (was != null) doc.delete(name);
      continue;
    }
    if (widget === 'datetime' && was && Date.parse(was) === Date.parse(value)) continue;
    if (!isDeepStrictEqual(was, value)) doc.set(name, value);
  }
  // Leading spaces can turn a paragraph into code, and trailing spaces
  // can be hard breaks. Persist the complete body submitted by the editor.
  const { body } = next;
  if (body !== before?.body && !safeMarkdown(body)) invalid('Use Markdown rather than scripts, HTML or component bindings.');
  return { path, version, doc, fields: doc.toJS(), body, previous: before?.fields };
}

export function encodeEntry({ path, doc, body }) {
  const yaml = doc.toString({ lineWidth: 0 });
  return Buffer.from(path.endsWith('.md') ? `---\n${yaml}---\n${body}` : yaml);
}

export async function serializeEntry(store, path, version, raw, assets = []) {
  const change = await prepareChange(store, path, version, raw);
  await validateRepository(store, new Map([[path, change]]), assets);
  return encodeEntry(change);
}
