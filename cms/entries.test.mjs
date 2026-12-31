import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from './store.mjs';
import { parseEntry, prepareEntry, serializeEntry, validateRepository } from './entries.mjs';

// Read-only exercise against the checkout: the serializer never writes.
const store = createStore(process.cwd());

test('current content, including MDC, timestamps and CV lists, survives a CMS round trip', async () => {
  for (const { path, version } of await store.list()) {
    if (path.startsWith('public/')) continue;
    const source = (await store.read(path)).data.toString();
    const old = parseEntry(path, source);
    const bytes = await serializeEntry(store, path, version, prepareEntry(path, source));
    const saved = parseEntry(path, bytes.toString());
    assert.deepEqual(saved.fields, old.fields, path);
    assert.equal(saved.body, old.body, path);
  }
});

test('body-only indentation, hard breaks, and blank lines are not trimmed away', async () => {
  const path = 'content/blog/netlify-functions.md';
  const { data, version } = await store.read(path);
  const original = prepareEntry(path, data.toString());
  const { body } = parseEntry(path, original);
  for (const edit of ['    ' + body.trimStart(), body.trimEnd() + '  \n', '\n' + body, body.trim()]) {
    const next = original.slice(0, -body.length) + edit;
    const saved = await serializeEntry(store, path, version, next);
    assert.equal(parseEntry(path, saved.toString()).body, edit);
  }
});

test('relative Markdown references use the published route and cannot link readers to drafts', async () => {
  const draft = { fields: { title: 'Unreleased', description: 'Private', publication: 'draft' }, body: 'Preview' };
  const referring = { fields: { title: 'Article', description: 'Public', publication: 'published' }, body: '' };
  const validate = (link, publication = 'published') => {
    const record = { fields: { ...referring.fields, publication }, body: `[Read](${link})` };
    return validateRepository(store, new Map([
      ['content/blog/unreleased.md', draft], ['content/blog/article.md', record],
      ['content/blog/http-client.md', { ...referring, body: 'Example' }],
    ]));
  };
  for (const href of ['unreleased.md', './unreleased.md#more', '../blog/unreleased', 'unreleased?ref=here', '/blog/unreleased']) {
    await assert.rejects(validate(href), /public reference to content\/blog\/unreleased\.md/, href);
  }
  await assert.rejects(validate('missing.md'), /Missing reference/);
  await assert.rejects(validate('http-client.md'), /Missing reference/);
  await validate('./http-client.md#intro');
  await validate('unreleased.md', 'draft');
  for (const href of ['netlify-functions.md#details', '../about.md', './index.md', '#here', 'https://example.org/unreleased.md']) {
    await validate(href);
  }
});

test('calendar, link, publication, relationship, and source safeguards', async () => {
  const path = 'content/blog/fixture.md';
  const serialize = (extra, body = 'Example') => serializeEntry(store, path, null,
    `---\ntitle: Fixture\ndescription: Test\n${extra}\n---\n${body}`);
  for (const extra of ['createdAt: 2025-02-29T10:00:00Z', 'writtenAt: 2025-13-01', 'url: http://example.org',
    'url: javascript:alert(1)', 'publication: private', 'related: [missing-post]', 'related: [fixture]', 'tags: [missing-tag]']) {
    await assert.rejects(serialize(extra), { status: 422 }, extra);
  }
  await serialize('', '![Metadata: camera settings](/icon.png)\n\n![JavaScript: an introduction](/icon.png)\n\nSome data: example values');
  for (const body of ['[broken](/unknown)', '![missing](/uploads/missing.png)', '<iframe src="/">', '::arbitrary-component', '{{ unsafe }}',
    '[bad](data:text/html,test)', '[bad][1]\n\n[1]: data:text/html,hi', '[bad](javascript:alert)', '[bad](vbscript:run)']) {
    await assert.rejects(serialize('', body), { status: 422 }, body);
  }
  const draft = parseEntry(path, (await serialize('writtenAt: 2024-02-29', '```html\n<script>sample()</script>\n```')).toString());
  assert.equal(draft.fields.publication, 'draft');
  assert.equal(draft.fields.createdAt, undefined);
  const external = parseEntry(path, (await serialize('url: https://example.org\npublication: published\ncreatedAt: 2024-02-29T19:00:00+02:00', '')).toString());
  assert.equal(external.fields.createdAt, '2024-02-29T19:00:00+02:00');
  assert.equal(external.body, '');
});
