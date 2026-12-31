import { config } from './config.mjs';
import { registerAssistant } from './assistant.mjs';
import { registerImages } from './images.mjs';
import { registerChoices, choiceEdits, refreshChoices, confirmRemoval } from './choices.mjs';

// Adapter for the standalone Decap CMS 3.20.0 bundle (core 3.23.0).
// Never obtain a new session from a running tab: a different checkout may now own this port.
const token = window.checkoutSession;
delete window.checkoutSession;
const assistantConfig = window.checkoutAssistant;
delete window.checkoutAssistant;
const user = { name: 'Local author', login: 'local', backendName: 'checkout' };
const request = async (op, params = {}) => {
  const response = await fetch('/files', {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ op, ...params }),
  });
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error(result.error), { status: response.status });
  return result;
};

const mediaType = path => `image/${path.split('.').pop().toLowerCase().replace(/^jpg$/, 'jpeg')}`;
const nameOf = path => path.split('/').pop();
const asMedia = (path, file, id) => {
  const url = URL.createObjectURL(file);
  return { path, id, url, displayURL: url, file, fileObj: file, name: nameOf(path), size: file.size };
};

class Checkout {
  // Pin a tab's first observed bytes, not a later background re-fetch by search or relations.
  entries = new Map();
  media = new Map();
  updates = new BroadcastChannel('checkout-choices');
  constructor() {
    this.updates.onmessage = ({ data }) => {
      // Keep the open entry pinned. Its next save must conflict rather than
      // overwriting a rename or removal made in a different tab.
      const current = window.CMS.editor.getCurrentEntry()?.path;
      for (const path of data) {
        if (path !== current) this.entries.delete(path);
        else window.addEventListener('hashchange', () => this.entries.delete(path), { once: true });
      }
      refreshChoices(false);
    };
  }
  async authenticate() { return user; }
  async restoreUser() { return user; }
  async getToken() { return ''; }
  async status() { return { auth: { status: true }, api: { status: true, statusPage: '' } }; }
  authComponent() { return () => { location.reload(); return null; }; }
  logout() { location.reload(); }
  async getEntry(path, known = false) {
    if (!this.entries.has(path)) {
      // Decap probes new slugs before create. Never interpret a read failure as a vacant slug.
      if (!known && !(await request('list')).some(f => f.path === path)) return { file: { path }, data: undefined };
      if (!this.entries.has(path)) this.entries.set(path, request('read', { path }));
    }
    const { data, version } = await this.entries.get(path);
    return { file: { path, id: version }, data };
  }
  async entriesByFolder(folder, extension) {
    const files = await request('list');
    return Promise.all(files.filter(({ path }) => path.startsWith(`${folder}/`) && path.endsWith(`.${extension}`)).map(({ path }) => this.getEntry(path, true)));
  }
  async entriesByFiles(files) {
    return Promise.all(files.map(async file => ({ ...await this.getEntry(file.path, true), file })));
  }
  async persistEntry({ dataFiles, assets }, { newEntry }) {
    const [file] = dataFiles;
    if (dataFiles.length !== 1 || (file.newPath && file.newPath !== file.path)) throw new Error('Renaming files is not supported.');
    const { path, raw } = file;
    let saved;
    assistant?.setSaving(true);
    try {
      const version = newEntry ? null : (await this.entries.get(path))?.version;
      if (version === undefined) throw new Error('Reload the editor before editing this file.');
      const attachments = await Promise.all(assets.map(async ({ path, fileObj }) => ({
        path, data: new Uint8Array(await fileObj.arrayBuffer()).toBase64(),
      })));
      const input = { path, version, data: raw, attachments, ...choiceEdits(assistant?.additions()) };
      saved = await request('save', input);
      if (saved.review) {
        const confirmation = await confirmRemoval(saved.review);
        if (!confirmation) throw new Error('Removal cancelled. No files changed.');
        saved = await request('save', { ...input, confirmation });
      }
      if (!saved.version) throw new Error('No files saved. Review your changes again.');
      assistant?.saved(path);
    } finally {
      assistant?.setSaving(false);
    }
    for (const changed of saved.changed) this.entries.delete(changed);
    this.entries.set(path, Promise.resolve({ ...saved, data: raw }));
    if (saved.changed.includes('settings/taxonomy.yml')) {
      this.updates.postMessage(saved.changed);
      refreshChoices(true);
    }
  }
  async getMedia() {
    const files = await request('list');
    return Promise.all(files.filter(({ path }) => path.startsWith('public/uploads/')).map(({ path }) => this.getMediaFile(path)));
  }
  async getMediaFile(path) {
    if (!this.media.has(path)) {
      const { data, version } = await request('read', { path });
      const file = new File([Uint8Array.fromBase64(data)], nameOf(path), { type: mediaType(path) });
      this.media.set(path, asMedia(path, file, version));
    }
    return this.media.get(path);
  }
  async persistMedia({ path, fileObj }) {
    const data = new Uint8Array(await fileObj.arrayBuffer()).toBase64();
    const { version } = await request('save', { path, data, version: null });
    const media = asMedia(path, fileObj, version);
    this.media.set(path, media);
    return media;
  }
  async deleteFiles() { throw new Error('Deletion is disabled. Review and remove files separately in Git.'); }
}

localStorage.setItem('decap-cms-user', JSON.stringify(user));
const english = window.CMS.getLocale('en');
window.CMS.registerLocale('en', { ...english, editor: { ...english.editor, editorToolbar: {
  ...english.editor.editorToolbar, publish: 'Save locally', publishNow: 'Save to disk',
  publishing: 'Saving…', publishAndCreateNew: 'Save and create new', publishAndDuplicate: 'Save and duplicate',
} } });
window.CMS.registerFieldAction({
  id: 'preview', label: 'Preview saved page',
  isAvailable: ({ collection, field }) => field.name === 'title' && ['posts', 'projects', 'pages', 'home'].includes(collection),
  onClick({ entry }) {
    if (!entry.slug || entry.hasChanged) return window.alert('Save the entry before opening the website.');
    if (entry.data.publication === 'draft') return window.alert('Drafts are excluded from Nuxt. Use the editor preview until publication.');
    const routes = { posts: `/blog/${entry.slug}`, projects: `/projects#${entry.slug}`, pages: `/${entry.slug}`, home: '/' };
    const external = entry.collection === 'posts' && entry.data.url;
    window.open(external || config.site_url + routes[entry.collection], '_blank', 'noopener,noreferrer');
  },
});
const assistant = assistantConfig && registerAssistant(window.CMS, {
  ...assistantConfig, request,
  send: (input, signal) => fetch('/assistant', {
    method: 'POST', signal,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  }),
});
registerChoices(window.CMS, request);
registerImages(window.CMS, request);
window.CMS.registerBackend('checkout', Checkout);
window.CMS.init({ config });
