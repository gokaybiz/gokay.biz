import { readField, reviewChanges } from './assistant-fields.mjs';
import { button, element } from './assistant-ui.mjs';
import { choiceEdits, hasPendingChoice } from './choices.mjs';

const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const display = value => value == null || value === '' ? '(empty)' : typeof value === 'string' ? value : JSON.stringify(value);

// Show complete values as text, marking the region between the common ends.
function comparison(before, after) {
  const a = display(before), b = display(after);
  let start = 0, end = 0;
  while (start < a.length && a[start] === b[start]) start++;
  while (end < Math.min(a.length, b.length) - start && a.at(-1 - end) === b.at(-1 - end)) end++;
  return [a, b].flatMap((value, i) => {
    const block = element('div', null, i ? 'value after' : 'value');
    const stop = value.length - end;
    block.append(value.slice(0, start), element(i ? 'ins' : 'del', value.slice(start, stop)), value.slice(stop));
    return [element('span', i ? 'After' : 'Before', 'note'), block];
  });
}

function emptyValue(field) {
  if (field.type === 'list' || field.multiple) return [];
  if (field.type === 'boolean') return false;
  return '';
}

// A review is bound to the exact open draft. History messages are plain text:
// they cannot replay a patch after a save, reload, or switch to another entry.
export function createReviewer({ editor, current, notify }) {
  const reviews = new Set();
  const approved = {};
  let saving = false;

  function review(parent, entry, snapshot, patches) {
    const { changes, rejected } = reviewChanges(entry, patches);
    if (rejected.length) {
      const message = rejected.slice(0, 5).map(r => `${r.path.slice(0, 80)}: ${r.reason}`).join('; ');
      parent.append(element('p', `Skipped ${rejected.length} invalid suggestion(s). ${message}`, 'warn'));
    }
    if (!changes.length) {
      if (!rejected.length) parent.append(element('p', 'No field changes needed.'));
      return;
    }
    const group = element('div', null, 'review');
    parent.append(group);
    const cards = changes.map(change => {
      const field = entry.fields.find(f => f.path === change.path);
      const node = element('section', null, 'card');
      node.setAttribute('aria-label', `Review ${field.label}`);
      const actions = element('div', null, 'row');
      const status = element('p');
      node.append(element('h3', field.label), ...comparison(change.before, change.value));
      const names = change.choices ? [change.value].flat().filter(name => !field.options.includes(name)) : [];
      if (names.length) node.append(element('p', `New in Categories & Tags on save: ${names.join(', ')}`));
      node.append(status, actions);
      // A reordered list may have the same leaf text in a different item.
      const root = /^(.+?)\.\d+\./.exec(change.path)?.[1];
      // Media descriptions are about a particular image, even when the
      // protected image field itself isn't sent to the model.
      const imageField = change.path === 'thumbnailAlt' ? 'thumbnail' : snapshot.collection === 'media' ? 'image' : null;
      return { ...change, field, node, actions, status, names, root, source: root && readField(snapshot, root),
        imageField, image: imageField && readField(snapshot, imageField), state: 'pending' };
    });
    const bulk = element('div', null, 'row');
    if (cards.length > 1) bulk.append(button('Apply all', () => apply(cards), 'primary'), button('Discard all', () => discard(cards)));
    group.append(bulk, ...cards.map(card => card.node));

    function conflict(card, draft) {
      if (card.imageField && readField(draft, card.imageField) !== card.image) return 'image';
      if (card.root && !equal(readField(draft, card.root), card.source)) return 'structure';
      return equal(readField(draft, card.path), card.state === 'applied' ? card.value : card.before) ? '' : 'edited';
    }

    function refresh(draft) {
      if (!draft) return;
      let available = 0, pending = 0;
      for (const card of cards) {
        if (card.state === 'discarded') continue;
        const applied = card.state === 'applied';
        const issue = conflict(card, draft);
        if (!applied) { pending++; if (!issue) available++; }
        const state = `${card.state}:${issue}:${saving}`;
        if (state === card.rendered) continue;
        card.rendered = state;
        card.status.className = issue ? 'warn' : 'note';
        card.status.textContent = issue === 'structure' ? 'List changed. Request a fresh suggestion.'
          : issue === 'image' ? 'Image changed. Request a fresh suggestion.'
          : issue ? 'You edited this field. Your changes are protected.' : applied ? 'Applied to draft · not saved' : '';
        const action = applied ? button('Undo', () => apply([card], true))
          : button(issue === 'edited' ? 'Apply anyway' : 'Apply', () => apply([card], false, true), 'primary');
        action.disabled = saving || (!!issue && (applied || issue !== 'edited'));
        card.actions.replaceChildren(action);
        if (!applied) card.actions.append(button('Discard', () => discard([card])));
      }
      bulk.hidden = cards.length < 2 || !pending;
      if (bulk.firstChild) bulk.firstChild.disabled = saving || !available;
    }

    function discard(items) {
      for (const card of items) if (card.state === 'pending') {
        card.state = 'discarded';
        card.node.remove();
      }
      refresh(current());
      if (cards.every(card => card.state === 'discarded')) {
        reviews.delete(record);
        group.remove();
      }
    }

    function apply(items, undo = false, individual = false) {
      const draft = current();
      if (saving || !draft || !reviews.has(record)) return;
      const selected = [];
      for (const card of items) {
        if (card.state !== (undo ? 'applied' : 'pending')) continue;
        const issue = conflict(card, draft);
        if (issue && (issue !== 'edited' || !individual)) continue;
        if (card.field.choices && hasPendingChoice(card.field.choices)) {
          return notify(`Add or clear the unfinished name in ${card.label} before changing it.`, true);
        }
        if (issue && !window.confirm(`Replace your newer edit to ${card.label}? Undo will restore that edit.`)) return;
        const before = readField(draft, card.path);
        if (!undo) card.restore = before ?? emptyValue(card.field);
        selected.push({ path: card.path, value: undo ? card.restore : card.value });
      }
      if (!selected.length) return refresh(draft);
      // Decap remounts patched widgets. Keep the author's own pending additions
      // as well as explicitly accepted new names across that remount.
      const manual = choiceEdits().additions;
      const result = editor.applyFieldPatch(selected);
      const next = current();
      if (!next) return;
      for (const card of items) {
        if (!result.applied.includes(card.path)) continue;
        card.state = undo ? 'discarded' : 'applied';
        if (undo) card.node.remove();
        if (card.field.choices) {
          const key = card.field.choices;
          const names = [...(approved[key] ?? []), ...(manual[key] ?? []), ...(undo ? [] : card.names)];
          approved[key] = [...new Set(names)];
        }
        if (card.root) for (const other of cards) {
          if (other.root === card.root) other.source = readField(next, card.root);
        }
      }
      if (result.rejected.length) notify(`Not applied: ${result.rejected.map(r => r.reason).join('; ')}`, true);
      else notify(undo ? 'Restored the previous draft value.' : `Applied ${result.applied.length} to the draft. Review before saving.`);
      refresh(next);
    }
    const record = { group, refresh };
    reviews.add(record);
    refresh(current());
    return changes.map(({ path, value }) => ({ path, value }));
  }
  return {
    review,
    refresh(draft) { for (const record of reviews) record.refresh(draft); },
    setSaving(value) { saving = value; this.refresh(current()); },
    additions() {
      const draft = current();
      const additions = {};
      for (const field of draft?.fields ?? []) {
        if (field.widget !== 'shared-choice' || !approved[field.choices]) continue;
        const selected = [readField(draft, field.name)].flat();
        additions[field.choices] = approved[field.choices].filter(name => selected.includes(name));
      }
      return additions;
    },
    forget(chat) {
      for (const record of reviews) if (chat.contains(record.group)) reviews.delete(record);
    },
    clear() {
      for (const { group } of reviews) group.remove();
      reviews.clear();
      for (const key of Object.keys(approved)) delete approved[key];
    },
  };
}
