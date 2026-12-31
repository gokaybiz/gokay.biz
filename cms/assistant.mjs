import { describeEntry } from './assistant-fields.mjs';
import { writingGuidance } from './config.mjs';
import { createReviewer } from './assistant-review.mjs';
import { attachment, buildPanel, button, element, renderSources } from './assistant-ui.mjs';

const contextKey = entry => entry && JSON.stringify([entry.collection, entry.path, entry.slug, entry.newRecord]);
const chatMarker = /^```changes[ \t]*\r?$/m;
const localProviders = new Set(['ollama', 'local']);
// First four messages from Sveltia CMS (see SVELTIA-LICENSE.txt).
// Optional trailing paths limit an entry prompt to fields the assistant can edit.
const entryPrompts = [
  ['Summarize', 'Summarize this entry.'],
  ['Proofread', 'Proofread this entry.'],
  ['Improve title', 'Suggest a better title for this entry.', 'title'],
  ['SEO description', 'Write a short description of this entry for search engines.', 'description'],
  ['SEO title & description', 'Propose a concise, accurate title and search description for this entry.', 'title', 'description'],
  ['Suggest tags', 'Suggest relevant tags and a category. Prefer the existing choices and keep useful tags.', 'tags'],
];
const generalPrompts = [
  ['Improve writing', 'Tighten the writing and fix grammar while preserving my voice, facts, links and code.'],
  ['Translate…', 'Translate the prose, preserving Markdown, links, code and names, into '],
  ['Describe image', 'Using the attached image, suggest concise alt text and a caption. Do not invent details.'],
];

// A successful HTTP status alone doesn't mean the model finished. Only a
// terminal done record allows the caller to turn output into editable cards.
async function readStream(response, receive) {
  if (!response.ok) throw new Error((await response.json()).error || 'Assistant unavailable.');
  let pending = '';
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    pending += chunk;
    const lines = pending.split('\n');
    pending = lines.pop();
    for (const line of lines) {
      const event = JSON.parse(line);
      if (event.error) throw new Error(event.error);
      if (event.done) return;
      receive(event);
    }
  }
  throw new Error('The reply was interrupted. No changes proposed.');
}

function parseReply(raw) {
  const marker = chatMarker.exec(raw);
  if (!marker) return { text: raw.trim() };
  const text = raw.slice(0, marker.index).trim();
  const block = raw.slice(marker.index + marker[0].length).trim();
  if (!block.endsWith('```')) throw new Error('Incomplete edit suggestions. Ask for a new proposal.');
  try {
    const patches = JSON.parse(block.slice(0, -3));
    if (Array.isArray(patches)) return { text: text || 'Here are my suggested changes.', patches };
  } catch { /* Do not interpret invalid JSON, HTML or instructions as edits. */ }
  throw new Error('Could not read the proposed edits. Ask for a smaller set of changes.');
}

function recent(messages) {
  let size = 0;
  const result = [];
  for (const item of messages.slice(-30).reverse()) {
    if ((size += item.content.length) > 64000) break;
    result.unshift(item);
  }
  return result;
}

export function registerAssistant(CMS, { scope, localPort, request, send }) {
  const ui = buildPanel();
  const { editor } = CMS;
  const prefix = `decap-assistant:${scope}:`;
  const chats = new Map();
  let identity, thread, running, savingEntry, preparing = false, saving = false;
  let files = [];
  const notify = (text = '', error = false) => {
    if (ui.status.textContent !== text) ui.status.textContent = text;
    ui.status.toggleAttribute('data-error', error);
  };
  const current = () => {
    const draft = editor.getCurrentEntry();
    return draft && contextKey(draft) === identity ? draft : null;
  };
  const reviewer = createReviewer({ editor, current, notify });

  function load(name, fallback) {
    try { return JSON.parse(localStorage.getItem(prefix + name)) ?? fallback; }
    catch { return fallback; }
  }
  // All tabs share one checkout lock. A retention check, read/append and
  // write must be indivisible with respect to opt-out and erasure.
  async function updateStorage(change, failure = 'Browser storage is unavailable or full. Changes were not saved.') {
    try {
      await navigator.locks.request(prefix + 'storage', change);
      return true;
    } catch {
      notify(failure, true);
      return false;
    }
  }
  function store(name, value) {
    localStorage.setItem(prefix + name, JSON.stringify(value));
  }
  const prefs = load('preferences', {});
  ui.provider.value = prefs.provider ?? 'ollama';
  if (!ui.provider.value) ui.provider.value = 'ollama';
  ui.instructions.value = prefs.instructions ?? '';
  ui.remember.checked = prefs.remember === true;
  ui.share.checked = prefs.share !== false;
  const models = new Map(Object.entries(prefs.models ?? {}));
  const providerName = () => ui.provider.selectedOptions[0].textContent;
  // A new opt-in starts a new period. A late reply from before an erasure
  // must not be stored even if another tab already switched retention back on.
  function retentionId() {
    const saved = load('preferences', {});
    return saved.remember === true ? saved.retentionId || 'legacy' : null;
  }
  function preferences() {
    models.set(ui.provider.value, ui.model.value.trim());
    const settings = { provider: ui.provider.value, models: Object.fromEntries(models),
      instructions: ui.instructions.value, share: ui.share.checked };
    void updateStorage(() => store('preferences', { ...load('preferences', {}), ...settings }));
    describeDestination();
  }
  function describeDestination() {
    const provider = ui.provider.value;
    const local = localProviders.has(provider);
    ui.keyGroup.hidden = provider === 'ollama';
    ui.key.placeholder = local ? 'Optional' : 'Required to send';
    ui.model.placeholder = provider === 'ollama' ? 'Name from ollama ls' : 'Enter an exact model ID';
    ui.endpoint.textContent = local
      ? `Connects to 127.0.0.1:${provider === 'ollama' ? 11434 : localPort}. Start your model server first. Use a locally installed model to stay offline.`
      : `Sending shares the selected context with ${providerName()}. Use an API key from this provider.`;
    ui.modelName.textContent = `${providerName()} · ${ui.model.value.trim() || 'Choose a model'}`;
    const shared = ui.share.checked ? 'Includes editable fields, unsaved changes and applicable repository instructions.'
      : 'No entry fields shared. Only site and personal instructions apply.';
    ui.privacy.textContent = `${providerName()} receives messages, instructions and attachments. ${shared}`;
  }
  let discovery;
  ui.find.onclick = async () => {
    const controller = new AbortController();
    discovery = controller;
    ui.find.disabled = true;
    ui.found.hidden = true;
    notify('Looking for local models…');
    try {
      const response = await send({ operation: 'models', provider: ui.provider.value, key: ui.key.value.trim() }, controller.signal);
      await readStream(response, ({ models }) => {
        if (controller.signal.aborted) return;
        ui.found.replaceChildren(new Option('Choose a model…', ''), ...models.map(name => new Option(name, name)));
        ui.found.hidden = !models.length;
        notify(models.length ? '' : 'No models found. Install or load a model first.');
      });
    } catch (error) {
      if (!controller.signal.aborted) notify(error.message, true);
    } finally { ui.find.disabled = false; }
  };
  ui.found.onchange = () => {
    if (!ui.found.value) return;
    ui.model.value = ui.found.value;
    preferences();
  };
  function selectProvider() {
    // Never carry a credential over to a different destination.
    discovery?.abort();
    ui.discovery.hidden = !localProviders.has(ui.provider.value);
    ui.found.hidden = true;
    ui.key.value = '';
    ui.model.value = models.get(ui.provider.value) ?? '';
    describeDestination();
  }
  selectProvider();
  ui.provider.onchange = () => {
    selectProvider();
    clearExtras();
    preferences();
    switchChat();
  };
  ui.model.onchange = ui.instructions.onchange = preferences;
  ui.share.onchange = () => { preferences(); switchChat(); };
  ui.web.onchange = () => { ui.research.hidden = !ui.web.checked; };
  async function setRetention(enabled, erase = false) {
    ui.remember.checked = enabled;
    ui.remember.disabled = ui.erase.disabled = true;
    const updated = await updateStorage(() => {
      // Only change the saved retention fields. Opt-out shrinks the record
      // even when a longer, unsaved writing preference would exceed quota.
      const saved = load('preferences', {});
      if (enabled) {
        saved.remember = true;
        saved.retentionId = crypto.randomUUID();
      } else {
        delete saved.remember;
        delete saved.retentionId;
      }
      store('preferences', saved);
      if (erase) {
        for (const key of Object.keys(localStorage)) if (key.startsWith(prefix + 'chat:')) localStorage.removeItem(key);
      }
    }, erase ? 'Could not confirm erasure and opt-out. Check browser storage and try again.'
      : 'Could not save your history preference. Check browser storage and try again.');
    ui.remember.disabled = ui.erase.disabled = false;
    if (!updated) { ui.remember.checked = false; return; }
    ui.remember.checked = !!retentionId();
    if (ui.remember.checked) switchChat();
    else notify(erase ? 'Deleted saved conversations. Open chats remain in this tab until you leave the entry.'
      : 'New messages will not be stored. Use Erase saved chats to delete existing history.');
  }
  ui.remember.onchange = () => setRetention(ui.remember.checked);
  window.addEventListener('storage', event => {
    if (event.key !== null && event.key !== prefix + 'preferences') return;
    const enabled = !!retentionId();
    if (enabled === ui.remember.checked) return;
    ui.remember.checked = enabled;
    if (enabled && thread && !ui.panel.hidden) switchChat();
  });
  ui.forget.onclick = () => { ui.key.value = ui.searchKey.value = ''; notify('Keys cleared from this tab.'); };
  ui.erase.onclick = () => {
    if (!window.confirm('Delete all saved assistant conversations for this checkout? This will not change your entries.')) return;
    void setRetention(false, true);
  };

  function settings(visible) {
    ui.options.hidden = !visible;
    ui.chat.hidden = visible;
    ui.settings.setAttribute('aria-expanded', String(visible));
    ui.settings.textContent = visible ? 'Chat' : 'Settings';
    if (!visible) { discovery?.abort(); preferences(); }
    (visible ? ui.model : ui.message).focus();
  }
  function show(visible) {
    ui.open.hidden = visible;
    ui.open.setAttribute('aria-expanded', String(visible));
    ui.panel.hidden = !visible;
    if (visible) {
      switchChat();
      settings(false);
      scrollToEnd();
    } else { discovery?.abort(); ui.open.focus(); }
  }
  ui.open.onclick = () => show(true);
  ui.close.onclick = () => show(false);
  ui.settings.onclick = () => settings(ui.options.hidden);
  ui.modelName.onclick = () => settings(true);
  ui.done.onclick = () => settings(false);
  ui.root.addEventListener('keydown', event => {
    event.stopPropagation();
    if (event.key === 'Escape') {
      if (ui.options.hidden) show(false);
      else settings(false);
    }
  });
  function scrollToEnd() { ui.thread.scrollTop = ui.welcome.hidden ? ui.thread.scrollHeight : 0; }
  function updatePrompts() {
    const composing = !!ui.message.value.trim();
    for (const shortcut of ui.prompts.children) shortcut.disabled = composing;
  }
  function refreshPrompts(draft) {
    ui.prompts.replaceChildren();
    const fields = ui.share.checked ? describeEntry(draft).fields : [];
    const prompts = fields.length ? [...entryPrompts, ...generalPrompts] : generalPrompts;
    for (const [label, prompt, ...required] of prompts) {
      if (required.every(path => fields.some(field => field.path === path))) {
        ui.prompts.append(button(label, () => fillPrompt(prompt)));
      }
    }
    updatePrompts();
  }
  ui.message.oninput = updatePrompts;
  function fillPrompt(prompt) {
    if (!ui.message.value.trim()) ui.message.value = prompt;
    updatePrompts();
    ui.message.focus();
  }
  function putMessage(chat, role, content) {
    const node = element('div', null, `message ${role}`);
    const body = element('div', content, 'body');
    node.append(element('strong', role === 'user' ? 'You' : 'Assistant'), body);
    chat.node.append(node);
    ui.welcome.hidden = true;
    return { node, body };
  }
  function chatID() { return `${ui.provider.value}:${ui.share.checked ? 'draft' : 'private'}`; }
  function savedHistory(chat, path = current()?.path) {
    if (!path || !chat) return [];
    const saved = load(`chat:${path}:${chat.id}`, []);
    return Array.isArray(saved) ? saved.slice(-30)
      .filter(m => ['user', 'assistant'].includes(m?.role) && typeof m.content === 'string')
      .map(({ role, content, sources }) => ({ role, content, sources })) : [];
  }
  function remember(chat, path, messages) {
    // Append only the new turns to the latest history on disk. A stale tab
    // must never rewrite its in-memory copy of an erased conversation.
    if (!path || !ui.remember.checked || !messages.some(message => message.retentionId)) return;
    return updateStorage(() => {
      const id = retentionId();
      if (!id) return;
      const additions = messages.filter(message => message.retentionId === id)
        .map(({ role, content, sources }) => ({ role, content, sources }));
      if (additions.length) store(`chat:${path}:${chat.id}`, recent([...savedHistory(chat, path), ...additions]));
    });
  }
  function switchChat() {
    const draft = current();
    if (!draft) return;
    const rules = writingGuidance(ui.share.checked ? draft : undefined);
    ui.guidance.hidden = !rules.length;
    ui.rules.replaceChildren(...rules.map(rule => element('p', rule)));
    const id = chatID();
    if (!chats.has(id)) chats.set(id, { id, messages: [], node: element('div') });
    thread = chats.get(id);
    // Restoring is read-only. Never displace live messages, review cards or an in-flight reply.
    if (!thread.node.childElementCount && draft.path && !draft.newRecord && retentionId()) {
      thread.messages = savedHistory(thread, draft.path);
      for (const message of thread.messages) renderSources(putMessage(thread, message.role, message.content).node, message.sources);
    }
    ui.messages.replaceChildren(thread.node);
    ui.welcome.hidden = !!thread.node.childElementCount;
    refreshPrompts(draft);
    notify();
    scrollToEnd();
  }
  ui.clear.onclick = async () => {
    if (!thread || !window.confirm('Clear this chat and its review cards? Your form values will not change.')) return;
    const path = current()?.path, chat = thread;
    if (path && !await updateStorage(() => localStorage.removeItem(`${prefix}chat:${path}:${chat.id}`))) return;
    if (thread !== chat) return;
    reviewer.forget(thread.node);
    chats.delete(thread.id);
    clearExtras();
    ui.message.value = '';
    switchChat();
  };

  function renderFiles() {
    ui.attachments.replaceChildren();
    files.forEach((file, i) => {
      const chip = button(`${file.name} ×`, () => { files.splice(i, 1); renderFiles(); });
      chip.setAttribute('aria-label', `Remove attachment ${file.name}`);
      ui.attachments.append(chip);
    });
  }
  function clearExtras() {
    files = [];
    renderFiles();
    ui.web.checked = false;
    ui.research.hidden = true;
    ui.query.value = '';
  }
  function busy() {
    const locked = !!running || preparing;
    for (const item of [ui.attach, ui.picture, ui.share, ui.web, ui.query, ui.settings, ui.modelName, ui.clear, ui.send]) item.disabled = locked;
    ui.send.disabled ||= saving;
    ui.stop.hidden = !running;
    ui.send.hidden = !!running;
  }
  async function attach(getFiles, source) {
    if (running || preparing) return;
    const target = thread;
    preparing = true;
    busy();
    try {
      const selected = await getFiles(source);
      if (files.length + selected.length > 10) throw new Error('Attach at most ten files.');
      const incoming = [];
      for (const file of selected) incoming.push({ ...await attachment(file), source });
      if (thread !== target) return;
      const next = [...files, ...incoming];
      if (JSON.stringify(next).length > 13 * 1024 * 1024) throw new Error('Attachments too large. Remove a file and try again.');
      files = next;
      renderFiles();
      notify('Only this message will include the attached files.');
    } catch (error) { if (thread === target) notify(error.message, true); }
    finally { preparing = false; busy(); }
  }
  ui.attach.onclick = () => ui.picker.click();
  ui.picker.onchange = () => {
    const selected = [...ui.picker.files];
    ui.picker.value = '';
    if (selected.length) void attach(() => selected);
  };
  ui.picture.onclick = () => attach(async path => {
    if (!path) throw new Error('Choose a saved local image first.');
    const { data } = await request('read', { path: `public${path}` });
    const type = 'image/' + path.split('.').pop().toLowerCase().replace(/^jpg$/, 'jpeg');
    return [new File([Uint8Array.fromBase64(data)], path.split('/').pop(), { type })];
  }, picturePath(current()));
  ui.panel.ondragover = event => event.preventDefault();
  ui.panel.ondrop = event => {
    event.preventDefault();
    const selected = [...event.dataTransfer.files];
    if (ui.options.hidden && selected.length) void attach(() => selected);
  };
  ui.message.onpaste = event => {
    const selected = [...event.clipboardData.files];
    if (selected.length) { event.preventDefault(); void attach(() => selected); }
  };
  function picturePath(draft) {
    const path = draft?.data?.thumbnail || draft?.data?.image;
    return typeof path === 'string' && /^\/(?:uploads\/)?[\w./-]+\.(?:png|jpe?g|gif|webp|avif)$/i.test(path) ? path : null;
  }

  async function submit() {
    const draft = current(), prompt = ui.message.value.trim();
    if (!draft || !thread || running || saving || preparing || !prompt) return;
    if (files.some(file => file.source && file.source !== picturePath(draft))) {
      return notify('Image changed. Remove the old attachment and attach the current image.', true);
    }
    const provider = ui.provider.value, model = ui.model.value.trim();
    if (!model || (!localProviders.has(provider) && !ui.key.value.trim())) {
      settings(true);
      (model ? ui.key : ui.model).focus();
      return notify('Choose a model ID and provide the key if required. Nothing sent.', true);
    }
    if (ui.web.checked && !ui.searchKey.value.trim()) {
      settings(true);
      ui.searchKey.focus();
      return notify('Enter a Firecrawl key or turn off web search. Nothing sent.', true);
    }
    if (ui.web.checked && !ui.query.value.trim()) {
      ui.query.focus();
      return notify('Enter the exact query to share with Firecrawl.', true);
    }
    const controller = new AbortController();
    running = controller;
    const { signal } = controller;
    const chat = thread;
    const shared = ui.share.checked;
    const retention = ui.remember.checked ? retentionId() : null;
    const user = { role: 'user', content: prompt };
    // Keep eligible proposals in this conversation for follow-ups like
    // “make that title shorter”, but never restore them from browser storage.
    const history = chat.messages.map(({ role, content, proposal }) => ({ role, content: proposal || content }));
    const input = {
      provider, model, key: ui.key.value.trim(), instructions: ui.instructions.value.trim(),
      messages: recent([...history, user]), attachments: files.map(({ name, type, data }) => ({ name, type, data })),
    };
    if (ui.web.checked) input.search = { query: ui.query.value.trim(), key: ui.searchKey.value.trim() };
    const question = putMessage(chat, 'user', prompt);
    if (files.length) question.node.append(element('p', files.map(f => f.name).join(' · ')));
    if (input.search) question.node.append(element('p', `Search: ${input.search.query}`));
    // Stop, a failed request, or a switch to a cloud model must not silently
    // resubmit files or repeat a paid search on the next message.
    clearExtras();
    const answer = putMessage(chat, 'assistant', '');
    ui.message.value = '';
    busy();
    scrollToEnd();
    let raw = '', sources;
    try {
      notify(input.search ? 'Searching the web…' : 'Waiting for the model…');
      if (shared) {
        const choices = draft.fields.some(field => field.widget === 'shared-choice') ? await request('choices') : {};
        // The local adapter selects file guidance by path but omits the path from the model prompt.
        input.entry = { ...describeEntry(draft, choices), path: draft.path };
        if (input.entry.omitted) answer.node.append(element('p', `${input.entry.omitted} long or excess field(s) excluded.`));
      }
      signal.throwIfAborted();
      const response = await send(input, signal);
      await readStream(response, event => {
        signal.throwIfAborted();
        if (event.sources) {
          sources = event.sources;
          renderSources(answer.node, sources);
          notify('Waiting for the model…');
        }
        if (event.text) {
          const nearBottom = ui.thread.scrollHeight - ui.thread.scrollTop - ui.thread.clientHeight < 60;
          raw += event.text;
          const marker = raw.search(chatMarker);
          answer.body.textContent = marker < 0 ? raw : raw.slice(0, marker).trimEnd();
          notify(marker < 0 ? 'Writing…' : 'Preparing suggestions…');
          if (nearBottom) scrollToEnd();
        }
      });
      signal.throwIfAborted();
      if (thread !== chat || !current()) return;
      if (!raw.trim()) throw new Error('No text returned. Check the model and try again.');
      const reply = parseReply(raw);
      answer.body.textContent = reply.text;
      notify();
      const message = { role: 'assistant', content: reply.text, sources };
      if (shared && reply.patches) {
        const edits = reviewer.review(answer.node, input.entry, draft, reply.patches);
        if (edits?.length) message.proposal = reply.text + '\nProposed edits: ' + JSON.stringify(edits);
      } else if (reply.patches) notify('No changes available: This entry was off.');
      const turn = [user, message].map(item => ({ ...item, retentionId: retention }));
      chat.messages = recent([...chat.messages, ...turn]);
      answer.node.scrollIntoView({ block: 'nearest' });
      if (!draft.newRecord) await remember(chat, draft.path, turn);
    } catch (error) {
      if (thread !== chat || running !== controller) return;
      const message = signal.aborted ? 'Stopped. No edits proposed.' : error.message;
      answer.node.append(element('p', message, 'warn'));
      notify(message, true);
      if (!ui.message.value) ui.message.value = prompt;
    } finally {
      if (running === controller) { running = null; busy(); }
    }
  }
  ui.message.onkeydown = event => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); void submit(); }
  };
  ui.send.onclick = submit;
  ui.stop.onclick = () => running?.abort();

  function reset() {
    running?.abort();
    discovery?.abort();
    running = null;
    savingEntry = null;
    reviewer.clear();
    chats.clear();
    thread = null;
    clearExtras();
    ui.messages.replaceChildren();
    ui.message.value = '';
    busy();
  }
  function changed(draft) {
    const key = contextKey(draft);
    if (key !== identity) {
      identity = key;
      reset();
      ui.host.hidden = !draft;
      if (!draft) show(false);
      else if (!ui.panel.hidden) switchChat();
    }
    if (!draft) return;
    ui.entry.textContent = draft.data.title || draft.data.name || draft.slug || `New ${draft.collectionLabel}`;
    ui.picture.hidden = !picturePath(draft);
    ui.picture.textContent = draft.collection === 'media' ? 'Attach image' : 'Attach thumbnail';
    if (thread && !ui.panel.hidden && !ui.welcome.hidden) refreshPrompts(draft);
    reviewer.refresh(draft);
  }
  editor.onEditorChange(changed);
  CMS.registerFieldAction({
    id: 'ai-assist', label: 'Ask AI', title: 'Ask the assistant about this field',
    isAvailable: ({ field }) => ['title', 'description', 'body', 'tags', 'thumbnailAlt', 'alt', 'summary'].includes(field.name)
      && field.widget !== 'choice-list',
    onClick({ field }) {
      show(true);
      fillPrompt(`Suggest an improvement to ${field.label} (${field.name}): `);
    },
  });
  return {
    additions: reviewer.additions,
    setSaving(value) {
      saving = value;
      savingEntry = value ? identity : null;
      reviewer.setSaving(value);
      busy();
    },
    saved(path) {
      if (!savingEntry || savingEntry !== identity) return;
      running?.abort();
      reviewer.clear();
      if (current()?.newRecord) for (const chat of chats.values()) remember(chat, path, chat.messages);
    },
  };
}
