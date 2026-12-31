import { createHash, randomUUID } from 'node:crypto';
import { constants as fsConstants, lstatSync, renameSync, unlinkSync } from 'node:fs';
import { lstat, mkdir, open, readdir, link, rmdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const MAX_TEXT_BYTES = 5 * 1024 * 1024;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const IMAGE_EXT = /\.(?:png|jpe?g|gif|webp|avif)$/i;
const TEXT_PATTERNS = [
  /^content\/blog\/[a-z0-9][a-z0-9_-]*\.md$/,
  /^content\/projects\/[a-z0-9][a-z0-9_-]*\.yml$/,
  /^content\/(?:index\.md|profile\.yml|pages\/(?:about|contact|cv)\.md)$/,
  /^settings\/(?:taxonomy|site)\.yml$/,
  /^settings\/media\/[a-z0-9][a-z0-9_-]*\.yml$/,
];

function err(status, message) {
  return Object.assign(new Error(message), { status });
}
function versionOf(data) { return createHash('sha256').update(data).digest('hex'); }
function isTextPath(value) { return TEXT_PATTERNS.some((pattern) => pattern.test(value)); }
const uploadFolder = /^public\/uploads(?:\/posts\/[a-z0-9][a-z0-9_-]*\/(?:body|gallery|thumbnail))?$/;
function isUploadPath(value) {
  return uploadFolder.test(path.posix.dirname(value)) && /^[a-z0-9][a-z0-9._-]*$/i.test(path.posix.basename(value)) && IMAGE_EXT.test(value);
}
function isPublicRasterPath(value) {
  return /^public\/[a-z0-9][a-z0-9._-]*$/i.test(value) && IMAGE_EXT.test(value);
}
function validatePath(value, mode) {
  if (typeof value !== 'string' || value.length === 0 || value.includes('\\') || value.includes('\0') || value.startsWith('/') || value.split('/').some((part) => !part || part === '.' || part === '..')) throw err(400, 'Unsafe path');
  const allowed = isTextPath(value) || isUploadPath(value) || (mode === 'read' && isPublicRasterPath(value));
  if (!allowed) throw err(400, 'Unsupported path');
  return value;
}

async function checkDirectory(root, relative, create = false) {
  let current = root;
  for (const part of relative.split('/').filter(Boolean)) {
    current = path.join(current, part);
    try {
      const st = await lstat(current);
      if (!st.isDirectory() || st.isSymbolicLink()) throw err(400, 'Unsafe directory');
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
      if (!create) throw err(404, 'Not found');
      try { await mkdir(current); } catch (makeError) { if (makeError.code !== 'EEXIST') throw makeError; }
      const st = await lstat(current);
      if (!st.isDirectory() || st.isSymbolicLink()) throw err(400, 'Unsafe directory');
    }
  }
  return current;
}
async function readFileChecked(root, relative) {
  const parent = path.posix.dirname(relative);
  await checkDirectory(root, parent === '.' ? '' : parent);
  const full = path.join(root, ...relative.split('/'));
  let before;
  try { before = await lstat(full); } catch (e) { if (e.code === 'ENOENT') throw err(404, 'Not found'); throw e; }
  if (!before.isFile() || before.isSymbolicLink() || before.nlink !== 1) throw err(400, 'Unsafe file');
  const flags = fsConstants.O_RDONLY | (fsConstants.O_NOFOLLOW ?? 0);
  let handle;
  try {
    handle = await open(full, flags);
    const opened = await handle.stat();
    const after = await lstat(full);
    if (!opened.isFile() || opened.nlink !== 1 || opened.dev !== before.dev || opened.ino !== before.ino || after.dev !== opened.dev || after.ino !== opened.ino || after.nlink !== 1) throw err(400, 'Unsafe file');
    const max = relative.startsWith('public/') ? MAX_IMAGE_BYTES : MAX_TEXT_BYTES;
    if (opened.size > max) throw err(400, 'File too large');
    const data = await handle.readFile();
    if (data.length > max) throw err(400, 'File too large');
    return { data, stat: opened };
  } finally { await handle?.close(); }
}
function signatureOkay(file, data) {
  const ext = path.posix.extname(file).toLowerCase();
  if (ext === '.png') return data.length >= 8 && data.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  if (ext === '.jpg' || ext === '.jpeg') return data.length >= 4 && data[0] === 0xff && data[1] === 0xd8 && data[data.length - 2] === 0xff && data[data.length - 1] === 0xd9;
  if (ext === '.gif') return data.length >= 6 && (data.subarray(0, 6).toString() === 'GIF87a' || data.subarray(0, 6).toString() === 'GIF89a');
  if (ext === '.webp') return data.length >= 12 && data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP';
  if (ext === '.avif') return data.length >= 12 && data.toString('ascii', 4, 8) === 'ftyp' && /^(?:avif|avis)$/.test(data.toString('ascii', 8, 12));
  return false;
}

export function createStore(root) {
  if (typeof root !== 'string' || !root) throw new TypeError('root must be a non-empty path');
  const absoluteRoot = path.resolve(root);
  let tail = Promise.resolve();
  const serialized = (operation) => {
    const result = tail.then(operation);
    tail = result.catch(() => {});
    return result;
  };

  async function list() {
    const found = [];
    const walk = async (relative) => {
      let names;
      try { names = await readdir(path.join(absoluteRoot, ...relative.split('/').filter(Boolean)), { withFileTypes: true }); }
      catch (e) { if (e.code === 'ENOENT') return; throw e; }
      for (const entry of names) {
        const child = relative ? `${relative}/${entry.name}` : entry.name;
        if (entry.isSymbolicLink()) {
          if (isTextPath(child) || ['content', 'content/blog', 'content/projects', 'content/pages', 'settings', 'settings/media'].includes(child)) {
            throw err(400, 'Unsafe file');
          }
          continue;
        }
        const candidate = isTextPath(child) || isUploadPath(child) || isPublicRasterPath(child);
        if (entry.isDirectory()) {
          if (['content', 'content/blog', 'content/projects', 'content/pages', 'settings', 'settings/media', 'public', 'public/uploads/posts'].includes(child)
            || uploadFolder.test(child) || /^public\/uploads\/posts\/[a-z0-9][a-z0-9_-]*$/.test(child)) await walk(child);
        } else if (candidate) {
          try {
            const { data } = await readFileChecked(absoluteRoot, child);
            if (isUploadPath(child) && !signatureOkay(child, data)) continue;
            found.push({ path: child, version: versionOf(data) });
          } catch (e) {
            // Text records participate in taxonomy and repository-wide scans. An
            // unreadable eligible record makes those scans incomplete, so fail closed.
            if (isTextPath(child)) throw e;
          }
        }
      }
    };
    await walk('');
    return found.sort((a, b) => a.path.localeCompare(b.path));
  }

  async function read(value) {
    const relative = validatePath(value, 'read');
    return serialized(async () => {
      const { data } = await readFileChecked(absoluteRoot, relative);
      return { path: relative, version: versionOf(data), data };
    });
  }

  function saveBatch(entries, assets = []) {
    return serialized(async () => {
      if (!Array.isArray(entries) || !Array.isArray(assets)) throw err(400, 'Invalid batch');
      const writes = [];
      const seen = new Set();
      for (const entry of entries) {
        if (!entry || typeof entry !== 'object') throw err(400, 'Invalid batch entry');
        const relative = validatePath(entry.path, 'save');
        if (!isTextPath(relative)) throw err(400, 'Batch entries must be text files');
        if (seen.has(relative)) throw err(400, 'Duplicate path');
        seen.add(relative);
        if (!Buffer.isBuffer(entry.data)) throw err(400, 'data must be a Buffer');
        if (entry.data.length > MAX_TEXT_BYTES) throw err(400, 'File too large');
        if (entry.version !== null && (typeof entry.version !== 'string' || !/^[a-f0-9]{64}$/.test(entry.version))) throw err(400, 'Invalid version');
        writes.push({ relative, version: entry.version, data: entry.data });
      }
      for (const asset of assets) {
        if (!asset || typeof asset !== 'object') throw err(400, 'Invalid attachment');
        const relative = validatePath(asset.path, 'save');
        if (!isUploadPath(relative)) throw err(400, 'Unsupported attachment');
        if (seen.has(relative)) throw err(409, 'Duplicate attachment');
        seen.add(relative);
        if (!Buffer.isBuffer(asset.data)) throw err(400, 'data must be a Buffer');
        if (asset.data.length > MAX_IMAGE_BYTES) throw err(400, 'File too large');
        if (!signatureOkay(relative, asset.data)) throw err(400, 'Invalid image signature');
        try { await sharp(asset.data, { limitInputPixels: 40_000_000, failOn: 'warning' }).resize(1, 1).toBuffer(); }
        catch { throw err(400, 'Corrupt or oversized image'); }
        writes.push({ relative, version: null, data: asset.data });
      }
      const locks = [];
      const staged = [];
      const temporary = new Set();
      const committed = [];
      try {
        const ordered = [...writes].sort((a, b) => a.relative.localeCompare(b.relative));
        for (const item of ordered) {
          const parentRel = path.posix.dirname(item.relative);
          const parent = await checkDirectory(absoluteRoot, parentRel === '.' ? '' : parentRel, true);
          const full = path.join(parent, path.posix.basename(item.relative));
          const lock = path.join(parent, `.cms-${path.basename(full)}.lock`);
          try { await mkdir(lock); } catch (e) {
            if (e.code === 'EEXIST') throw err(409, 'Another write is in progress. Check the editor lock before retrying.');
            throw e;
          }
          locks.push(lock);
        }
        for (const item of ordered) {
          let existing;
          try { existing = await readFileChecked(absoluteRoot, item.relative); }
          catch (e) { if (e.status !== 404) throw e; }
          if (item.version === null ? existing !== undefined : existing === undefined || versionOf(existing.data) !== item.version) throw err(409, 'Version conflict');
          const parentRel = path.posix.dirname(item.relative);
          const parent = await checkDirectory(absoluteRoot, parentRel === '.' ? '' : parentRel);
          const full = path.join(parent, path.posix.basename(item.relative));
          const temp = path.join(parent, `.cms-${randomUUID()}.tmp`);
          const backup = existing && ordered.length > 1 ? path.join(parent, `.cms-${randomUUID()}.bak`) : null;
          const handle = await open(temp, fsConstants.O_WRONLY | fsConstants.O_CREAT | fsConstants.O_EXCL | (fsConstants.O_NOFOLLOW ?? 0), 0o600);
          temporary.add(temp);
          try {
            await handle.writeFile(item.data);
            if (existing) await handle.chmod(existing.stat.mode & 0o777);
            await handle.sync();
          } finally { await handle.close(); }
          const record = { ...item, full, temp, backup, existing };
          staged.push(record);
          if (backup) {
            const backupHandle = await open(backup, fsConstants.O_WRONLY | fsConstants.O_CREAT | fsConstants.O_EXCL | (fsConstants.O_NOFOLLOW ?? 0), existing.stat.mode & 0o777);
            temporary.add(backup);
            try { await backupHandle.writeFile(existing.data); await backupHandle.sync(); }
            finally { await backupHandle.close(); }
          }
        }
        for (const item of staged) {
          let current;
          try { current = await readFileChecked(absoluteRoot, item.relative); }
          catch (e) { if (e.status !== 404) throw e; }
          if (item.existing) {
            if (!current || versionOf(current.data) !== item.version || current.stat.dev !== item.existing.stat.dev || current.stat.ino !== item.existing.stat.ino || current.stat.ctimeMs !== item.existing.stat.ctimeMs) throw err(409, 'Version conflict');
          } else if (current) throw err(409, 'Version conflict');
          if (current) {
            const stat = lstatSync(item.full);
            if (stat.ino !== current.stat.ino || stat.dev !== current.stat.dev || stat.ctimeMs !== current.stat.ctimeMs) throw err(409, 'Version conflict');
          }
          if (item.version === null) {
            try { await link(item.temp, item.full); } catch (e) { if (e.code === 'EEXIST') throw err(409, 'Version conflict'); throw e; }
          } else {
            renameSync(item.temp, item.full);
            temporary.delete(item.temp);
          }
          const own = lstatSync(item.full);
          committed.push({ ...item, own });
        }
        return writes.map(item => ({ path: item.relative, version: versionOf(item.data) }));
      } catch (error) {
        for (const item of committed.reverse()) {
          if (item.backup) temporary.delete(item.backup);
          await checkDirectory(absoluteRoot, path.posix.dirname(item.relative));
          const current = lstatSync(item.full, { throwIfNoEntry: false });
          if (current?.dev !== item.own.dev || current?.ino !== item.own.ino || current.ctimeMs !== item.own.ctimeMs) continue;
          if (item.backup) renameSync(item.backup, item.full);
          else if (!item.existing) unlinkSync(item.full);
        }
        throw error;
      } finally {
        for (const file of temporary) await unlink(file).catch(() => {});
        for (const lock of locks.reverse()) await rmdir(lock).catch(() => {});
      }
    });
  }

  async function save(entry, assets = []) {
    const relative = validatePath(entry?.path, 'save');
    if (isUploadPath(relative)) {
      if (entry.version !== null || assets.length) throw err(400, 'Uploads are create-only');
      return (await saveBatch([], [entry]))[0];
    }
    return (await saveBatch([entry], assets))[0];
  }
  return { list: () => serialized(list), read, save, saveBatch };
}
