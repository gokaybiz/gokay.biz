import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { preview } from './preview.mjs';
import { cp, mkdir, readFile, readdir, symlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { parse, stringify } from 'yaml';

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
  await put('content/blog/rss-check.md', '---\ntitle: RSS link check\ndescription: Native feed navigation\ncreatedAt: 2026-02-05T10:00:00Z\n---\n[Subscribe](/blog/rss.xml?source=article#latest)\n');
  const taxonomy = parse(await readFile(join(root, 'settings/taxonomy.yml'), 'utf8'));
  taxonomy.projectCategories.push('all');
  await put('settings/taxonomy.yml', stringify(taxonomy));
  await put('content/projects/all-category.yml', 'title: Aurora\ndescription: Category sentinel regression\ntechs: [Test]\norder: 100\ncategory: all\nstatus: active\nlinks:\n  - type: contact\n    url: /contact\n');
  const profile = parse(await readFile(join(root, 'content/profile.yml'), 'utf8'));
  profile.website = 'https://profile.example/?source=a&medium=b';
  await put('content/profile.yml', stringify(profile));
  await mkdir(join(root, 'settings/media'), { recursive: true });
  await put('settings/media/example.yml', 'title: Example\nimage: /uploads/example.png\ntags: [InternalCanary]\n');
  for (const base of ['/', '/portfolio/']) {
    const origin = base === '/' ? 'https://profile.example' : 'https://owner.example';
    execFileSync(process.execPath, [resolve('node_modules/nuxt/bin/nuxt.mjs'), 'generate'], {
      cwd: root, stdio: 'inherit', env: { ...process.env, NUXT_APP_BASE_URL: base, NUXT_PUBLIC_SITE_URL: base === '/' ? '' : origin },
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
    const externalPost = 'https://example.org/article?utm_source=gokay.biz';
    assert.ok((await get('blog.html')).includes(`href="${externalPost}"`));
    assert.ok((await get('index.html')).includes(`href="${externalPost}"`));
    assert.ok(files.includes('404.html'));
    const server = await preview(dist, base);
    const page = await browser.newPage();
    try {
      const local = `http://127.0.0.1:${server.address().port}`;
      await page.route('**/*', route => route.request().url().startsWith(local) ? route.continue() : route.abort());
      const hydrationErrors = [];
      page.on('console', message => {
        if (/hydration.*mismatch/i.test(message.text())) hydrationErrors.push(message.text());
      });
      await page.goto(`${local}${base}blog/local-test`);
      assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'), `${origin}${base}blog/local-test`);
      // Without a configured origin the profile website is the site itself.
      const badge = page.locator('a.badge-preview');
      assert.equal(await badge.getAttribute('href'), base === '/' ? profile.website : profile.website + '&utm_source=gokay.biz');
      assert.equal(await badge.getAttribute('target'), base === '/' ? null : '_blank');
      await page.getByRole('heading', { name: 'Draft heading' }).waitFor({ timeout: 5000 });
      assert.match(await page.locator('main .tags').innerText(), /Skärgård/);
      await page.locator('main pre').filter({ hasText: 'indented example' }).waitFor({ timeout: 5000 });
      assert.equal((await page.locator('main .article-description').innerText()).trim(), 'Notes from the archipelago');
      for (const alt of ['Example illustration', 'In the body']) {
        const img = page.getByAltText(alt, { exact: true });
        await img.scrollIntoViewIfNeeded({ timeout: 5000 });
        assert.equal(await img.getAttribute('src'), `${base}uploads/example.png`);
        assert.ok(await img.evaluate(async el => { await el.decode(); return el.naturalWidth > 0; }));
      }
      assert.ok(await page.getByRole('navigation', { name: 'Related posts' }).getByText(/Testing Netlify/).count());

      assert.equal(await page.evaluate(xml => !!new DOMParser().parseFromString(xml, 'application/xml').querySelector('parsererror'), sitemap), false);
      const hydrated = () => page.waitForFunction(() => document.querySelector('#__nuxt')?.__vue_app__?.$nuxt?.isHydrating === false);
      const blogPage = async number => {
        const name = number === 2 ? 'Local test' : 'RSS link check';
        await page.locator('.blogpost h2').getByText(name, { exact: true }).waitFor({ timeout: 10000 });
        assert.equal(await page.locator('.blog-pagination span').innerText(), `Page ${number}`);
        const destinations = await page.locator('.blogpost h2 a, .blogpost a.read')
          .evaluateAll(links => links.map(link => [link.getAttribute('href'), link.target]));
        const expected = number === 2
          ? [[base + 'blog/netlify-functions', ''], [base + 'blog/local-test', '']]
          : [[base + 'blog/rss-check', ''], [externalPost, '_blank']];
        assert.deepEqual(destinations, expected.flatMap(pair => [pair, pair]));
        assert.deepEqual(hydrationErrors, []);
      };
      await page.goto(`${local}${base}blog?page=2`);
      await hydrated();
      await blogPage(2);
      await page.reload();
      await hydrated();
      await blogPage(2);
      await page.getByRole('button', { name: 'Newer posts' }).click();
      await blogPage(1);
      await page.goBack();
      await blogPage(2);
      await page.goForward();
      await blogPage(1);

      await page.goto(`${local}${base}blog/rss-check`);
      await hydrated();
      const subscribe = page.getByRole('link', { name: 'Subscribe' });
      assert.equal(await subscribe.getAttribute('href'), `${base}blog/rss.xml?source=article#latest`);
      const [rssResponse] = await Promise.all([
        page.waitForResponse(r => r.request().isNavigationRequest() && r.url().includes('/blog/rss.xml'), { timeout: 10000 }),
        subscribe.click(),
      ]);
      assert.equal(rssResponse.status(), 200);
      assert.match(rssResponse.headers()['content-type'], /application\/(?:rss\+)?xml|text\/xml/);
      assert.match(await rssResponse.text(), /RSS link check/);

      await page.goto(`${local}${base}projects`);
      await hydrated();
      const filters = page.getByRole('group', { name: 'Filter projects by category' });
      const allCategory = filters.getByRole('button', { name: 'all (1)', exact: true });
      assert.equal(await allCategory.getAttribute('aria-pressed'), 'false');
      await allCategory.click();
      await page.waitForFunction(() => document.querySelectorAll('.project').length === 1);
      assert.equal(await filters.locator('button[aria-pressed=true]').count(), 1);
      await page.getByRole('link', { name: /Ask me about Aurora/ }).waitFor({ timeout: 5000 });
      console.log(`Verified generated ${base} HTML, decoded media, related links, pagination, RSS navigation, project filters/contact, canonical, feed, sitemap and SQL dumps`);
    } finally { await page.close(); server.close(); }
  }
}
