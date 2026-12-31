# Editing gokay.biz

Nuxt 4 and Nuxt Content read this repository’s Markdown and YAML. The local browser editor is [Decap CMS](https://decapcms.org/). **Saving changes files on your computer. It does not commit, push or deploy.**

## Start editing

1. Open a terminal at the root of the checkout you want to edit. Use Node **24.22.3** (see `.node-version`) and pnpm **10.34.9**. If you have Corepack, run `corepack enable` first.
2. Install once with Internet access, then start the editor:

   ```bash
   pnpm install --frozen-lockfile
   pnpm cms
   ```

3. Check the printed checkout path. Open **http://127.0.0.1:4815/** if no tab opens. Use a current Chromium browser. No folder selection, account, token or `.env` is needed. Use `pnpm cms --no-open` to skip automatic opening.
4. Choose **Posts**, open an entry or create one, then choose **Save locally → Save to disk**. Wait for **Entry saved**, reload and check your edit. Keep the terminal running until you finish; stop it with Ctrl+C.

After installation, local editing and file uploads work offline. Stock searches, remote avatars and live feeds need a network. The editor rebuilds its in-memory assets on startup; nothing is copied to `public/` or deployed. Use only a trusted local machine. Do not expose or proxy the editor port.

## What to edit

| Collection | Files and behavior |
| --- | --- |
| Posts | `content/blog/*.md`. Title, summary, dates, status, tags, category, links, related posts, images and Markdown. |
| Projects | `content/projects/*.yml`. Category, technologies, links, summaries, display order and optional Home feature rank. Lifecycle (active, maintained or completed) is independent of publication. |
| Home / Pages | `content/index.md` and `content/pages/{about,contact,cv}.md`. Edit the introduction, desk, reuse text and structured résumé here. |
| Profile | `content/profile.yml`. Shared identity, website and contact URLs. Use HTTPS and a `mailto:` email URL. |
| Settings | `settings/site.yml` holds location, IANA time zone, site name, Home SEO and current activities. `settings/taxonomy.yml` holds project categories, post categories and tags. Restart Nuxt after changing site settings. |
| Media metadata | `settings/media/*.yml` holds library notes. These files are versioned but not sent to the website. |

**Publication.** New posts and projects start as **draft**. Existing files without a publication field remain published. Filter the list by Drafts or Published. Set Publication to published and save to include the entry in the next build. Switch back to draft to withdraw it. Remove public references first, including relative Markdown links such as `[Read](./another-post.md)`. Use the `./` prefix for filenames starting with `http` so Nuxt Content rewrites the link. Fixed pages and settings have no draft switch. Written, published (`createdAt`) and updated dates are optional, not scheduling controls. Publication date determines order, falling back to written date; undated posts sort last by path. Existing timestamp offsets are retained on unchanged fields.

**Links and relationships.** For a link post, enter the HTTPS external URL, title and description. The body, source and link labels are optional. The site and RSS link out directly; there is no local detail or sitemap entry. A normal published post needs a body. Use the title selectors for related posts and résumé projects; the files store stable filename slugs. Renaming a title does not rename its file.

**Categories & Tags.** Choose an existing value or type a new one and press Enter or **Add** in the post or project form. Saving shares new choices with the other editors. Removing the last use of a tag or category also removes it from Settings. Drafts count as uses. An unused value you create in Settings stays available until its first use. If a content file is unreadable or larger than 5 MiB, fix it before saving. The editor won’t prune choices from an incomplete scan.

Under **Settings → Categories & Tags**, edit a name in its row to rename it everywhere, including drafts. **Remove** followed by **Save locally** shows how many entries would change and asks for confirmation if the value is in use. Removing a blog category clears it; removing a tag leaves the other tags intact. For a project category in use, choose a replacement. Reusing a removed name does not skip confirmation. Review all affected files in Git. If another tab changed your open entry, copy your edits and reload before saving.

**Markdown.** Use Markdown for exact text, tables, fenced code, links, quotes and lists. Rich Text is available for ordinary posts; switching modes can reformat complex syntax. About and Contact use source only to preserve their existing anchors and `<SocialLinks/>`. Do not add scripts, arbitrary HTML or Vue expressions. Keep the indentation of code blocks and any trailing spaces that make a hard line break. Use a meaningful title that produces an ASCII filename. Check the diff before publishing.

## AI Assistant (optional)

Open an entry and choose **AI Assistant**, or **Ask AI** beside a field. No model is bundled. Opening the panel does not start a search or contact a model. To turn the feature off entirely, start the editor with `CMS_AI_DISABLED=1 pnpm cms`.

### Choose a model

1. **On your computer (default):** start [Ollama](https://docs.ollama.com/cli) with an installed chat model. If the Ollama app isn't already running, use `ollama serve` in another terminal. Use `ollama ls` to see installed model IDs. To stay offline use a local model, not a cloud model; Ollama also supports `OLLAMA_NO_CLOUD=1`.
2. In **Settings**, choose **Ollama** (port 11434) or **Local OpenAI-compatible** (for example LM Studio on port 1234). Click **List local models** and select one, or type the exact **Model ID**. For a different local port, restart with e.g. `CMS_AI_LOCAL_PORT=8080 pnpm cms`. Local requests go to `127.0.0.1`; the server must support streaming at `/v1/chat/completions`. Model listing uses `/v1/models` and is optional.
3. **Cloud instead:** select OpenAI, Anthropic, Google Gemini, OpenRouter, Mistral or DeepSeek, then enter that provider's model ID and API key. These use OpenAI-compatible endpoints; not every model supports this protocol, image input or streaming. Cloud requests may cost money. There is no automatic cloud fallback.

### Writing instructions

In an empty chat with **This entry** on, try **Summarize**, **Proofread**, **Improve title** or **SEO description**. Shortcuts fill the message box without sending anything. Edit the wording first if you like. Clear the message to choose another shortcut. Title and description prompts appear only for eligible fields.

The default assistant guidance and these four messages are adapted from Sveltia CMS 5.27.1 ([system prompt](https://github.com/sveltia/sveltia-cms/blob/df6a0d77052067970532ea57a4086338cf94705f/src/lib/services/contents/editor/assistant/context.js), [English messages](https://github.com/sveltia/sveltia-cms/blob/df6a0d77052067970532ea57a4086338cf94705f/src/lib/locales/en-US.yaml#L2688-L2692), [MIT license](./SVELTIA-LICENSE.txt)). The site and collection guidance below is specific to this repository.

Open **AI Assistant → Settings → Repository instructions** to see the guidance for the current entry. The assistant combines site, collection and file instructions, in that order, then adds your personal **Writing instructions** from this browser. For example, the résumé gets the site guidance, the Pages guidance and the CV rules. New posts get the Posts guidance before they have a filename.

Edit `editor.assistant.instructions` in [config.mjs](./config.mjs) on the root config, a collection or an individual entry in its `files` list. Use a string; omit it or leave it blank to skip that level. Restart `pnpm cms` and reload the editor after changing the file. The rules are stored in Git, not in public page content. Don’t include secrets.

With **This entry** off, only site and personal instructions go to the model. Collection and file guidance stays out of that conversation. Instructions don't grant the model permission to apply or save changes.

### Draft, review and save

- Set optional **Writing instructions** for your tone or audience. Choose **Back to chat**, use a shortcut or type a request such as “Shorten the description and suggest tags. Keep the title and code unchanged.” Enter sends; Shift+Enter inserts a newline. **Stop** keeps the partial text on screen but creates no review cards.
- With **This entry** on, the model gets eligible fields from the current form, including unsaved edits, field hints and choice names. Turn it off for a separate, advice-only chat. You can ask for Markdown, translations, SEO text or alt text. Model answers are plain text. A model that doesn't return the requested edit format may answer without actionable cards.
- Compare **Before** and **After**. **Apply** changes a real form field, **Discard** dismisses a suggestion, and **Apply all** skips fields you have changed. **Apply anyway** asks for confirmation before replacing a newer edit. A reordered list or a replaced image requires a fresh suggestion for that list or image. Finish adding or clear a name you’re typing before applying or undoing changes to its category or tags. **Undo** restores the previous value while the field is unchanged, before saving or leaving the entry. Clearing the chat also removes its cards, not the edits in your form.
- Publication, file and URL fields, relations and the shared Settings lists are not editable by the model. It can suggest new categories or tags on an entry, and edit text inside existing list items, not reorder those items. Long fields (over 20,000 characters) are omitted rather than truncated. Review facts, code, dates, links and credits yourself. Only **Save locally → Save to disk** writes the entry, using the usual validation and version checks.

### Files, research and privacy

- **Attach**, drop or paste up to ten images or text files for one message. **Attach thumbnail** or **Attach image** uses a saved local asset. Raster images (up to 10 MiB each) become JPEGs up to 1568 px on the longest edge. Text files such as Markdown, plain text, JSON and YAML are limited to 5 MiB and 50,000 characters each. The complete encoded request must fit in 16 MiB. Attachments are for reference; they aren't uploaded to the site. Use an image-capable model for photos.
- **Search the web** is off by default. Supply a separate Firecrawl key in Settings and type the exact query to send for that message. Only the query goes to Firecrawl, not your entry. Up to five results go to the model as links and snippets. Open the source links to check claims. A failed search does not silently continue. Reattach files or re-enable search for a retry.
- The local editor relays messages, recent conversation, instructions and selected context to the chosen provider. Providers may retain data; even a local server can forward requests. Don't send secrets. Keys live in this tab only. **Clear keys** or reload to remove them; changing provider clears the model key. Never put keys in writing instructions, which are saved with preferences in this browser.
- Chats are temporary unless you enable **Remember chats on this device**. For saved entries this keeps recent messages and source links in browser storage, separately by checkout, entry, provider and sharing mode. It doesn't store attachment files, review cards or API keys. Replies can quote private material. Turning retention off stops new saves across tabs without deleting existing history. Turning it back on restores saved text in an empty chat. **Clear chat** removes the current conversation. **Erase saved chats** removes stored conversations for this checkout and turns off retention across tabs. Open conversations stay in memory until you leave the entry; erasure doesn’t recall messages already sent to a provider.
- If a request fails, check the selected server, model ID, key and context size. A stopped, incomplete or timed-out response cannot apply edits. Normal editing and saving work without a model or network. The automated tests use local fixtures, not paid services.

## Images and credits

- **Choose an image** opens Decap’s upload/search picker for `public/uploads/`. Use PNG, JPEG, GIF, WebP or AVIF, up to 10 MiB per file (16 MiB per encoded save). Use simple filenames such as `lake-01.jpg`. Uploads never overwrite files. Use a new name or select the existing image.
- **Shared images & credits** also finds existing public-root raster files, uploads and library tags. Search includes tags from every metadata entry for the same image. Type a search and choose **Shared images**. Select a thumbnail, add a gallery item or append a Markdown image to the body. Add descriptive alt text. After saving a post once, **Upload for this field** puts a copy in `public/uploads/posts/<slug>/<field>/`.
- For catalog information, create a **Media metadata** entry and select an image. Record its title, alt text, description, caption, creator, credit, source, copyright, license, internal tags and optional focal-point percentages. Public alt text and captions belong on the post itself. Include any required public attribution in the post; library notes are not automatically displayed. Focal points are notes, not an automatic crop.
- In the metadata image dialog, **Wikimedia Commons** searches by keyword and **Lorem Picsum** offers sample photos. These optional actions contact those providers directly; selecting a result imports a local copy immediately. Replacing an existing image or credit asks for confirmation first. The new title and attribution replace the old ones, clearing any missing creator, credit, source, copyright or license. Review the source and verify rights before use. Save its metadata separately. If a provider is offline or blocks access, choose a local image instead. Automated tests mock provider responses.
- Files under `public/` are public, including unused uploads and images selected for drafts. Do not upload confidential material. Remove unwanted files separately after checking references. The editor has no delete or rename operation.

## Preview, check and publish

In a second terminal run `pnpm dev --host 127.0.0.1` and visit http://localhost:3000/. **Preview saved page** opens this Nuxt site, not a copy of the theme. Drafts have only the editor preview. Restart Nuxt after publication changes if an initially excluded file is missing. To configure optional feeds, see `.env.example`; keep credentials out of Git.

```bash
pnpm check             # validate content, typecheck Nuxt and run unit tests
pnpm generate          # same static build as Netlify
pnpm preview:static    # open http://127.0.0.1:4173/
```

Stop the preview or use another terminal to run `git status --short` and `git diff`. Check new files separately: `git diff` alone does not include untracked files. Review the rendered pages, links, images, `/blog/rss.xml`, `/sitemap.xml` and a missing URL. Stage only the intended content, settings and media yourself. Commit and push to your chosen branch only when ready; a connected deployment branch may trigger Netlify. No new hosted CMS, database, OAuth or deployment secrets are required. Netlify uses `pnpm generate` and `dist/`, not `nuxt preview`.

For a repository subpath, set `NUXT_PUBLIC_SITE_URL=https://owner.example` (origin only) and `NUXT_APP_BASE_URL=/portfolio/` **before** generation. Pass the same base to `pnpm preview:static`. This preset writes the site under `dist/portfolio/`; serve that directory at `/portfolio/` and configure the host’s 404 response there. By default, canonical URLs, RSS and the sitemap use the origin of the profile website (without its path, query or fragment) and `/`. Hosting live Netlify functions on another platform requires separate routing.

## Troubleshooting and maintenance

- **Address in use:** stop the old editor with Ctrl+C before starting another checkout. Reload stale tabs. A session is valid only for the process that served it. Do not restore an unrelated browser backup from another checkout.
- **Save failed:** copy your unsaved text first. Resolve validation errors, check disk permissions, or reload after an external edit and merge manually. Do not edit the same file concurrently in another program. The CMS checks versions and coordinates its own writes; unrelated programs do not honor its locks. After an interrupted write, inspect any `.cms-*.lock` directory or `.cms-*.tmp` / `.cms-*.bak` file before removing it with the editor stopped.
- **Editor upgrades:** `cms/start.mjs` serves the pinned standalone Decap 3.20.0 bundle and its chunks locally. `cms/client.mjs` adapts its checkout backend; `cms/images.mjs` uses Decap’s experimental field actions and `cms/choices.mjs` extends its select widget. `cms/assistant.mjs` relies on the experimental `CMS.editor` snapshot, subscription and patch APIs. pnpm overrides omit redundant source-build dependencies, not runtime files. Recheck overrides, core API, locale labels, field actions, CSP and the browser tests on every upgrade. Decap’s dynamic schema check is skipped by the strict script policy; server-side validation stays enabled. Do not enable unsafe-eval to hide the console warning.
- **Tests:** install the Playwright browser once with `pnpm exec playwright install chromium`. Run `pnpm test:cms` for storage, validation and browser workflows, then `pnpm test:cms:site` to generate and inspect disposable root and subpath builds. Run the existing site tests against a running static preview:

  ```bash
  BASE_URL=http://127.0.0.1:4173 pnpm exec tsx --test --test-concurrency=2 tests/browser/*.test.ts
  ```
