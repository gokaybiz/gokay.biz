import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, cp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stringify } from 'yaml';
import { parseEntry, prepareEntry } from './entries.mjs';
import { createStore } from './store.mjs';
import { choices, saveContent, settingsPath } from './taxonomy.mjs';

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'cms-choices-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const dir of ['content', 'settings', 'public']) await cp(dir, join(root, dir), { recursive: true });
  const store = createStore(root);
  const read = async path => parseEntry(path, await readFile(join(root, path), 'utf8'));
  const save = async (path, data, extra) => saveContent(store, { path, data, version: (await store.read(path)).version, ...extra }, []);
  return { root, store, read, save };
}

const draft = 'content/blog/new-draft.md';
const original = 'content/blog/netlify-functions.md';
const body = '\n## Heading\n\nMarkdown *text*\n';
const source = tags => `---\ntitle: Draft\ndescription: Intro\npublication: draft\ncustom: preserved\ntags: [${tags}]\n---\n${body}`;

test('renames reach drafts and published posts; only last-use removals prune choices', async t => {
  const { root, store, read, save } = await fixture(t);
  await writeFile(join(root, draft), source('netlify, serverless'));
  const settings = await choices(store);
  const before = await read(original);
  settings.tags = ['Cloud', 'serverless', 'typescript', 'Unused'];
  await save(settingsPath, stringify(settings), { renames: { tags: [['netlify', 'Cloud']] } });
  assert.deepEqual((await read(original)).fields, { ...before.fields, tags: ['Cloud', 'serverless', 'typescript'] });
  assert.equal((await read(original)).body, before.body);
  const renamed = await read(draft);
  assert.equal(renamed.body, body);
  assert.equal(renamed.fields.custom, 'preserved');
  assert.deepEqual(renamed.fields.tags, ['Cloud', 'serverless']);
  await save(draft, source('serverless'));
  assert.deepEqual((await choices(store)).tags, settings.tags);
  const published = await readFile(join(root, original), 'utf8');
  await save(original, prepareEntry(original, published.replace(/- Cloud\n\s*/, '')));
  assert.deepEqual((await choices(store)).tags, ['serverless', 'typescript', 'Unused']);
});

test('project category renames include drafts and deletion requires an existing replacement', async t => {
  const { root, store, read, save } = await fixture(t);
  const project = 'content/projects/pixelator.yml';
  const hidden = 'content/projects/new-draft.yml';
  await writeFile(join(root, hidden), 'title: Sample\ndescription: Hidden\ncategory: Tools\ntechs: [Test]\norder: 100\npublication: draft\n');
  const settings = await choices(store);
  const renamed = { ...settings, projectCategories: ['Utilities', 'Research', 'Web'] };
  await save(settingsPath, stringify(renamed), { renames: { projectCategories: [['Tools', 'Utilities']] } });
  assert.equal((await read(project)).fields.category, 'Utilities');
  assert.equal((await read(hidden)).fields.category, 'Utilities');
  const data = stringify({ ...renamed, projectCategories: ['Research', 'Web'] });
  const { review } = await save(settingsPath, data);
  assert.ok(review.removals[0].count >= 2);
  for (const replacements of [[], ['Utilities']]) {
    await assert.rejects(save(settingsPath, data, { confirmation: { id: review.id, replacements } }), /Select a replacement/);
    assert.deepEqual(await choices(store), renamed);
  }
  await save(settingsPath, data, { confirmation: { id: review.id, replacements: ['Web'] } });
  assert.equal((await read(project)).fields.category, 'Web');
  assert.equal((await read(hidden)).fields.category, 'Web');
  assert.equal((await read(hidden)).fields.publication, 'draft');
});

test('delete plus rename/re-add keeps row identities distinct and requires explicit replacement', async t => {
  const { root, store, read, save } = await fixture(t);
  const extra = 'content/projects/research-draft.yml';
  await writeFile(join(root, extra), `title: Research draft\ndescription: Draft\ncategory: Research\ntechs: [Test]\norder: 100\npublication: draft\n`);
  const settings = await choices(store);
  const next = { ...settings, projectCategories: ['Research', 'Web'] };
  const intent = { renames: { projectCategories: [['Tools', 'Research']] }, removals: { projectCategories: ['Research'] } };
  const readded = await save(settingsPath, stringify(settings), { removals: intent.removals });
  assert.equal(readded.review.removals[0].name, 'Research');
  const reused = await save(settingsPath, stringify(next), { renames: intent.renames });
  assert.equal(reused.review.removals[0].name, 'Research');
  const { review } = await save(settingsPath, stringify(next), intent);
  assert.equal(review.removals[0].count, 4);
  await assert.rejects(save(settingsPath, stringify(next), {
    ...intent, confirmation: { id: readded.review.id, replacements: ['Web'] },
  }), /Review the removal again/);
  assert.equal(review.removals.length, 1);
  assert.equal(review.removals[0].name, 'Research');
  assert.deepEqual(await choices(store), settings);
  await assert.rejects(save(settingsPath, stringify(next), { ...intent, confirmation: { id: review.id, replacements: [] } }), /Select a replacement/);
  assert.deepEqual((await read(extra)).fields.category, 'Research');
  await save(settingsPath, stringify(next), { ...intent, confirmation: { id: review.id, replacements: ['Web'] } });
  assert.equal((await read(extra)).fields.category, 'Web');
  assert.equal((await read('content/projects/pixelator.yml')).fields.category, 'Research');
});

test('in-use removal requires a current review; changed files invalidate approval', async t => {
  const { root, store, read, save } = await fixture(t);
  const settings = await choices(store);
  const data = stringify({ ...settings, tags: settings.tags.slice(1) });
  const { review } = await save(settingsPath, data);
  assert.equal(review.removals[0].count, 1);
  assert.deepEqual(await choices(store), settings);
  await writeFile(join(root, draft), source('netlify'));
  await assert.rejects(save(settingsPath, data, { confirmation: review }), { status: 409 });
  assert.deepEqual(await choices(store), settings);
  assert.deepEqual((await read(draft)).fields.tags, ['netlify']);
  const retry = await save(settingsPath, data);
  assert.equal(retry.review.removals[0].count, 2);
  await save(settingsPath, data, { confirmation: retry.review });
  assert.deepEqual((await read(draft)).fields.tags, []);
  assert.deepEqual((await read(original)).fields.tags, ['serverless', 'typescript']);
});

test('oversized eligible content blocks taxonomy pruning without changing files', async t => {
  const { root, store, save } = await fixture(t);
  const oversized = 'content/blog/external-large.md';
  await writeFile(join(root, oversized), source('netlify') + 'x'.repeat(5 * 1024 * 1024));
  const settings = await choices(store);
  const published = await readFile(join(root, original), 'utf8');
  const unassigned = prepareEntry(original, published.replace("'netlify', ", ''));
  assert.ok(!parseEntry(original, unassigned).fields.tags.includes('netlify'));
  await assert.rejects(save(original, unassigned), { status: 400 });
  assert.equal(await readFile(join(root, original), 'utf8'), published);
  const data = stringify({ ...settings, tags: settings.tags.slice(1) });
  await assert.rejects(save(settingsPath, data), { status: 400 });
  assert.deepEqual(await choices(store), settings);
  assert.match(await readFile(join(root, settingsPath), 'utf8'), /netlify/);
  assert.match(await readFile(join(root, oversized), 'utf8'), /netlify/);
});
