// The panel lives outside Decap's React tree. Only static markup goes through
// innerHTML; draft content, filenames and model output are always plain text.
export function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

export function button(text, action, className) {
  const node = element('button', text, className);
  node.type = 'button';
  node.onclick = action;
  return node;
}

export function buildPanel() {
  const host = document.createElement('div');
  host.id = 'checkout-assistant';
  host.hidden = true;
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `
    <link rel="stylesheet" href="/assistant.css">
    <button id="open" class="primary" aria-controls="panel" aria-expanded="false"><span aria-hidden="true">✦</span> AI Assistant</button>
    <aside id="panel" aria-label="AI Assistant" hidden>
      <header>
        <div class="grow"><h2><span aria-hidden="true">✦</span> AI Assistant</h2><div id="entry"></div></div>
        <button id="settings" aria-controls="options" aria-expanded="false">Settings</button>
        <button id="close" aria-label="Close assistant" title="Close (Esc)">×</button>
      </header>
      <section id="options" hidden>
        <h3>Model &amp; privacy</h3>
        <label for="provider">Provider</label><select id="provider">
          <optgroup label="On this computer">
            <option value="ollama">Ollama</option>
            <option value="local">Local OpenAI-compatible</option>
          </optgroup>
          <optgroup label="Cloud · API key required">
            <option value="openai">OpenAI</option><option value="anthropic">Anthropic</option>
            <option value="gemini">Google Gemini</option><option value="openrouter">OpenRouter</option>
            <option value="mistral">Mistral</option><option value="deepseek">DeepSeek</option>
          </optgroup>
        </select>
        <label>Model ID<input id="model" type="text" autocomplete="off" spellcheck="false" maxlength="128"></label>
        <div id="discovery" class="row">
          <button id="find">List local models</button>
          <select class="grow" id="found" aria-label="Available models" hidden></select>
        </div>
        <p id="endpoint"></p>
        <label id="keyGroup">Provider API key<input id="key" type="password" autocomplete="off" spellcheck="false"></label>
        <label>Writing instructions<textarea id="instructions" rows="4" maxlength="3000" placeholder="Audience, tone, style or terminology…"></textarea></label>
        <p>Saved in this browser and added to the repository instructions with every message. Don't put secrets here.</p>
        <details id="guidance">
          <summary>Repository instructions</summary>
          <div id="rules"></div>
        </details>
        <label class="check"><input type="checkbox" id="remember"> Remember chats on this device</label>
        <p>For saved entries only. Recent text and source links stay in this browser, not in Git. Attachments are sent once and never stored here.</p>
        <label>Firecrawl key for optional web search<input id="searchKey" type="password" autocomplete="off" spellcheck="false"></label>
        <p>Keys stay in this tab until you clear them or reload. Each provider may charge for use.</p>
        <div class="row"><button id="forget">Clear keys</button><button id="erase">Erase saved chats</button></div>
        <button class="primary" id="done">Back to chat</button>
      </section>
      <section id="chat">
        <div class="row bar"><button id="modelName" title="Choose provider and model"></button><button id="clear">Clear chat</button></div>
        <div id="thread" tabindex="0" aria-label="Conversation">
          <div id="welcome"><h3>What would you like to change?</h3>
            <p>Ask a question or draft an edit. Review each suggestion before it changes your form. Only you can save.</p>
            <div id="prompts"></div>
          </div>
          <div id="messages"></div>
        </div>
        <div id="composer">
          <div class="row toggles"><label class="check"><input type="checkbox" id="share" checked>This entry</label>
            <label class="check"><input type="checkbox" id="web">Search the web</label></div>
          <div id="research" hidden><label>Search query for Firecrawl<input id="query" type="text" autocomplete="off" maxlength="500"></label>
            <p>Only this query goes to Firecrawl. Results go to the model. One search per send.</p></div>
          <p id="privacy"></p>
          <div id="attachments" class="row"></div>
          <textarea id="message" rows="3" maxlength="12000" aria-label="Message" placeholder="Ask about your draft…" spellcheck="true"></textarea>
          <div class="row actions">
            <input id="picker" type="file" multiple accept=".txt,.md,.csv,.json,.yml,.yaml,.mdx,.html,.xml,.toml,.ts,.js,.css,image/png,image/jpeg,image/webp,image/gif,image/avif" hidden>
            <button id="attach" title="Attach images or text files for this message only">Attach</button>
            <button id="picture" hidden>Attach thumbnail</button>
            <span class="grow"></span>
            <button id="stop" hidden>Stop</button><button id="send" class="primary">Send</button>
          </div>
        </div>
      </section>
      <div id="status" role="status" aria-live="polite"></div>
    </aside>`;
  document.body.append(host);
  const ui = Object.fromEntries([...root.querySelectorAll('[id]')].map(node => [node.id, node]));
  return { ...ui, host, root };
}

export function renderSources(parent, sources) {
  if (!Array.isArray(sources) || !sources.length) return;
  const list = element('div', null, 'sources');
  list.append(element('strong', 'Sources'));
  for (const source of sources.slice(0, 5)) {
    if (!URL.canParse(source?.url)) continue;
    const url = new URL(source.url);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) continue;
    const a = element('a', `${url.hostname} · ${source.title}`);
    a.href = url.href;
    a.rel = 'noopener noreferrer';
    a.target = '_blank';
    list.append(a);
  }
  parent.append(list);
}

const imageTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'];

// Re-encode raster images before sending, without EXIF data or an upload to the site.
export async function attachment(file) {
  const name = file.name.slice(0, 160);
  if (imageTypes.includes(file.type)) {
    if (file.size > 10 * 1024 * 1024) throw new Error('Choose an image under 10 MiB.');
    const image = await createImageBitmap(file);
    try {
      const scale = Math.min(1, 1568 / Math.max(image.width, image.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      return { name, type: 'image/jpeg', data: canvas.toDataURL('image/jpeg', 0.88).split(',')[1] };
    } finally { image.close(); }
  }
  if (!/\.(txt|mdx?|csv|json|ya?ml|html|xml|toml|ts|js|css)$/i.test(name) || file.size > 5 * 1024 * 1024) {
    throw new Error('Attach a raster image or a text file under 5 MiB.');
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const encoding = bytes[0] === 255 && bytes[1] === 254 ? 'utf-16le' : bytes[0] === 254 && bytes[1] === 255 ? 'utf-16be' : 'utf-8';
  const data = new TextDecoder(encoding, { fatal: true }).decode(bytes);
  if (!data.trim() || data.includes('\0') || data.length > 50000) throw new Error('Attach nonempty text up to 50,000 characters.');
  return { name, type: 'text/plain', data };
}
