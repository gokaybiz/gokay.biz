import { safeMarkdown } from './markdown.mjs';

// Only expose declared, editable values, not the entry's raw frontmatter.
const MAX_FIELDS = 160;
const MAX_TEXT = 20_000;
const MAX_LIST_ITEMS = 100;
const SHARED = new Set(['tags', 'postCategories', 'projectCategories']);
const ALLOWED = new Set(['string', 'text', 'markdown', 'datetime', 'boolean', 'number', 'select', 'list', 'shared-choice']);
const BLOCKED_NAMES = /^(?:publication|image|file|relation|url|website|github|linkedin|email|contact|sourceurl|thumbnail|slug|path|password|token|secret|api[_-]?key|credentials?)$/i;
const BAD_SEGMENT = /^(?:__proto__|prototype|constructor)$/;

const safePath = path => typeof path === 'string' && path.length <= 512 && path.split('.').every(s => s && !BAD_SEGMENT.test(s) && /^[A-Za-z0-9_-]+$/.test(s));
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const own = (value, key) => isObject(value) && Object.hasOwn(value, key);
function readPath(root, path) {
  if (!safePath(path)) return null;
  let value = root;
  for (const segment of path.split('.')) {
    if (Array.isArray(value)) {
      if (!/^(?:0|[1-9]\d*)$/.test(segment) || Number(segment) >= value.length) return null;
      value = value[Number(segment)];
    } else if (own(value, segment)) value = value[segment];
    else return null;
  }
  return value === undefined ? null : value;
}
export function readField(snapshot, path) {
  return snapshot && isObject(snapshot.data) ? readPath(snapshot.data, path) : null;
}
const labelOf = field => typeof field.label === 'string' && field.label.trim() ? field.label : field.name;
const skipped = field => field.hidden || field.disabled || field.read_only || field.readonly || field.widget === 'hidden' || field.widget === 'relation' || field.widget === 'image' || field.widget === 'file' || field.widget === 'choice-list' || field.meta === true || BLOCKED_NAMES.test(String(field.name || ''));
const scalar = v => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean';

export function describeEntry(snapshot, choices = {}) {
  if (!snapshot || !isObject(snapshot.data) || !Array.isArray(snapshot.fields)) return { collection: snapshot?.collection ?? '', fields: [], omitted: 0 };
  const fields = [];
  // Leave room for collection data and JSON delimiters within the provider's
  // 64k context limit. Never offer to replace a partially shared field.
  let remaining = 63_000;
  let omitted = 0;
  const add = (field, path, value) => {
    if (fields.length >= MAX_FIELDS) { omitted++; return; }
    if ((typeof value === 'string' && value.length > MAX_TEXT) ||
      (Array.isArray(value) && (value.length > MAX_LIST_ITEMS || value.some(v => typeof v !== 'string') || JSON.stringify(value).length > MAX_TEXT))) {
      omitted++;
      return;
    }
    const item = { path, label: field.labelPath || labelOf(field), type: field.widget, value: value === undefined ? null : value };
    if (field.required !== false) item.required = true;
    if (field.widget === 'datetime' && field.time_format === false) item.dateOnly = true;
    if (field.multiple === true) item.multiple = true;
    for (const key of ['min', 'max', 'hint']) if (field[key] !== undefined) item[key] = field[key];
    if (field.widget === 'select') item.options = Array.isArray(field.options) ? field.options.map(o => isObject(o) ? o.value : o).filter(scalar) : [];
    if (field.widget === 'shared-choice') {
      item.options = Array.isArray(choices[field.choices]) ? choices[field.choices].filter(v => typeof v === 'string') : [];
      item.choices = field.choices;
    }
    const length = JSON.stringify(item).length + 1;
    if (length > remaining) { omitted++; return; }
    remaining -= length;
    fields.push(item);
  };
  const walk = (spec, data, prefix = '') => {
    if (!Array.isArray(spec)) return;
    for (const field of spec) {
      if (!isObject(field) || typeof field.name !== 'string' || !safePath(field.name) || skipped(field)) continue;
      const path = prefix ? `${prefix}.${field.name}` : field.name;
      if (snapshot.collection === 'settings' && /taxonomy/i.test(String(snapshot.path || ''))) continue;
      const value = own(data, field.name) ? data[field.name] : undefined;
      const widget = field.widget;
      if (widget === 'object') {
        if (isObject(value) && Array.isArray(field.fields)) walk(field.fields, value, path);
        continue;
      }
      if (widget === 'list' && Array.isArray(field.fields)) {
        if (!Array.isArray(value)) continue;
        for (let i = 0; i < Math.min(value.length, MAX_LIST_ITEMS); i++) if (isObject(value[i])) walk(field.fields, value[i], `${path}.${i}`);
        omitted += Math.max(0, value.length - MAX_LIST_ITEMS);
        continue;
      }
      if (!ALLOWED.has(widget)) continue;
      if (widget === 'list') {
        if (field.field && (skipped(field.field) || !['string', 'text'].includes(field.field.widget))) continue;
        if (value != null && !Array.isArray(value)) continue;
      } else if (widget === 'shared-choice' && field.multiple) {
        if (value != null && !Array.isArray(value)) continue;
      } else if (value != null && !scalar(value)) continue;
      if (widget === 'shared-choice' && !SHARED.has(field.choices)) continue;
      if (field.multiple && widget !== 'list' && widget !== 'shared-choice') continue;
      add({ ...field, labelPath: prefix ? `${field.label || field.name} (${prefix})` : undefined }, path, value);
    }
  };
  walk(snapshot.fields, snapshot.data);
  return { collection: snapshot.collection ?? '', fields, ...(omitted ? { omitted } : {}) };
}

function unsafeText(value) {
  return typeof value === 'string' && (/(?:javascript|vbscript|data)\s*:/i.test(value) || /<\/?(?:script|iframe|object|embed|style|svg|math)(?:\s|\/?>)/i.test(value) || /\{\{|\bv-on\b|\bv-bind\b|\bon[a-z]+\s*=/i.test(value));
}
function validValue(field, value) {
  if (value == null) return 'provide a complete replacement value';
  switch (field.type) {
    case 'string': case 'text': case 'markdown': case 'datetime':
      if (typeof value !== 'string') return 'expected text';
      if (field.required && !value.trim()) return 'required field cannot be empty';
      if (value.length > MAX_TEXT) return 'text is too long';
      if (field.type === 'markdown' ? !safeMarkdown(value) : unsafeText(value)) return 'unsafe HTML, script, or URL content';
      if (field.type === 'datetime' && value) {
        const date = value.slice(0, 10);
        if (!/^\d{4}-\d\d-\d\d$/.test(date) || !Number.isFinite(Date.parse(date)) ||
          new Date(date).toISOString().slice(0, 10) !== date) return 'invalid calendar date';
        if (value === date && field.dateOnly) return null;
        if (!/^T\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(value.slice(10)) ||
          !Number.isFinite(Date.parse(value))) return 'include a time and timezone';
      }
      return null;
    case 'boolean': return typeof value === 'boolean' ? null : 'expected true or false';
    case 'number':
      if (!Number.isSafeInteger(value)) return 'expected an integer';
      if (field.min != null && value < field.min) return `below minimum ${field.min}`;
      if (field.max != null && value > field.max) return `above maximum ${field.max}`;
      return null;
    case 'select': return typeof value === 'string' && field.options?.includes(value) ? null : 'not an available option';
    case 'shared-choice': {
      const validName = item => typeof item === 'string' && item.trim() && !/[\r\n]/.test(item) && item.length <= 160 && !unsafeText(item);
      if (field.multiple) {
        if (!Array.isArray(value) || value.length > MAX_LIST_ITEMS || !value.every(validName)) return 'expected a list of choice names';
        if (new Set(value.map(v => v.trim().toLowerCase())).size !== value.length) return 'duplicate choices';
        return null;
      }
      return validName(value) ? null : 'invalid choice name';
    }
    case 'list':
      if (!Array.isArray(value) || (field.required && !value.length) || value.length > MAX_LIST_ITEMS || value.some(v => typeof v !== 'string' || !v.trim() || v.length > 500 || unsafeText(v))) return 'expected a short list of non-empty strings';
      return null;
    default: return 'unsupported field type';
  }
}
export function reviewChanges(entry, patches) {
  const changes = [], rejected = [];
  if (!entry || !Array.isArray(entry.fields)) return { changes, rejected: [{ path: '', reason: 'invalid entry description' }] };
  const byPath = new Map(entry.fields.map(f => [f.path, f]));
  const seen = new Set();
  if (!Array.isArray(patches) || patches.length > MAX_FIELDS) return { changes, rejected: [{ path: '', reason: 'patches must be an array' }] };
  for (const patch of patches) {
    const path = patch && typeof patch.path === 'string' ? patch.path : '';
    const reject = reason => rejected.push({ path, reason });
    if (!patch || !safePath(path)) { reject('invalid or unsafe path'); continue; }
    if (seen.has(path)) { reject('duplicate path'); continue; }
    seen.add(path);
    const field = byPath.get(path);
    if (!field) { reject('field is not eligible'); continue; }
    const issue = validValue(field, patch.value);
    if (issue) { reject(issue); continue; }
    const before = field.value === undefined ? null : field.value;
    const canonicalName = item => field.options.find(name => name.toLowerCase() === item.trim().toLowerCase()) ?? item.trim();
    const value = field.type === 'shared-choice'
      ? (field.multiple ? patch.value.map(canonicalName) : canonicalName(patch.value))
      : patch.value;
    if (Object.is(before, value) || (Array.isArray(before) && Array.isArray(value) && JSON.stringify(before) === JSON.stringify(value))) continue;
    const change = { path, label: field.label, before, value };
    if (field.type === 'shared-choice' && (Array.isArray(value) ? value.some(item => !field.options.includes(item)) : !field.options.includes(value))) change.choices = field.choices;
    changes.push(change);
  }
  return { changes, rejected };
}
