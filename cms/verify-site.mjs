import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { preview } from './preview.mjs';
import { cp, mkdir, readFile, readdir, symlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';

// Run only on the private fixture created by editor.test.mjs. Never use a user's
// content, .env, dist or Nuxt build cache as the target of an editing test.
export async function verifySite(root, browser) {
  for (const name of ['app', 'config', 'shared', 'server', 'netlify', 'package.json', 'nuxt.config.ts', 'content.config.ts', 'tsconfig.json', 'tailwind.config.js', 'netlify.toml']) {
    await cp(name, join(root, name), { recursive: true });
  }
  // Share installed packages, not Nuxt's node_modules/.cache build locks.
  await mkdir(join(root, 'node_modules'));
  for (const name of await readdir('node_modules')) {
    if (!name.startsWith('.')) await symlink(resolve('node_modules', name), join(root, 'node_modules', name), 'junction');
  }
  const put = (path, data) => writeFile(join(root, path), data);
  await put('content/blog/private-canary.md', '---\ntitle: SecretCanary\ndescription: hidden\npublication: draft\n---\nSecretCanary');
  await put('content/projects/hidden-canary.yml', 'title: SecretCanary\ndescription: hidden\npublication: draft\ntechs: [Test]\norder: 100\ncategory: Tools\n');
  await put('content/blog/link-only.md', '---\ntitle: Outside\ndescription: External post\nurl: https://example.org/article\ncreatedAt: 2026-02-01T10:00:00+02:00\n---\n');
  await mkdir(join(root, 'settings/media'), { recursive: true });
  await put('settings/media/example.yml', 'title: Example\nimage: /uploads/example.png\ntags: [InternalCanary]\n');
  for (const base of ['/', '/portfolio/']) {
    const origin = 'https://owner.example';
    execFileSync(process.execPath, [resolve('node_modules/nuxt/bin/nuxt.mjs'), 'generate'], {
      cwd: root, stdio: 'inherit', env: { ...process.env, NUXT_APP_BASE_URL: base, NUXT_PUBLIC_SITE_URL: origin },
    });
    const dist = join(root, 'dist', base);
    const files = await readdir(dist, { recursive: true });
    const get = path => readFile(join(dist, path), 'utf8');
    for (const path of files) {
      assert.doesNotMatch(path, /private-canary|hidden-canary|link-only|decap-cms|^cms\//);
      if (!/\.(?:html|json|txt|xml|js)$/.test(path)) continue;
      const raw = await get(path);
      const text = path.endsWith('sql_dump.txt') ? gunzipSync(Buffer.from(raw, 'base64')).toString() : raw;
      if (/private-canary|hidden-canary|SecretCanary|InternalCanary|AssistantPrivateCanary|checkoutSession|checkoutAssistant|decap-cms-user/.test(text)) assert.fail(`Private data in ${path}`);
    }
    const sitemap = await get('sitemap.xml');
    assert.ok(sitemap.includes(`${origin}${base}blog/local-test`));
    assert.ok(!sitemap.includes('link-only'));
    const feed = await get('blog/rss.xml');
    assert.ok(feed.includes('https://example.org/article'));
    assert.ok(feed.includes(`${origin}${base}blog/local-test`));
    assert.ok((await get('blog/netlify-functions.html')).includes('Revised — Göteborg'));
    assert.ok((await get('blog.html')).includes('https://example.org/article'));
    assert.ok(files.includes('404.html'));
    const server = await preview(dist, base);
    const page = await browser.newPage();
    try {
      const local = `http://127.0.0.1:${server.address().port}`;
      await page.route('**/*', route => route.request().url().startsWith(local) ? route.continue() : route.abort());
      await page.goto(`${local}${base}blog/local-test`);
      assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'), `${origin}${base}blog/local-test`);
      await page.getByRole('heading', { name: 'Draft heading' }).waitFor({ timeout: 5000 });
      assert.match(await page.locator('main .tags').innerText(), /Skärgård/);
      assert.equal((await page.locator('main .article-description').innerText()).trim(), 'Notes from the archipelago');
      for (const alt of ['Example illustration', 'In the body']) {
        const img = page.getByAltText(alt, { exact: true });
        await img.scrollIntoViewIfNeeded({ timeout: 5000 });
        assert.equal(await img.getAttribute('src'), `${base}uploads/example.png`);
        assert.ok(await img.evaluate(async el => { await el.decode(); return el.naturalWidth > 0; }));
      }
      assert.ok(await page.getByRole('navigation', { name: 'Related posts' }).getByText(/Testing Netlify/).count());
      console.log(`Verified generated ${base} HTML, decoded media, related links, canonical, feed, sitemap and SQL dumps`);
    } finally { await page.close(); server.close(); }
  }
}
