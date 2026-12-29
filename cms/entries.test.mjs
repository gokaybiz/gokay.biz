import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from './store.mjs';
import { parseEntry, prepareEntry, serializeEntry } from './entries.mjs';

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

test('calendar, link, publication, relationship, and source safeguards', async () => {
  const path = 'content/blog/fixture.md';
  const serialize = (extra, body = 'Example') => serializeEntry(store, path, null,
    `---\ntitle: Fixture\ndescription: Test\n${extra}\n---\n${body}`);
  for (const extra of ['createdAt: 2025-02-29T10:00:00Z', 'writtenAt: 2025-13-01', 'url: http://example.org',
    'url: javascript:alert(1)', 'publication: private', 'related: [missing-post]', 'related: [fixture]', 'tags: [missing-tag]']) {
    await assert.rejects(serialize(extra), { status: 422 }, extra);
  }
  for (const body of ['[broken](/unknown)', '![missing](/uploads/missing.png)', '<iframe src="/">', '::arbitrary-component', '{{ unsafe }}']) {
    await assert.rejects(serialize('', body), { status: 422 }, body);
  }
  const draft = parseEntry(path, (await serialize('writtenAt: 2024-02-29', '```html\n<script>sample()</script>\n```')).toString());
  assert.equal(draft.fields.publication, 'draft');
  assert.equal(draft.fields.createdAt, undefined);
  const external = parseEntry(path, (await serialize('url: https://example.org\npublication: published\ncreatedAt: 2024-02-29T19:00:00+02:00', '')).toString());
  assert.equal(external.fields.createdAt, '2024-02-29T19:00:00+02:00');
  assert.equal(external.body, '');
});
