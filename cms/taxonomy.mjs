import { createHash } from 'node:crypto';
import { encodeEntry, parseEntry, prepareChange, validateRepository } from './entries.mjs';

export const settingsPath = 'settings/taxonomy.yml';
const groups = [
  { key: 'tags', folder: 'content/blog/', field: 'tags' },
  { key: 'postCategories', folder: 'content/blog/', field: 'category' },
  { key: 'projectCategories', folder: 'content/projects/', field: 'category' },
];
const reject = (message, status = 422) => { throw Object.assign(new Error(message), { status }); };
const values = (fields, field) => [fields?.[field] ?? []].flat();

async function readRecord(store, path) {
  const { data, version } = await store.read(path);
  return { path, version, ...parseEntry(path, data.toString()) };
}

export async function choices(store) {
  const { fields } = await readRecord(store, settingsPath);
  return Object.fromEntries(groups.map(({ key }) => [key, fields[key] ?? []]));
}

function update(record, field, value, changes) {
  if (value === undefined) record.doc.delete(field);
  else record.doc.set(field, value);
  record.fields = record.doc.toJS();
  changes.set(record.path, record);
}

// Only prune names that this save actually unassigned. Unused names created
// deliberately in Settings must survive until an author gets to use them.
async function syncEntry(store, entry, changes, additions) {
  const settings = await readRecord(store, settingsPath);
  const removed = [];
  for (const { key, folder, field } of groups) {
    if (!entry.path.startsWith(folder)) continue;
    const list = settings.fields[key] ?? [];
    const selected = values(entry.fields, field);
    const added = selected.filter(name => !list.includes(name));
    if (added.some(name => !Array.isArray(additions?.[key]) || !additions[key].includes(name))) {
      reject('A category or tag changed. Reload the editor and select it again.', 409);
    }
    if (added.length) update(settings, key, [...list, ...added], changes);
    for (const name of values(entry.previous, field)) {
      if (!selected.includes(name)) removed.push({ key, folder, field, name });
    }
  }
  if (!removed.length) return;
  const used = new Set();
  for (const { path } of await store.list()) {
    if (path === entry.path || !path.startsWith(removed[0].folder)) continue;
    const { fields } = await readRecord(store, path);
    for (const choice of removed) if (values(fields, choice.field).includes(choice.name)) used.add(choice);
  }
  for (const choice of removed) {
    if (used.has(choice)) continue;
    const { key, name } = choice;
    update(settings, key, settings.fields[key].filter(value => value !== name), changes);
  }
}

// The Settings controls retain each row's original name. Never infer a rename
// from two lists' positions: an insertion, reorder or deletion can shift rows.
async function syncSettings(store, settings, changes, { renames = {}, removals: explicitRemovals = {}, confirmation }) {
  const records = [];
  for (const { path } of await store.list()) {
    if (groups.some(group => path.startsWith(group.folder))) records.push(await readRecord(store, path));
  }
  const removals = [];
  const plans = [];
  for (const { key, folder, field } of groups) {
    const previous = settings.previous?.[key] ?? [];
    const next = settings.fields[key] ?? [];
    if (!Array.isArray(next) || next.some(v => typeof v !== 'string' || !v.trim())) reject('Enter a name for every category and tag.');
    const map = new Map();
    const removedNames = explicitRemovals?.[key] ?? [];
    if (!Array.isArray(removedNames) || new Set(removedNames).size !== removedNames.length || removedNames.some(name => !previous.includes(name))) reject('Invalid removal');
    const pairs = renames?.[key] ?? [];
    const destinations = new Set();
    if (!Array.isArray(pairs)) reject('Invalid rename');
    for (const pair of pairs) {
      if (!Array.isArray(pair) || pair.length !== 2 || !previous.includes(pair[0]) || !next.includes(pair[1])
          || map.has(pair[0]) || removedNames.includes(pair[0]) || destinations.has(pair[1])) reject('Invalid rename');
      map.set(pair[0], pair[1]);
      destinations.add(pair[1]);
    }
    const entries = records.filter(record => record.path.startsWith(folder));
    for (const old of previous) {
      // A surviving spelling may belong to another row after a rename.
      if (map.has(old) || (next.includes(old) && !destinations.has(old) && !removedNames.includes(old))) continue;
      const count = entries.filter(record => values(record.fields, field).includes(old)).length;
      if (count) {
        if (key === 'projectCategories' && !next.length) reject('Add a replacement category before removing the last project category.');
        removals.push({ key, name: old, count, replacements: key === 'projectCategories' ? next : [] });
      }
      map.set(old, null);
    }
    plans.push({ key, field, map, entries });
  }
  if (removals.length) {
    // Bind approval to the actual choices, affected content and rename intent.
    const id = createHash('sha256').update(JSON.stringify([settings.version, settings.fields, renames, explicitRemovals,
      records.map(({ path, version }) => [path, version])])).digest('hex');
    if (!confirmation) return { id, removals };
    if (confirmation.id !== id) reject('Content changed. Review the removal again.', 409);
    for (const [i, removal] of removals.entries()) {
      if (!removal.replacements.length) continue;
      const replacement = confirmation.replacements?.[i];
      if (!removal.replacements.includes(replacement)) reject('Select a replacement project category.');
      plans.find(plan => plan.key === removal.key).map.set(removal.name, replacement);
    }
  } else if (confirmation) reject('Content changed. Review your edits again.', 409);
  for (const { entries, field, map } of plans) {
    for (const record of entries) {
      const current = values(record.fields, field);
      if (!current.some(name => map.has(name))) continue;
      const updated = current.map(name => map.has(name) ? map.get(name) : name).filter(Boolean);
      update(record, field, field === 'tags' ? [...new Set(updated)] : updated[0], changes);
    }
  }
}

export async function saveContent(store, input, assets) {
  const { path, version, data } = input;
  const entry = await prepareChange(store, path, version, data);
  const changes = new Map([[path, entry]]);
  if (path === settingsPath) {
    const review = await syncSettings(store, entry, changes, input);
    if (review) return { review };
  } else if (groups.some(group => path.startsWith(group.folder))) {
    await syncEntry(store, entry, changes, input.additions);
  }
  await validateRepository(store, changes, assets);
  const writes = [...changes.values()].map(record => ({ path: record.path, version: record.version, data: encodeEntry(record) }));
  const results = writes.length === 1 ? [await store.save(writes[0], assets)] : await store.saveBatch(writes, assets);
  return { ...results.find(file => file.path === path), changed: [...changes.keys()] };
}
