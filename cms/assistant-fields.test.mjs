import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { config } from './config.mjs';
import { parseEntry } from './entries.mjs';
import { describeEntry, readField, reviewChanges } from './assistant-fields.mjs';

const fixture = {
  collection: 'posts', path: 'content/blog/hello.md', data: {
    title: 'Hello', body: 'Existing **Markdown** and `code`', featured: false, score: 2,
    category: 'Notes', tags: ['old'], thumbnail: '/uploads/pic.png', thumbnailAlt: 'Old alt',
    gallery: [{ image: '/uploads/a.png', alt: 'A', caption: 'Caption' }],
    metadata: { summary: 'Nested summary' }, unknownSecret: 'never expose',
  },
  fields: [
    { name: 'title', label: 'Title', widget: 'string', required: true },
    { name: 'body', label: 'Body', widget: 'markdown' },
    { name: 'featured', label: 'Featured', widget: 'boolean' },
    { name: 'score', label: 'Score', widget: 'number', min: 1, max: 5 },
    { name: 'publication', label: 'Publication', widget: 'select', options: ['draft', 'published'] },
    { name: 'category', label: 'Category', widget: 'shared-choice', choices: 'postCategories' },
    { name: 'tags', label: 'Tags', widget: 'shared-choice', choices: 'tags', multiple: true },
    { name: 'thumbnail', label: 'Thumbnail', widget: 'image' },
    { name: 'thumbnailAlt', label: 'Thumbnail alt', widget: 'string' },
    { name: 'related', label: 'Related', widget: 'relation' },
    { name: 'gallery', label: 'Gallery', widget: 'list', fields: [
      { name: 'image', label: 'Image', widget: 'image' }, { name: 'alt', label: 'Alt', widget: 'string', required: true }, { name: 'caption', label: 'Caption', widget: 'string' },
    ] },
    { name: 'metadata', label: 'Metadata', widget: 'object', fields: [{ name: 'summary', label: 'Summary', widget: 'text' }] },
    { name: 'token', label: 'Token', widget: 'string', hidden: true },
  ],
};

test('describes only allowed declared fields, including existing nested leaves', () => {
  const entry = describeEntry(fixture, { postCategories: ['Notes'], tags: ['old'] });
  assert.equal(entry.collection, 'posts');
  assert.deepEqual(entry.fields.map(f => f.path), ['title', 'body', 'featured', 'score', 'category', 'tags', 'thumbnailAlt', 'gallery.0.alt', 'gallery.0.caption', 'metadata.summary']);
  assert.equal(entry.fields.find(f => f.path === 'missing'), undefined);
  assert.equal(entry.fields.find(f => f.path === 'newField'), undefined);
  assert.equal(entry.fields.find(f => f.path === 'category').choices, 'postCategories');
  assert.equal(entry.fields.find(f => f.path === 'score').min, 1);
  assert.equal(readField(fixture, 'gallery.0.alt'), 'A');
  assert.equal(readField(fixture, 'gallery.9.alt'), null);
  assert.equal(readField(fixture, '__proto__.polluted'), null);
});

test('reviews valid edits, trims shared choice additions, and skips no-ops', () => {
  const entry = describeEntry(fixture, { postCategories: ['Notes'], tags: ['old'] });
  const result = reviewChanges(entry, [
    { path: 'title', value: 'New title' }, { path: 'category', value: '  Essays  ' },
    { path: 'tags', value: ['old', 'new'] }, { path: 'featured', value: false },
    { path: 'body', value: 'Safe **Markdown**, `code`, and ::component{#safe}' },
  ]);
  assert.deepEqual(result.rejected, []);
  assert.equal(result.changes.length, 4);
  assert.deepEqual(result.changes.find(c => c.path === 'category'), { path: 'category', label: 'Category', before: 'Notes', value: 'Essays', choices: 'postCategories' });
  assert.deepEqual(result.changes.find(c => c.path === 'tags').choices, 'tags');
});

test('metadata prose is allowed, but active URL schemes remain ineligible', () => {
  const entry = describeEntry(fixture);
  const { changes } = reviewChanges(entry, [
    { path: 'body', value: '![Metadata: camera settings](/icon.png)' },
    { path: 'title', value: 'Metadata: camera settings' },
    { path: 'thumbnailAlt', value: 'JavaScript: an introduction' },
  ]);
  assert.equal(changes.length, 3);
  for (const value of ['[bad](data:text/html,hi)', '[bad][1]\n\n[1]: data:text/html,hi', 'javascript:alert(1)', '[bad](vbscript:run)', '[bad](javascript: alert(1))']) {
    assert.equal(reviewChanges(entry, [{ path: 'body', value }]).rejected.length, 1);
  }
});

test('rejects unknown, duplicate, unsafe, mistyped, required, and out-of-range edits', () => {
  const entry = describeEntry(fixture, { postCategories: ['Notes'], tags: ['old'] });
  const result = reviewChanges(entry, [
    { path: 'unknownSecret', value: 'x' }, { path: 'gallery.7.alt', value: 'x' },
    { path: 'title', value: '' }, { path: 'featured', value: 'true' },
    { path: 'score', value: 8 }, { path: 'body', value: '<script>alert(1)</script>' },
    { path: 'body', value: 'javascript:alert(1)' }, { path: '__proto__.polluted', value: 'x' },
    { path: 'title', value: 'duplicate' }, { path: 'title', value: 'again' },
  ]);
  assert.equal(result.changes.length, 0);
  assert.equal(result.rejected.length, 10);
  assert.match(result.rejected[2].reason, /required/);
  assert.match(result.rejected[4].reason, /maximum/);
  assert.match(result.rejected[5].reason, /unsafe/);
  assert.match(result.rejected[9].reason, /duplicate/);
});

test('represents absent optional values as null and omits oversized values', () => {
  const snap = { collection: 'pages', data: { huge: 'x'.repeat(20_001) }, fields: [
    { name: 'optional', label: 'Optional', widget: 'text', required: false }, { name: 'huge', label: 'Huge', widget: 'text' },
  ] };
  const entry = describeEntry(snap);
  assert.deepEqual(entry.fields, [{ path: 'optional', label: 'Optional', type: 'text', value: null }]);
  assert.equal(entry.omitted, 1);
});

test('only complete fields fit the context budget; hidden and credential values stay private', () => {
  const data = Object.fromEntries(['one', 'two', 'three', 'four'].map(name => [name, 'x'.repeat(19_000)]));
  Object.assign(data, { apiKey: 'secret', token: 'secret', last: 'fits' });
  const fields = Object.keys(data).map(name => ({ name, widget: 'text' }));
  const description = describeEntry({ collection: 'posts', data, fields });
  assert.equal(description.omitted, 1);
  assert.deepEqual(description.fields.map(f => f.path), ['one', 'two', 'three', 'last']);
  assert.doesNotMatch(JSON.stringify(description), /secret/);
  assert.equal(reviewChanges(description, [{ path: 'four', value: 'overwrite' }]).changes.length, 0);
});

test('the actual schema exposes résumé details, not relationships, and preserves code and allowed MDC', async () => {
  for (const [collection, path] of [['posts', 'content/blog/netlify-functions.md'], ['pages', 'content/pages/contact.md'], ['pages', 'content/pages/cv.md']]) {
    const { fields: data, body } = parseEntry(path, await readFile(path, 'utf8'));
    const schema = config.collections.find(c => c.name === collection);
    const fields = schema.fields ?? schema.files.find(f => f.file === path).fields;
    const entry = describeEntry({ collection, fields, data: { ...data, body } });
    assert.ok(!entry.fields.some(f => /(?:projectIds|researchIds|publication|\.url|related)$/.test(f.path)));
    if (path.endsWith('cv.md')) assert.ok(entry.fields.some(f => f.path === 'cv.experience.0.details'));
    const changed = body + '\nUpdated.';
    const result = reviewChanges(entry, [{ path: 'body', value: changed }]);
    assert.deepEqual(result.rejected, []);
    assert.equal(result.changes[0].value, changed);
  }
});

test('excludes settings taxonomy choice-list fields', () => {
  const entry = describeEntry({ collection: 'settings', path: 'settings/taxonomy.yml', data: { tags: ['x'] }, fields: [{ name: 'tags', label: 'Tags', widget: 'choice-list' }] });
  assert.deepEqual(entry.fields, []);
});
