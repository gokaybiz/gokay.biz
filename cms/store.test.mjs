import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { mkdtemp, mkdir, readFile, readdir, symlink, link, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createStore } from './store.mjs';

async function fixture(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'cms-store-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return { root, store: createStore(root) };
}
const status = (n) => (e) => e?.status === n;

test('approved text paths save, read, list and version-check against bytes', async (t) => {
  const { root, store } = await fixture(t);
  const first = await store.save({ path: 'content/blog/hello.md', version: null, data: Buffer.from('one') });
  assert.match(first.version, /^[a-f0-9]{64}$/);
  assert.deepEqual((await store.read(first.path)).data, Buffer.from('one'));
  assert.deepEqual(await store.list(), [first]);
  await assert.rejects(store.save({ path: first.path, version: '0'.repeat(64), data: Buffer.from('bad') }), status(409));
  assert.equal((await readFile(path.join(root, first.path), 'utf8')), 'one');
  const second = await store.save({ path: first.path, version: first.version, data: Buffer.from('two') });
  assert.notEqual(second.version, first.version);
  assert.equal((await store.read(first.path)).data.toString(), 'two');
});

test('list fails closed when an eligible text record is too large to scan', async (t) => {
  const { root, store } = await fixture(t);
  await mkdir(path.join(root, 'content/blog'), { recursive: true });
  const eligible = path.join(root, 'content/blog/large.md');
  await writeFile(eligible, Buffer.alloc(5 * 1024 * 1024 + 1, 0x78));
  await assert.rejects(store.list(), status(400));
  assert.equal((await readFile(eligible)).length, 5 * 1024 * 1024 + 1);
  const saved = await store.save({ path: 'content/blog/ordinary.md', version: null, data: Buffer.from('small') });
  assert.equal((await store.read(saved.path)).data.toString(), 'small');
});

test('unsafe paths, unsupported paths and malformed payloads are rejected', async (t) => {
  const { store } = await fixture(t);
  for (const value of ['../content/blog/a.md', 'content\\blog\\a.md', '/content/blog/a.md', 'content/blog/x.txt', 'settings/media/a.yml/..', 'public/.git/private.png', 'content/blog/.env.md', 'content/blog/index.txt', 'public/uploads/../../secret.png']) {
    await assert.rejects(store.read(value), status(400));
  }
  await assert.rejects(store.save({ path: 'content/blog/a.md', version: null, data: 'text' }), status(400));
  await assert.rejects(store.save({ path: 'content/blog/a.md', version: 'wrong', data: Buffer.from('x') }), status(400));
  await assert.rejects(store.read('content/blog/missing.md'), status(404));
});

test('symlinks and hardlinks cannot be read or overwritten', async (t) => {
  const { root, store } = await fixture(t);
  await mkdir(path.join(root, 'content/blog'), { recursive: true });
  const outside = path.join(root, 'outside');
  await writeFile(outside, 'secret');
  await symlink(outside, path.join(root, 'content/blog/link.md'));
  await assert.rejects(store.read('content/blog/link.md'), status(400));
  await assert.rejects(store.list(), status(400));
  await writeFile(path.join(root, 'content/blog/hard.md'), 'secret');
  await link(path.join(root, 'content/blog/hard.md'), path.join(root, 'alias'));
  await assert.rejects(store.read('content/blog/hard.md'), status(400));
});

test('uploads are create-only, signature-checked, and exclusive on collision', async (t) => {
  const { store } = await fixture(t);
  const png = await readFile(new URL('../public/icon.png', import.meta.url));
  await assert.rejects(store.save({ path: 'public/uploads/truncated.png', version: null, data: png.subarray(0, 10) }), status(400));
  await assert.rejects(store.save({ path: 'public/uploads/bad.png', version: null, data: Buffer.from('not png') }), status(400));
  const saved = await store.save({ path: 'public/uploads/good.png', version: null, data: png });
  assert.equal((await store.read(saved.path)).version, saved.version);
  await assert.rejects(store.save({ path: saved.path, version: null, data: png }), status(409));
  await assert.rejects(store.save({ path: saved.path, version: saved.version, data: png }), status(400));
});

test('two stores cannot both replace a version; failed saves roll back only their own attachments', async t => {
  const { root, store } = await fixture(t);
  const original = await store.save({ path: 'content/blog/one.md', data: Buffer.from('one'), version: null });
  const results = await Promise.allSettled([store, createStore(root)].map((s, i) => s.save({ ...original, data: Buffer.from(String(i)) })));
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  const png = await readFile(new URL('../public/icon.png', import.meta.url));
  const existing = { path: 'public/uploads/already.png', data: png };
  const attached = { path: 'public/uploads/posts/one/body/icon.png', data: png };
  await store.save({ ...existing, version: null });
  await assert.rejects(store.save({ ...original, data: Buffer.from('stale') }, [attached, existing]), status(409));
  await assert.rejects(store.read(attached.path), status(404));
  assert.deepEqual((await store.read(existing.path)).data, png);
  await assert.rejects(store.save({ ...original, data: Buffer.from('stale') }, [attached]), status(409));
  await assert.rejects(store.read(attached.path), status(404));
});

test('saveBatch commits multiple text files and rejects stale batches without partial writes', async (t) => {
  const { root, store } = await fixture(t);
  const first = await store.save({ path: 'settings/site.yml', version: null, data: Buffer.from('title: old') });
  const results = await store.saveBatch([
    { path: first.path, version: first.version, data: Buffer.from('title: new') },
    { path: 'content/projects/demo.yml', version: null, data: Buffer.from('name: Demo') },
  ]);
  assert.deepEqual(results.map(({ path: p }) => p), [first.path, 'content/projects/demo.yml']);
  assert.equal((await store.read(first.path)).data.toString(), 'title: new');
  const createdPath = 'content/blog/new.md';
  await assert.rejects(store.saveBatch([
    { path: first.path, version: first.version, data: Buffer.from('stale') },
    { path: createdPath, version: null, data: Buffer.from('must not appear') },
  ]), status(409));
  assert.equal((await store.read(first.path)).data.toString(), 'title: new');
  await assert.rejects(store.read(createdPath), status(404));
  await assert.rejects(store.saveBatch([
    { path: createdPath, version: null, data: Buffer.from('a') },
    { path: createdPath, version: null, data: Buffer.from('b') },
  ]), status(400));
  assert.deepEqual(await readFile(path.join(root, 'content/projects/demo.yml'), 'utf8'), 'name: Demo');
});

test('a late rename failure restores earlier files and removes only new batch files', async (t) => {
  const { root, store } = await fixture(t);
  const post = await store.save({ path: 'content/blog/post.md', version: null, data: Buffer.from('before') });
  const settings = await store.save({ path: 'settings/taxonomy.yml', version: null, data: Buffer.from('old') });
  const created = 'content/blog/another.md';
  const rename = fs.renameSync;
  const failLast = t.mock.method(fs, 'renameSync', (from, to) => {
    if (to === path.join(root, settings.path)) {
      assert.equal(fs.readFileSync(path.join(root, post.path), 'utf8'), 'after');
      assert.ok(fs.existsSync(path.join(root, created)));
      throw new Error('injected final rename failure');
    }
    return rename(from, to);
  });
  syncBuiltinESMExports();
  try {
    await assert.rejects(store.saveBatch([
      { ...post, data: Buffer.from('after') },
      { path: created, version: null, data: Buffer.from('new') },
      { ...settings, data: Buffer.from('changed') },
    ]), /injected final rename failure/);
  } finally {
    failLast.mock.restore();
    syncBuiltinESMExports();
  }
  assert.equal((await store.read(post.path)).version, post.version);
  assert.equal((await store.read(settings.path)).version, settings.version);
  await assert.rejects(store.read(created), status(404));
  assert.ok(!(await readdir(root, { recursive: true })).some(file => file.includes('.cms-')));
});

test('saveBatch locks protect overlapping writers across stores', async (t) => {
  const { root, store } = await fixture(t);
  const base = await store.save({ path: 'settings/site.yml', version: null, data: Buffer.from('old') });
  const other = createStore(root);
  const results = await Promise.allSettled([
    store.saveBatch([{ ...base, data: Buffer.from('first') }]),
    other.saveBatch([{ ...base, data: Buffer.from('second') }]),
  ]);
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(results.filter((result) => result.status === 'rejected' && result.reason.status === 409).length, 1);
  assert.ok(['first', 'second'].includes((await store.read(base.path)).data.toString()));
  assert.deepEqual((await store.list()).map(({ path: p }) => p), [base.path]);
});

test('external changes conflict and failed retries preserve existing bytes', async (t) => {
  const { root, store } = await fixture(t);
  const item = await store.save({ path: 'settings/taxonomy.yml', version: null, data: Buffer.from('original') });
  await writeFile(path.join(root, item.path), 'external');
  await assert.rejects(store.save({ path: item.path, version: item.version, data: Buffer.from('replacement') }), status(409));
  assert.equal(await readFile(path.join(root, item.path), 'utf8'), 'external');
});

test('approved missing parent directories are created and root raster reads are read-only', async (t) => {
  const { root, store } = await fixture(t);
  const made = await store.save({ path: 'settings/media/brand.yml', version: null, data: Buffer.from('x: y') });
  assert.equal((await store.read(made.path)).data.toString(), 'x: y');
  await mkdir(path.join(root, 'public'), { recursive: true });
  const png = Buffer.from([137,80,78,71,13,10,26,10]);
  await writeFile(path.join(root, 'public/legacy.png'), png);
  assert.deepEqual((await store.read('public/legacy.png')).data, png);
  await assert.rejects(store.save({ path: 'public/legacy.png', version: null, data: png }), status(400));
});
