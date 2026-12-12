// Builds the site from fixtures under a non-root base path and inspects dist/.
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = join(root, 'dist');
const page = (rel: string) => readFileSync(join(dist, rel), 'utf8');

function htmlFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? htmlFiles(join(dir, e.name)) : e.name.endsWith('.html') ? [join(dir, e.name)] : []);
}

before(() => {
  const r = spawnSync('npm', ['run', '-s', 'build:fixtures'], { cwd: root, env: { ...process.env, SITE_BASE: '/preview/' }, encoding: 'utf8' });
  assert.equal(r.status, 0, `build failed:\n${r.stdout}\n${r.stderr}`);
});

test('generates all routes', () => {
  for (const f of ['index.html', '404.html', 'demo/index.html', 'demo/changelog/index.html', 'demo/docs/index.html',
    'demo/docs/getting-started/index.html', 'demo/docs/guides/advanced/index.html', 'plain/index.html', 'plain/changelog/index.html']) {
    assert.ok(existsSync(join(dist, f)), f);
  }
});

test('no root-absolute links under a base path', () => {
  const bad: string[] = [];
  for (const file of htmlFiles(dist)) {
    const html = readFileSync(file, 'utf8');
    for (const m of html.matchAll(/\s(href|src|srcset|data-bundle|data-base-url)="([^"]*)"/g)) {
      const urls = m[1] === 'srcset' ? m[2].split(',').map((s) => s.trim().split(/\s+/)[0]) : [m[2]];
      for (const u of urls) if (u.startsWith('/') && !u.startsWith('//') && !u.startsWith('/preview/')) bad.push(`${file.slice(dist.length)}: ${u}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('unlisted doc not published', () => {
  assert.ok(!existsSync(join(dist, 'demo/docs/internal')));
});

test('changelog marks only the newest as latest', () => {
  const html = page('demo/changelog/index.html');
  assert.equal(html.match(/pb-version__latest/g)?.length, 1);
  const v2 = html.slice(html.indexOf('id="v2.0.0"'), html.indexOf('id="v1.0.0"'));
  assert.match(v2, /pb-version__latest/);
  assert.match(v2, /Bigger and better/);
  assert.match(html.slice(html.indexOf('id="v1.0.0"')), /No notes for this release\./);
  assert.ok(!html.includes('v3.0.0-draft') && !html.includes('v2.1.0-rc.1'));
});

test('overview hides docs button when project has no docs', () => {
  assert.ok(!page('plain/index.html').includes('/docs/'));
  assert.ok(!existsSync(join(dist, 'plain/docs')));
  assert.match(page('demo/index.html'), /href="\/preview\/demo\/docs\/"/);
});

test('docs prev/next follow manifest order', () => {
  const html = page('demo/docs/getting-started/index.html');
  assert.match(html, /rel="prev" href="\/preview\/demo\/docs\/"/);
  assert.match(html, /rel="next" href="\/preview\/demo\/docs\/guides\/advanced\/"/);
  assert.ok(!page('demo/docs/index.html').includes('rel="prev"'));
});

test('overview shows install line and README without its title', () => {
  const html = page('demo/index.html');
  assert.match(html, /npm install @plainbytes\/demo/);
  assert.match(html, /Demo shows every content shape/);
  assert.match(page('plain/index.html'), /dotnet add package PlainBytes\.Plain/);
});

test('landing lists projects in order, with no about section or intro', () => {
  const html = page('index.html');
  assert.ok(html.indexOf('>Demo<') < html.indexOf('>Plain<'));
  assert.doesNotMatch(html, /id="about"|href="[^"]*#about"|hero__intro/);
});

test('project site is linked from the card, the tabs and the overview', () => {
  const demo = page('demo/index.html');
  assert.match(demo, /class="project-tabs[^"]*"[\s\S]*?<a href="https:\/\/example\.com\/demo\/">Playground<\/a>[\s\S]*?<\/nav>/);
  assert.match(demo, /<a class="pb-btn[^"]*"[^>]*href="https:\/\/example\.com\/demo\/"|href="https:\/\/example\.com\/demo\/"[^>]*class="pb-btn/);
  assert.match(page('index.html'), /pb-card__links[\s\S]*?href="https:\/\/example\.com\/demo\/">Playground</);
  assert.doesNotMatch(page('plain/index.html'), /href="https:\/\/example\.com\//);
});

// Loads the built Pagefind browser bundle in node, serving its file: fetches from dist/pagefind/.
async function searchIndex(term: string) {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const u = new URL(input instanceof Request ? input.url : String(input));
    return u.protocol === 'file:' ? new Response(await readFile(u)) : realFetch(input, init);
  };
  try {
    const bundle = pathToFileURL(join(dist, 'pagefind/'));
    const pagefind = await import(new URL('pagefind.js', bundle).href);
    await pagefind.options({ basePath: bundle.href, baseUrl: '/preview/' });
    const search = await pagefind.search(term);
    type Result = { url: string; meta: { title: string }; filters: Record<string, string[]> };
    return await Promise.all(search.results.map((r: { data(): Promise<Result> }) => r.data())) as Result[];
  } finally {
    globalThis.fetch = realFetch;
  }
}

test('pagefind indexes the site into dist/pagefind/', () => {
  const entry = JSON.parse(page('pagefind/pagefind-entry.json'));
  // index, two overviews, two changelogs and three docs pages; not 404.
  assert.equal(entry.languages.en.page_count, 8);
});

test('a fixture docs phrase is found with its project, type and title', async () => {
  const results = await searchIndex('backpressure');
  assert.equal(results.length, 1);
  const [r] = results;
  // Indexed relative to dist/, so the search box's baseUrl adds the base path exactly once.
  assert.equal(r.url, '/preview/demo/docs/guides/advanced/');
  assert.equal(r.meta.title, 'Advanced use');
  assert.deepEqual(r.filters, { project: ['Demo'], type: ['Docs'] });
});

test('404 page and site chrome are not indexed', async () => {
  assert.deepEqual(await searchIndex('exist'), []);
  assert.doesNotMatch(page('404.html'), /data-pagefind-/);
  // Project tabs, overview buttons, card links ("Playground") and changelog links ("Compare with previous").
  for (const chrome of ['playground', 'compare']) assert.deepEqual(await searchIndex(chrome), [], chrome);
  const docs = page('demo/docs/getting-started/index.html');
  assert.equal(docs.match(/data-pagefind-body/g)?.length, 1);
  assert.match(docs, /<article class="prose" data-pagefind-body>/);
});

test('changelog body carries a lower weight', () => {
  assert.match(page('demo/changelog/index.html'), /class="changelog wrap" data-pagefind-body data-pagefind-weight="0.5"/);
});

test('home page is indexed as PlainBytes projects', async () => {
  const home = (await searchIndex('fixture')).find((r) => r.url === '/preview/');
  assert.ok(home);
  assert.deepEqual(home.filters, { project: ['PlainBytes'], type: ['Projects'] });
});

test('every page header has the search box on the base path, with nothing to merge', () => {
  for (const file of htmlFiles(dist)) {
    const html = readFileSync(file, 'utf8');
    const header = html.match(/<header class="pb-header[\s\S]*?<\/header>/)?.[0] ?? '';
    const box = header.match(/<div class="pb-search[^"]*"[^>]*>/)?.[0];
    assert.ok(box, `${file.slice(dist.length)}: no search box`);
    assert.match(box, /\sdata-pb-search[\s>]/);
    assert.match(box, /\sdata-bundle="\/preview\/pagefind\/"/);
    // No fixture project publishes a search index.
    assert.doesNotMatch(box, /data-merge/);
    assert.match(header, /<label class="pb-search__label" for="site-search">Search PlainBytes<\/label>/);
    assert.match(header, /<input class="pb-search__input" id="site-search" type="search" placeholder="Search"/);
  }
});
