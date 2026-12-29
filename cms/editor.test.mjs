import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { completion, fixture, save, submit } from './test-helpers.mjs';
import { parseEntry } from './entries.mjs';

test('only the current checkout session may read or update local files', async t => {
  const { root, url } = await fixture(t);
  const token = (await (await fetch(url)).text()).match(/checkoutSession="(\w+)"/)[1];
  const call = (data, origin = url.slice(0, -1), session = token) => fetch(url + 'files', {
    method: 'POST', headers: { origin, authorization: `Bearer ${session}`, 'content-type': 'application/json' }, body: JSON.stringify(data),
  });
  const path = 'content/blog/netlify-functions.md';
  const read = { op: 'read', path };
  assert.equal((await call(read, 'https://other.invalid')).status, 403);
  assert.equal((await call(read, undefined, 'old-session')).status, 403);
  assert.equal((await call({ ...read, path: '.git/config' })).status, 400);
  const { data, version } = await (await call(read)).json();
  const save = { op: 'save', path, data, version };
  assert.equal((await call({ ...save, data: data.replace('2025-06-14', '2025-02-31') })).status, 422);
  assert.equal((await call({ ...save, data: data + '\n<script>alert(1)</script>' })).status, 422);
  await writeFile(join(root, path), data + 'External edit');
  assert.equal((await call(save)).status, 409);
  assert.ok((await readFile(join(root, path), 'utf8')).endsWith('External edit'));
});

test('stock imports are explicit, local and attributed; offline failures leave editing available', { timeout: 60000 }, async t => {
  const { root, url } = await fixture(t);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  const png = await readFile(join(root, 'public/icon.png'));
  const cors = { 'access-control-allow-origin': '*' };
  await page.route('**/*', route => {
    const target = new URL(route.request().url());
    if (target.href.startsWith(url)) return route.continue();
    if (target.hostname === 'commons.wikimedia.org') return route.fulfill({ headers: cors, json: { query: { pages: { one: {
      title: 'File:Mock forest', pageid: 42, imageinfo: [{ thumburl: 'https://upload.wikimedia.org/tree.png',
        descriptionurl: 'https://commons.wikimedia.org/wiki/File:Tree.png', extmetadata: { Artist: { value: '<b>Artist</b>' }, LicenseShortName: { value: 'CC BY' } } }],
    } } } } });
    if (target.hostname === 'upload.wikimedia.org') return route.fulfill({ headers: cors, contentType: 'image/png', body: png });
    return route.abort();
  });
  await page.goto(url + '#/collections/media/new');
  const button = name => page.getByRole('button', { name, exact: true });
  await button('Shared images & credits').click();
  await button('Lorem Picsum').click();
  await page.getByText('Failed to fetch').waitFor();
  await button('Wikimedia Commons').click();
  await page.getByRole('button', { name: /Import: Mock forest/ }).click();
  await page.getByRole('textbox', { name: /Alt text/ }).fill('Pine tree');
  await save(page);
  const record = parseEntry('mock-forest.yml', await readFile(join(root, 'settings/media/mock-forest.yml'), 'utf8'));
  assert.equal(record.fields.creator, 'Artist');
  assert.equal(record.fields.license, 'CC BY');
  assert.equal(record.fields.image, '/uploads/commons-42.png');
  assert.deepEqual(await readFile(join(root, 'public/uploads/commons-42.png')), png);
});

test('taxonomy changes populate project selectors; stale tabs cannot overwrite another author', { timeout: 90000 }, async t => {
  const { root, url } = await fixture(t);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(12000);
  await page.goto(url + '#/collections/settings/entries/taxonomy');
  await page.getByRole('textbox', { name: 'New project category' }).fill('Experiments');
  await page.getByRole('button', { name: 'Add project category' }).click();
  await save(page);
  const project = url + '#/collections/projects/entries/pixelator';
  await page.goto(project);
  const title = page.getByRole('textbox', { name: 'Title', exact: true });
  await title.waitFor();
  const other = await browser.newPage();
  await other.goto(project);
  await other.getByRole('textbox', { name: 'Title', exact: true }).fill('Stale edit');
  await page.getByRole('combobox', { name: 'Category' }).click();
  await page.getByRole('option', { name: 'Experiments' }).click();
  await title.fill('Pixelator revised');
  await save(page);
  await other.getByRole('button', { name: 'Save locally' }).click();
  await other.getByRole('menuitem', { name: 'Save to disk' }).click();
  await other.getByText(/changed on disk/).first().waitFor({ timeout: 10000 });
  const path = 'content/projects/pixelator.yml';
  const disk = parseEntry(path, await readFile(join(root, path), 'utf8'));
  assert.equal(disk.fields.category, 'Experiments');
  assert.equal(disk.fields.title, 'Pixelator revised');
  assert.equal(disk.fields.publication, undefined);
  await page.reload();
  await title.waitFor();
  assert.equal(await title.inputValue(), 'Pixelator revised');
  await page.getByRole('textbox', { name: 'New project category' }).fill('Prototypes');
  await page.getByRole('button', { name: 'Add project category' }).click();
  await save(page);
  const settings = join(root, 'settings/taxonomy.yml');
  const categories = parseEntry(settings, await readFile(settings, 'utf8')).fields.projectCategories;
  assert.ok(categories.includes('Prototypes'));
  assert.ok(!categories.includes('Experiments'));
  await page.goto(url + '#/collections/settings/entries/taxonomy');
  await page.getByRole('button', { name: 'Remove project category Prototypes' }).click();
  await submit(page);
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Replacement for Prototypes').selectOption('Tools');
  await confirmAndWait(page, path);
  assert.equal(parseEntry(path, await readFile(join(root, path), 'utf8')).fields.category, 'Tools');
});

test('inline additions, live options, cascaded renames, confirmation and last-use pruning', { timeout: 120000 }, async t => {
  const { root, url } = await fixture(t);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const context = await browser.newContext();
  context.setDefaultTimeout(10000);
  const post = await context.newPage();
  const settings = await context.newPage();
  const read = async path => parseEntry(path, await readFile(join(root, path), 'utf8')).fields;
  const choices = () => read('settings/taxonomy.yml');
  const tagList = () => read('content/blog/netlify-functions.md');
  const add = async (page, label, value) => {
    await page.getByRole('textbox', { name: 'New ' + label, exact: true }).fill(value);
    await page.getByRole('button', { name: 'Add ' + label, exact: true }).click();
  };
  await post.goto(url + '#/collections/posts/entries/netlify-functions');
  await post.getByRole('textbox', { name: 'New tag' }).waitFor();
  await settings.goto(url + '#/collections/settings/entries/taxonomy');
  await add(settings, 'tag', 'From settings');
  await save(settings);
  await post.getByRole('combobox', { name: /Tags/ }).click();
  await post.getByRole('option', { name: 'From settings' }).click();
  await add(post, 'tag', 'Åland');
  await add(post, 'blog category', 'Travel');
  await save(post);
  assert.ok((await tagList()).tags.includes('Åland'));
  assert.ok((await choices()).tags.includes('Åland'));
  assert.ok((await choices()).postCategories.includes('Travel'));
  await settings.reload();
  await settings.getByRole('textbox', { name: 'Edit blog category 1' }).fill('Places');
  await settings.getByRole('textbox', { name: 'Edit tag 5' }).fill('Öland');
  await save(settings);
  assert.ok((await tagList()).tags.includes('Öland'));
  assert.equal((await tagList()).category, 'Places');
  await settings.getByRole('button', { name: 'Remove tag Öland' }).click();
  await submit(settings);
  const dialog = settings.getByRole('dialog');
  await dialog.getByText(/Öland.*1 entry/).waitFor();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await settings.getByText(/Removal cancelled/).first().waitFor();
  assert.ok((await tagList()).tags.includes('Öland'));
  await settings.reload();
  await settings.getByRole('button', { name: 'Remove tag Öland' }).click();
  await submit(settings);
  await confirmAndWait(settings, 'content/blog/netlify-functions.md');
  assert.ok(!(await tagList()).tags.includes('Öland'));
  assert.ok(!(await choices()).tags.includes('Öland'));
  await post.reload();
  await add(post, 'blog category', 'New home');
  const tags = post.getByRole('combobox', { name: /Tags/ });
  await tags.focus();
  await tags.press('Backspace');
  await save(post);
  assert.deepEqual((await choices()).postCategories, ['New home']);
  assert.ok(!(await choices()).tags.includes('From settings'));
});

async function confirmAndWait(page, affectedPath) {
  const saved = page.waitForResponse(response => response.url().endsWith('/files')
    && response.request().postDataJSON()?.confirmation);
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm removal' }).click();
  const result = await (await saved).json();
  assert.ok(result.changed?.includes(affectedPath), JSON.stringify(result));
  await page.getByText('Entry saved', { exact: true }).waitFor();
}

test('offline Decap: edit, save, reopen, create a draft with media and publish', { timeout: process.argv.includes('--site') ? 600000 : 90000 }, async t => {
  const { root, url } = await fixture(t, {
    fetchImpl: async () => new Response(completion('AssistantPrivateCanary', [
      { path: 'description', value: 'Notes from the archipelago' },
      { path: 'publication', value: 'published' },
    ])),
  });
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(15000);
  await page.route('**/*', route => route.request().url().startsWith(url) ? route.continue() : route.abort());
  const existing = 'content/blog/netlify-functions.md';
  const file = join(root, existing);
  const original = (await readFile(file, 'utf8')).replace('featured: false', 'featured: false\nuntouched: Ångström');
  await writeFile(file, original);
  const text = name => page.getByRole('textbox', { name, exact: true });
  await page.goto(url);
  await page.getByRole('link', { name: /Testing Netlify/ }).click();
  await text('Description').fill('Revised — Göteborg');
  await save(page);
  const saved = parseEntry(existing, await readFile(file, 'utf8'));
  assert.equal(saved.fields.untouched, 'Ångström');
  assert.equal(saved.body, parseEntry(existing, original).body);
  assert.equal(saved.fields.createdAt, '2025-06-14T07:00:00.000Z');
  await page.reload();
  await text('Description').waitFor();
  assert.equal(await text('Description').inputValue(), 'Revised — Göteborg');
  await page.goto(url + '#/collections/posts/new');
  await page.getByText('draft', { exact: true }).waitFor();
  await text('Title').fill('Local test');
  await text('Description').fill('First entry');
  await text('New tag').fill('Skärgård');
  await page.getByRole('button', { name: 'Add tag', exact: true }).click();
  await page.getByRole('combobox', { name: /Related posts/ }).click();
  await page.getByRole('option', { name: /Testing Netlify/ }).click();
  await page.getByRole('button', { name: 'Choose an image' }).click();
  const buffer = await readFile(join(root, 'public/icon.png'));
  await page.locator('input[type=file][accept="image/*"]').setInputFiles({ name: 'example.png', mimeType: 'image/png', buffer });
  await page.getByRole('button', { name: 'Choose selected' }).click();
  await text('Thumbnail alt text (optional)').fill('Example illustration');
  await page.locator('[data-slate-editor]').click();
  await page.keyboard.insertText('## Draft heading\n\n![In the body](/uploads/example.png)');
  const button = name => page.getByRole('button', { name, exact: true });
  await button('AI Assistant').click();
  await button('Settings').click();
  await text('Model ID').fill('local-test');
  await button('Back to chat').click();
  await text('Message').fill('Suggest a short description.');
  await button('Send').click();
  await button('Apply').click();
  await button('Close assistant').click();
  assert.equal(await text('Description').inputValue(), 'Notes from the archipelago');
  await save(page);
  const draft = join(root, 'content/blog/local-test.md');
  const post = parseEntry(draft, await readFile(draft, 'utf8'));
  assert.equal(post.fields.publication, 'draft');
  assert.equal(post.fields.createdAt, undefined);
  assert.deepEqual(post.fields.tags, ['Skärgård']);
  assert.deepEqual(post.fields.related, ['netlify-functions']);
  assert.equal(post.fields.thumbnail, '/uploads/example.png');
  assert.deepEqual(await readFile(join(root, 'public/uploads/example.png')), buffer);
  assert.match(post.body, /## Draft heading/);
  await page.reload();
  await page.getByText('Testing Netlify Functions Locally', { exact: true }).first().waitFor();
  await page.getByText('Skärgård', { exact: true }).first().waitFor();
  assert.equal(await text('Description').inputValue(), 'Notes from the archipelago');
  await page.getByRole('combobox', { name: 'Publication' }).click();
  await page.getByRole('option', { name: 'published', exact: true }).click();
  await save(page);
  assert.equal(parseEntry(draft, await readFile(draft, 'utf8')).fields.publication, 'published');
  if (process.argv.includes('--site')) {
    const { verifySite } = await import('./verify-site.mjs');
    await verifySite(root, browser);
  }
});
