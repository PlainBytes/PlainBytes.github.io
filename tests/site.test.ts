// Builds the site from fixtures under a non-root base path and inspects dist/.
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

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
    for (const m of html.matchAll(/\s(href|src|srcset)="([^"]*)"/g)) {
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
