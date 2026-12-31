import assert from 'node:assert/strict';
import { mkdtemp, cp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { start } from './start.mjs';

export async function fixture(t, options) {
  const root = await mkdtemp(join(tmpdir(), 'cms-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const dir of ['content', 'settings', 'public']) await cp(dir, join(root, dir), { recursive: true });
  const server = await start(root, 0, { assistant: true, localPort: 1234, ...options });
  t.after(() => { server.stopAssistant(); server.close(); });
  return { root, url: `http://127.0.0.1:${server.address().port}/` };
}

export async function submit(page) {
  await page.getByRole('button', { name: 'Save locally' }).click();
  await page.getByRole('menuitem', { name: 'Save to disk' }).click();
}

export async function save(page) {
  await submit(page);
  const notice = page.getByRole('alert').last();
  await notice.waitFor();
  assert.match(await notice.innerText(), /saved/i);
  await notice.waitFor({ state: 'hidden', timeout: 15000 });
}

export function event(content, finish = false) {
  return 'data: ' + JSON.stringify({ choices: [{ delta: { content }, finish_reason: finish ? 'stop' : null }] }) + '\n\n';
}

export function completion(text, changes) {
  const block = changes ? '\n```changes\n' + JSON.stringify(changes) + '\n```' : '';
  return event(text + block, true) + 'data: [DONE]\n\n';
}
