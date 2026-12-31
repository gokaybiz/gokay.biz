// Decap 3.20 field actions supplement the native uploads picker. No third-party
// requests are made until an author explicitly opens a stock provider.
async function download(url) {
  const response = await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error('Image service unavailable');
  return response;
}

async function commons(query) {
  const params = new URLSearchParams({ action: 'query', generator: 'search', gsrsearch: `${query} filetype:bitmap`,
    gsrnamespace: '6', gsrlimit: '8', prop: 'imageinfo', iiprop: 'url|extmetadata', iiurlwidth: '960', format: 'json', origin: '*' });
  const json = await (await download(`https://commons.wikimedia.org/w/api.php?${params}`)).json();
  return Object.values(json.query?.pages ?? {}).flatMap(page => {
    const info = page.imageinfo?.[0];
    if (!info?.thumburl?.startsWith('https://upload.wikimedia.org/')) return [];
    const meta = info.extmetadata ?? {};
    const plain = key => (meta[key]?.value ?? '').replace(/<[^>]*>/g, '').trim();
    return [{ name: `commons-${page.pageid}`, url: info.thumburl, title: page.title.slice(5),
      creator: plain('Artist'), license: plain('LicenseShortName'), credit: plain('Credit'), sourceUrl: info.descriptionurl }];
  });
}

async function picsum(page) {
  const rows = await (await download(`https://picsum.photos/v2/list?page=${page}&limit=6`)).json();
  return rows.map(({ id, author, url }) => ({ name: `picsum-${id}`, title: `Photo by ${author}`, creator: author,
    sourceUrl: url, url: `https://picsum.photos/id/${id}/960/640` }));
}

const attribution = ['title', 'creator', 'sourceUrl', 'credit', 'copyright', 'license'];

export function registerImages(CMS, request) {
  CMS.registerFieldAction({
    id: 'library', label: 'Shared images & credits',
    isAvailable: ({ field, collection }) => ['thumbnail', 'body', 'gallery'].includes(field.name) || (collection === 'media' && field.name === 'image'),
    onClick(context) {
      const opened = context.entry;
      const sameEntry = entry => entry && entry.collection === opened.collection && entry.path === opened.path && entry.newRecord === opened.newRecord;
      const dialog = document.createElement('dialog');
      dialog.style.cssText = 'width:min(720px,94vw);max-height:85vh;padding:20px;border-radius:8px';
      const node = (tag, text, parent = dialog) => {
        const el = document.createElement(tag);
        el.textContent = text;
        parent.append(el);
        return el;
      };
      const button = (text, fn, parent) => {
        const b = node('button', text, parent);
        b.type = 'button';
        b.style.cssText = 'cursor:pointer;padding:9px;margin:4px;background:#e6f4f4;color:#123;border-radius:4px';
        b.onclick = async () => { b.disabled = true; try { await fn(); } catch (e) { message.textContent = e.message; } finally { b.disabled = false; } };
        return b;
      };
      const urls = [];
      let page = 1;
      const query = node('input', '');
      query.placeholder = 'Search by name or tag';
      query.style.cssText = 'border:1px solid #666;padding:8px';
      button('Shared images', local);
      if (context.collection === 'posts' && context.entry.slug) {
        const input = node('input', '');
        input.type = 'file';
        input.accept = 'image/png,image/jpeg,image/gif,image/webp,image/avif';
        input.hidden = true;
        input.onchange = () => {
          const file = input.files[0];
          if (file) show([{ file, title: file.name }]).catch(e => { message.textContent = e.message; });
        };
        button('Upload for this field', () => input.click());
      }
      if (context.collection === 'media') {
        button('Wikimedia Commons', async () => show(await commons(query.value || 'landscape')));
        button('Lorem Picsum', async () => show(await picsum(page++)));
      }
      button('Close', () => dialog.close());
      const message = node('p', '');
      const results = node('div', '');
      dialog.onclose = () => { urls.forEach(url => URL.revokeObjectURL(url)); dialog.remove(); };
      document.body.append(dialog);
      dialog.showModal();
      local().catch(e => { message.textContent = e.message; });

      async function local() {
        const items = await request('images');
        const rows = items.filter(f => f.path.startsWith('public/')).map(f => ({ path: f.path, title: f.path.slice(7), tags: f.tags }));
        await show(rows.filter(r => [r.title, ...(r.tags ?? [])].join(' ').toLowerCase().includes(query.value.toLowerCase())));
      }
      let sequence = 0;
      async function show(rows) {
        const current = ++sequence;
        results.replaceChildren();
        message.textContent = rows.length ? 'Select a local image, or import a stock copy and review its credit and license before saving.' : 'No results';
        for (const row of rows) {
          if (!dialog.open || current !== sequence) break;
          const blob = row.file ?? (row.path ? new Blob([Uint8Array.fromBase64((await request('read', { path: row.path })).data)]) : await (await download(row.url)).blob());
          if (current !== sequence) break;
          const url = URL.createObjectURL(blob);
          urls.push(url);
          const pick = button(`${row.path ? 'Local' : 'Import'}: ${row.title}`, async () => {
            const { field, entry, applyFieldPatch } = context;
            if (!sameEntry(entry)) throw new Error('The open entry changed. Reopen the image picker.');
            const fields = row.url ? ['image', ...attribution] : [field.name];
            if (row.url && fields.some(key => entry.data[key]) &&
                !window.confirm('Replace this image, title, source, credits, copyright and license? Missing attribution will be cleared.')) return;
            let alt;
            if (['gallery', 'body'].includes(field.name)) {
              alt = window.prompt('Image description (alt text)');
              if (!alt?.trim()) return;
            }
            let image = row.path?.slice(6);
            if (!image) {
              const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif' }[blob.type];
              if (!ext) throw new Error('Unsupported image format');
              image = row.file ? `/uploads/posts/${entry.slug}/${field.name}/${row.file.name}` : `/uploads/${row.name}.${ext}`;
              await request('save', { path: `public${image}`, version: null, data: new Uint8Array(await blob.arrayBuffer()).toBase64() });
              // A stock import or field upload may finish after the picker closed.
              if (!dialog.open || current !== sequence) return;
              const latest = CMS.editor.getCurrentEntry();
              if (!sameEntry(latest) || fields.some(key => JSON.stringify(latest.data[key]) !== JSON.stringify(entry.data[key]))) {
                throw new Error('This entry changed while the image was loading. Select the saved image again.');
              }
            }
            const updates = { [field.name]: image };
            if (field.name === 'gallery') updates.gallery = [...(entry.data.gallery ?? []), { image, alt }];
            if (field.name === 'body') {
              updates.body = `${entry.data.body ?? ''}\n\n![${alt.replace(/[\[\]]/g, '')}](${image})\n`;
            }
            if (row.url) for (const key of attribution) {
              if (row[key] || entry.data[key]) updates[key] = row[key] || '';
            }
            const result = applyFieldPatch(Object.entries(updates).map(([path, value]) => ({ path, value })));
            if (result.rejected.length) throw new Error(result.rejected[0].reason);
            dialog.close();
          }, results);
          const preview = node('img', '', pick);
          preview.src = url;
          preview.alt = row.title;
          preview.style.cssText = 'display:block;width:135px;height:95px;object-fit:contain';
        }
      }
    },
  });
}
