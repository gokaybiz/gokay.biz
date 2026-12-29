import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { join } from 'node:path';
import { readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { parseEntry } from './entries.mjs';
import { writingGuidance } from './config.mjs';
import { completion, event, fixture, save } from './test-helpers.mjs';

const post = '#/collections/posts/entries/netlify-functions';
const project = '#/collections/projects/entries/pixelator';

async function open(t, url, path = post) {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1360, height: 820 } });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  t.after(() => assert.deepEqual(errors, []));
  await page.route('**/*', route => route.request().url().startsWith(url) ? route.continue() : route.abort());
  const button = name => page.getByRole('button', { name, exact: true });
  const text = name => page.getByRole('textbox', { name, exact: true });
  const card = field => page.getByRole('region', { name: `Review ${field}`, exact: true });
  const send = async prompt => {
    const message = page.getByRole('complementary', { name: 'AI Assistant' }).getByRole('textbox', { name: 'Message' });
    await message.fill(prompt);
    await message.press('Enter');
  };
  await page.goto(url + path);
  await button('AI Assistant').click();
  await button('Settings').click();
  await page.getByLabel('Provider', { exact: true }).selectOption('local');
  await text('Model ID').fill('fixture');
  await page.getByLabel('Remember chats on this device').check();
  await button('Back to chat').click();
  return { page, button, text, card, send };
}

// A real loopback socket exercises the same streaming and abort paths as a local model.
async function model(t, respond) {
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    respond(res, JSON.parse(Buffer.concat(chunks).toString()), req.url);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.close(); server.closeAllConnections(); });
  return server.address().port;
}

test('AI reviews the live draft, protects concurrent edits, supports undo and saves only through Decap', { timeout: 60000 }, async t => {
  const received = [];
  let finish;
  const localPort = await model(t, (res, body, path) => {
    received.push({ body, path });
    res.write(event('Reviewing the draft…'));
    finish = () => res.end(completion(' Here is my suggestion.', [
      { path: 'title', value: 'A new title' },
      { path: 'description', value: 'A new summary' },
      { path: 'body', value: '## A new heading\n\nMarkdown *stays* intact.' },
      { path: 'tags', value: ['typescript', 'netlify', 'serverless', 'Skåne'] },
      { path: 'category', value: 'Coding' },
      { path: 'publication', value: 'draft' },
      { path: 'related', value: ['private'] },
    ]));
  });
  const { root, url } = await fixture(t, { localPort });
  const { page, button, text, card, send } = await open(t, url);
  const path = 'content/blog/netlify-functions.md';
  const read = () => readFile(join(root, path), 'utf8');
  const original = await read();
  // Decap remounts controls on an external patch, after its draft store updates.
  const expectValue = async (label, value) => {
    await page.waitForFunction(value => [...document.querySelectorAll('#nc-root input, #nc-root textarea')].some(el => el.value === value), value);
    assert.equal(await text(label).inputValue(), value);
  };
  await text('Title').fill('Unsaved title');
  await send('Suggest changes');
  await page.getByText('Reviewing the draft…', { exact: true }).waitFor();
  assert.equal(received[0].path, '/v1/chat/completions');
  assert.match(received[0].body.messages[0].content, /Unsaved title/);
  assert.equal(await button('Apply').count(), 0);
  await text('Title').click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText('My newer edit');
  assert.equal(await text('Title').inputValue(), 'My newer edit');
  finish();
  await page.getByText(/Skipped 2 invalid/).waitFor();
  await card('Description').getByRole('button', { name: 'Apply' }).click();
  await expectValue('Description', 'A new summary');
  await card('Description').getByRole('button', { name: 'Undo' }).click();
  await expectValue('Description', parseEntry(path, original).fields.description);
  await card('Category').getByRole('button', { name: 'Discard' }).click();
  await button('Apply all').click();
  assert.equal(await text('Title').inputValue(), 'My newer edit');
  page.once('dialog', dialog => dialog.accept());
  await button('Apply anyway').click();
  await expectValue('Title', 'A new title');
  await card('Title').getByRole('button', { name: 'Undo' }).click();
  await expectValue('Title', 'My newer edit');
  await page.locator('[data-slate-editor]').getByText(/A new heading/).first().waitFor();
  assert.equal(await read(), original);
  await save(page);
  assert.equal(await button('Undo').count(), 0);
  const saved = parseEntry(path, await read());
  assert.equal(saved.fields.title, 'My newer edit');
  assert.equal(saved.fields.category, undefined);
  assert.equal(saved.fields.publication, undefined);
  assert.ok(saved.fields.tags.includes('Skåne'));
  assert.match(saved.body, /Markdown \*stays\* intact/);
  assert.match(await readFile(join(root, 'settings/taxonomy.yml'), 'utf8'), /Skåne/);
  await page.reload();
  await button('AI Assistant').click();
  await page.getByText('Suggest changes', { exact: true }).waitFor();
  assert.equal(await button('Apply all').count(), 0);
  assert.equal(await text('Title').inputValue(), 'My newer edit');
  await page.goto(url + project);
  await text('Title').waitFor();
  await page.waitForFunction(() => window.CMS.editor.getCurrentEntry()?.collection === 'projects');
  assert.equal(await page.getByText('Suggest changes', { exact: true }).count(), 0);
});

test('repository instructions follow the open file and sharing mode in Settings and at the model', { timeout: 45000 }, async t => {
  const prompts = [];
  const { url } = await fixture(t, { fetchImpl: async (_, options) => {
    prompts.push(JSON.parse(options.body).messages[0].content);
    return new Response(completion(`Received ${prompts.length}`));
  } });
  const { page, button, text, send } = await open(t, url, '#/collections/pages/entries/cv');
  const check = async draft => {
    const rules = writingGuidance(draft);
    await button('Settings').click();
    const guidance = page.locator('#checkout-assistant #guidance');
    if (rules.length) {
      await guidance.locator('summary').click();
      assert.deepEqual(await guidance.locator('p').allTextContents(), rules);
      await guidance.locator('summary').click();
    } else assert.equal(await guidance.isVisible(), false);
    await text('Writing instructions').fill('Keep my spelling');
    await button('Back to chat').click();
    const n = prompts.length + 1;
    await send('What would you improve?');
    await page.getByText(`Received ${n}`, { exact: true }).waitFor();
    const system = prompts.at(-1);
    assert.ok(system.includes([...rules, 'Writing preferences: Keep my spelling'].join('\n')));
    assert.doesNotMatch(system, /content\/pages\/(?:cv|about)\.md/);
  };
  await check({ collection: 'pages', path: 'content/pages/cv.md' });
  await page.getByLabel('This entry', { exact: true }).uncheck();
  await check();
  assert.ok(prompts.at(-1).includes('No entry is shared.'));
  assert.doesNotMatch(prompts.at(-1), /Collection instructions:|File instructions:/);
  await page.getByLabel('This entry', { exact: true }).check();
  await page.goto(url + '#/collections/pages/entries/about');
  await page.waitForFunction(() => window.CMS.editor.getCurrentEntry()?.path === 'content/pages/about.md');
  if (await button('AI Assistant').isVisible()) await button('AI Assistant').click();
  await check({ collection: 'pages', path: 'content/pages/about.md' });
});

test('AI cancellation, entry switches, failures and disabled sharing never apply partial suggestions', { timeout: 60000 }, async t => {
  const requests = [];
  let stopped = 0;
  const localPort = await model(t, (res, input) => {
    requests.push(input);
    const prompt = input.messages.at(-1).content;
    if (prompt === 'Private') return res.end(completion('Advice only', [{ path: 'title', value: 'Not allowed' }]));
    if (prompt === 'Bad') return res.end(completion('Broken\n```changes\nwrong\n```'));
    res.on('close', () => { stopped++; });
    res.write(event('Partial text\n```changes\n[{"path":"title","value":"Not complete"}]\n```'));
  });
  const { url } = await fixture(t, { localPort });
  const { page, button, text, send } = await open(t, url);
  const original = await text('Title').inputValue();
  await send('Stop this');
  await page.getByText('Partial text', { exact: true }).waitFor();
  await button('Stop').click();
  await button('Send').waitFor();
  assert.equal(await button('Apply').count(), 0);
  await send('Bad');
  await page.getByRole('status').filter({ hasText: /Could not read/ }).waitFor();
  await page.getByLabel('This entry', { exact: true }).uncheck();
  assert.match(await page.locator('#checkout-assistant #privacy').textContent(), /messages, instructions and attachments.*No entry fields/);
  await send('Private');
  await page.getByText('Advice only', { exact: true }).waitFor();
  assert.equal(requests.at(-1).messages.length, 2);
  assert.doesNotMatch(JSON.stringify(requests.at(-1)), /Testing Netlify|netlify-functions|Partial text/);
  assert.equal(await button('Apply').count(), 0);
  assert.equal(await text('Title').inputValue(), original);
  await page.getByLabel('This entry', { exact: true }).check();
  await send('Switch entries');
  await page.getByText('Partial text', { exact: true }).last().waitFor();
  await page.waitForFunction(() => document.querySelector('#checkout-assistant').shadowRoot.querySelector('#status').textContent.includes('Preparing'));
  await page.goto(url + project);
  await page.waitForFunction(() => window.CMS.editor.getCurrentEntry()?.collection === 'projects');
  assert.equal(await text('Title').inputValue(), 'Pixelator');
  assert.equal(stopped, 2);
  assert.equal(await button('Apply').count(), 0);
});

test('opt-in research, files, follow-ups and tab-only credentials stay scoped to the selected provider', { timeout: 60000 }, async t => {
  const calls = [];
  const { root, url } = await fixture(t, { fetchImpl: async (target, options) => {
    calls.push({ target, headers: options.headers, body: JSON.parse(options.body) });
    if (target.includes('firecrawl')) return Response.json({ data: { web: [{ title: 'Source <em>text</em>', url: 'https://example.test/a', description: 'Useful excerpt.' }] } });
    return new Response(completion('A reply with <img src=x onerror=alert(1)>'));
  } });
  const { page, text, button, send } = await open(t, url);
  await button('Settings').click();
  await page.getByLabel('Provider', { exact: true }).selectOption('openai');
  await text('Model ID').fill('test-cloud');
  await page.getByLabel('Provider API key').fill('provider-canary');
  await page.getByLabel('Firecrawl key for optional web search').fill('search-canary');
  await text('Writing instructions').fill('Use Swedish');
  await button('Back to chat').click();
  await page.getByLabel('Search the web').check();
  await text('Search query for Firecrawl').fill('Stockholm');
  const picker = page.locator('#checkout-assistant input[type=file]');
  await picker.setInputFiles([
    { name: 'sample.txt', mimeType: 'text/plain', buffer: Buffer.from('Text attachment') },
    { name: 'sample.png', mimeType: 'image/png', buffer: await readFile(join(root, 'public/icon.png')) },
  ]);
  await button('Remove attachment sample.png').waitFor();
  await send('First question');
  await page.getByText('A reply with <img src=x onerror=alert(1)>', { exact: true }).waitFor();
  await button('Stop').waitFor({ state: 'hidden' });
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0].body, { query: 'Stockholm', limit: 5 });
  assert.equal(calls[0].headers.Authorization, 'Bearer search-canary');
  assert.equal(calls[1].headers.Authorization, 'Bearer provider-canary');
  assert.match(calls[1].body.messages[0].content, /Useful excerpt/);
  assert.match(calls[1].body.messages[0].content, /Use Swedish/);
  assert.match(calls[1].body.messages[1].content[1].text, /Text attachment/);
  assert.match(calls[1].body.messages[1].content[2].image_url.url, /^data:image\/jpeg;base64,/);
  assert.equal(await page.locator('#checkout-assistant img').count(), 0);
  assert.equal(await page.getByRole('link', { name: /example.test/ }).getAttribute('href'), 'https://example.test/a');
  await send('Follow up');
  await button('Stop').waitFor({ state: 'hidden' });
  assert.equal(calls.length, 3);
  assert.match(JSON.stringify(calls[2].body), /First question/);
  assert.doesNotMatch(JSON.stringify(calls[2].body), /Text attachment|base64,/);
  assert.doesNotMatch(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage])), /provider-canary|search-canary|Text attachment/);
  await page.setViewportSize({ width: 320, height: 650 });
  const bounds = await page.getByRole('complementary', { name: 'AI Assistant' }).boundingBox();
  assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= 320);
  await button('Settings').click();
  await page.getByLabel('Provider', { exact: true }).selectOption('local');
  assert.equal(await page.getByLabel('Provider API key').inputValue(), '');
  await button('Back to chat').click();
  assert.equal(await page.getByText('First question', { exact: true }).count(), 0);
  await button('Settings').click();
  await button('Clear keys').click();
  assert.equal(await page.getByLabel('Firecrawl key for optional web search').inputValue(), '');
  page.once('dialog', dialog => dialog.accept());
  await button('Erase saved chats').click();
  assert.equal(await page.evaluate(() => Object.keys(localStorage).some(k => k.startsWith('decap-assistant:') && k.includes(':chat:'))), false);
});

test('starter prompts respect sharing and unsent text, and send only on request', { timeout: 45000 }, async t => {
  const calls = [];
  const { url } = await fixture(t, { fetchImpl: async (_, options) => {
    calls.push(JSON.parse(options.body));
    return new Response(completion('A brief summary.'));
  } });
  const { page, button, text } = await open(t, url);
  const message = text('Message');
  await page.setViewportSize({ width: 320, height: 650 });
  assert.equal(await page.locator('#checkout-assistant #thread').evaluate(el => el.scrollTop), 0);
  await message.fill('My unfinished question');
  assert.equal(await button('Summarize').isDisabled(), true);
  await page.getByLabel('This entry', { exact: true }).uncheck();
  assert.equal(await button('Summarize').count(), 0);
  assert.equal(await button('Improve writing').isDisabled(), true);
  await page.getByLabel('This entry', { exact: true }).check();
  assert.equal(await message.inputValue(), 'My unfinished question');
  for (const [label, expected] of [
    ['Proofread', 'Proofread this entry.'],
    ['Improve title', 'Suggest a better title for this entry.'],
    ['SEO description', 'Write a short description of this entry for search engines.'],
    ['Summarize', 'Summarize this entry.'],
  ]) {
    await message.fill('');
    await button(label).click();
    assert.equal(await message.inputValue(), expected);
    assert.equal(await button('Suggest tags').isDisabled(), true);
  }
  assert.equal(calls.length, 0);
  await button('Send').click();
  await page.getByText('A brief summary.', { exact: true }).waitFor();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].messages.at(-1).content, 'Summarize this entry.');
  assert.equal(await button('Apply').count(), 0);
});

test('local discovery, field prompts and recoverable failures never trigger unsolicited model requests', { timeout: 60000 }, async t => {
  const calls = [], prompts = [];
  const { url } = await fixture(t, { fetchImpl: async (target, options) => {
    calls.push(target);
    if (target.endsWith('/models')) return Response.json({ data: [{ id: 'my-local-model' }] });
    const input = JSON.parse(options.body);
    prompts.push(input);
    assert.equal(input.model, 'my-local-model');
    if (input.messages.at(-1).content === 'Offline') return new Response('private failure details', { status: 503 });
    return new Response(completion('Suggestion', [
      { path: 'description', value: 'Proposed text' }, { path: 'title', value: 'A new title' },
    ]));
  } });
  const { page, button, text, send, card } = await open(t, url);
  await button('Close assistant').click();
  await button('Ask AI').first().click();
  assert.match(await text('Message').inputValue(), /Title \(title\)/);
  await button('Settings').click();
  assert.deepEqual(calls, []);
  await button('List local models').click();
  await page.getByRole('combobox', { name: 'Available models' }).selectOption('my-local-model');
  assert.equal(await text('Model ID').inputValue(), 'my-local-model');
  assert.deepEqual(calls, ['http://127.0.0.1:1234/v1/models']);
  await button('Back to chat').click();
  await send('Offline');
  await page.getByRole('status').filter({ hasText: /Assistant request failed/ }).waitFor();
  assert.doesNotMatch(await page.locator('#checkout-assistant #thread').textContent(), /private failure/);
  assert.equal(await text('Message').inputValue(), 'Offline');
  await send('Try again');
  await button('Discard all').click();
  assert.equal(await button('Apply').count(), 0);
  await send('Only description');
  await card('Description').getByRole('button', { name: 'Apply' }).click();
  assert.match(prompts.at(-1).messages.at(-2).content, /A new title/);
  assert.doesNotMatch(await page.evaluate(() => JSON.stringify(localStorage)), /A new title/);
  await page.waitForFunction(() => window.CMS.editor.getCurrentEntry()?.data.description === 'Proposed text');
  await text('Description').click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText('Edited by hand');
  assert.equal(await button('Undo').isDisabled(), true);
  page.once('dialog', dialog => dialog.accept());
  await button('Clear chat').click();
  assert.equal(await button('Undo').count(), 0);
  assert.equal(await text('Description').inputValue(), 'Edited by hand');
  assert.equal(calls.length, 4);
});

test('reordered gallery rows stay protected and Undo preserves a manually added tag across widget remounts', { timeout: 60000 }, async t => {
  let request;
  const { root, url } = await fixture(t, { fetchImpl: async (target, options) => {
    request = JSON.parse(options.body);
    return new Response(completion('A few ideas', [
      { path: 'gallery.0.alt', value: 'New caption for the first image' },
      { path: 'tags', value: ['Proposed tag'] },
      { path: 'thumbnailAlt', value: 'Improved description' },
      { path: 'category', value: 'Proposed category' },
    ]));
  } });
  const path = join(root, 'content/blog/netlify-functions.md');
  const original = await readFile(path, 'utf8');
  await writeFile(path, original.replace(/^---\n/, `---
thumbnail: /icon.png
thumbnailAlt: Original description
gallery:
  - { image: /icon.png, alt: Same, caption: Left }
  - { image: /icon.png, alt: Same, caption: Right }
`));
  const { page, button, text, send, card } = await open(t, url);
  await text('New tag').fill('Manual tag');
  await button('Add tag').click();
  await button('Attach thumbnail').click();
  await button('Remove attachment icon.png').waitFor();
  await send('Review images and tags');
  await button('Apply all').waitFor();
  assert.match(request.messages.at(-1).content.at(-1).image_url.url, /^data:image\/jpeg;base64,/);
  await page.evaluate(() => {
    const { editor } = window.CMS;
    editor.applyFieldPatch([{ path: 'gallery', value: editor.getCurrentEntry().data.gallery.reverse() }]);
  });
  await page.getByText('List changed. Request a fresh suggestion.').waitFor();
  assert.equal(await card('Alt text (gallery.0)').getByRole('button', { name: 'Apply' }).isDisabled(), true);
  await button('Apply all').click();
  for (const field of ['Tags', 'Category']) await card(field).getByRole('button', { name: 'Undo' }).click();
  await page.route(url + 'files', async route => {
    if (route.request().postDataJSON().op === 'save') {
      assert.equal(await button('Undo').isDisabled(), true);
      assert.equal(await button('Send').isDisabled(), true);
    }
    await route.continue();
  });
  await save(page);
  const taxonomy = await readFile(join(root, 'settings/taxonomy.yml'), 'utf8');
  assert.match(taxonomy, /Manual tag/);
  assert.doesNotMatch(taxonomy, /Proposed tag|Proposed category/);
  const { fields } = parseEntry(path, await readFile(path, 'utf8'));
  assert.equal(fields.thumbnailAlt, 'Improved description');
  assert.equal(fields.gallery[0].caption, 'Right');
  assert.equal(fields.gallery[0].alt, 'Same');
});

test('a disabled assistant leaves the editor fully usable without an AI service', { timeout: 45000 }, async t => {
  const { root, url } = await fixture(t, { assistant: false });
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(url + project);
  await page.getByRole('textbox', { name: 'Title', exact: true }).fill('An ordinary edit');
  assert.equal(await page.locator('#checkout-assistant').count(), 0);
  assert.equal(await page.getByRole('button', { name: 'Ask AI' }).count(), 0);
  await save(page);
  assert.match(await readFile(join(root, 'content/projects/pixelator.yml'), 'utf8'), /An ordinary edit/);
  assert.equal((await fetch(url + 'assistant', { method: 'POST' })).status, 404);
});

test('chat uses the checkout session, origin and media type, with no public provider source or arbitrary URLs', async t => {
  const { url } = await fixture(t, { fetchImpl: async () => assert.fail('must not fetch') });
  const token = (await (await fetch(url)).text()).match(/checkoutSession="(\w+)"/)[1];
  const call = (overrides = {}) => fetch(url + 'assistant', { method: 'POST', headers: {
    origin: url.slice(0, -1), 'content-type': 'application/json', authorization: `Bearer ${token}`, ...overrides,
  }, body: JSON.stringify({ provider: 'https://invalid.test', model: 'test', messages: [{ role: 'user', content: 'hi' }] }) });
  for (const headers of [{ origin: 'https://invalid.test' }, { authorization: 'Bearer old' }, { 'content-type': 'text/plain' }]) {
    assert.equal((await call(headers)).status, 403);
  }
  assert.match(await (await call()).text(), /Invalid assistant request/);
  assert.equal((await fetch(url + 'assistant-provider.mjs')).status, 404);
  assert.equal((await fetch(url + 'assistant')).status, 404);
});
