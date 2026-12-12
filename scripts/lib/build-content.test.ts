import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildAll, buildProjectContent, type ProjectSummary } from './build-content.ts';
import { FixtureSource, type Source } from './source.ts';
import type { ProjectEntry } from './manifest.ts';

const fixtures = new URL('../fixtures', import.meta.url).pathname;
const source = new FixtureSource(fixtures);
const demo: ProjectEntry = { repo: 'PlainBytes/demo', slug: 'demo' };
const plain: ProjectEntry = {
  repo: 'PlainBytes/plain', slug: 'plain',
  fallback: { name: 'Plain', summary: 'Fallback summary.', language: 'C#' },
};
const dirs = () => {
  const root = mkdtempSync(join(tmpdir(), 'pb-content-'));
  return { outDir: join(root, '.content'), publicDir: join(root, 'public'), base: '/' };
};

/** Same fixtures, but with one file replaced. */
function withFile(path: string, text: string): Source {
  return {
    releases: (r) => source.releases(r),
    defaultBranch: (r) => source.defaultBranch(r),
    file: async (r, p, ref) => (p === path ? Buffer.from(text) : source.file(r, p, ref)),
  };
}

test('writes project.json with latest v2.0.0 and two releases', async () => {
  const opts = dirs();
  const p = await buildProjectContent(demo, source, opts);
  assert.equal(p.latest.tag, 'v2.0.0');
  assert.deepEqual(p.releases.map((r) => r.tag), ['v2.0.0', 'v1.0.0']);
  assert.equal(p.fromFallback, false);
  assert.equal(p.manifest.name, 'Demo');
  assert.equal(p.defaultBranch, 'main');
  const onDisk = JSON.parse(readFileSync(join(opts.outDir, 'demo', 'project.json'), 'utf8'));
  assert.equal(onDisk.latest.tag, 'v2.0.0');
  const readme = readFileSync(join(opts.outDir, 'demo', 'readme.html'), 'utf8');
  assert.ok(!readme.includes('<h1>Demo</h1>'), 'title stripped');
  assert.ok(!readme.includes('badge.svg'), 'badges stripped');
  assert.match(readme, /href="\/demo\/docs\/getting-started\/#install"/);
});

test('latest is the newest by published date, whatever the API order', async () => {
  const shuffled: Source = { ...source, releases: async (r) => (await source.releases(r)).slice().reverse(),
    defaultBranch: (r) => source.defaultBranch(r), file: (r, p, ref) => source.file(r, p, ref) };
  const p = await buildProjectContent(demo, shuffled, dirs());
  assert.equal(p.latest.tag, 'v2.0.0');
  assert.deepEqual(p.releases.map((r) => r.tag), ['v2.0.0', 'v1.0.0']);
});

test('docs pages in manifest order with titles', async () => {
  const opts = dirs();
  const p = await buildProjectContent(demo, source, opts);
  assert.deepEqual(p.docs.map((d) => d.path), ['', 'getting-started', 'guides/advanced']);
  assert.deepEqual(p.docs.map((d) => d.title), ['Demo', 'Getting started', 'Advanced use']);
  assert.equal(p.docs[1].editUrl, 'https://github.com/PlainBytes/demo/edit/main/docs/getting-started.md');
  assert.ok(existsSync(join(opts.outDir, 'demo', 'docs', 'index.html')));
  assert.ok(existsSync(join(opts.outDir, 'demo', 'docs', 'guides', 'advanced.html')));
  const gs = readFileSync(join(opts.outDir, 'demo', 'docs', 'getting-started.html'), 'utf8');
  assert.match(gs, /href="https:\/\/github\.com\/PlainBytes\/demo\/blob\/v2\.0\.0\/docs\/internal\.md"/);
});

test('copies referenced images and mark', async () => {
  const opts = dirs();
  const p = await buildProjectContent(demo, source, opts);
  for (const f of ['docs/img/shot-light.png', 'docs/img/shot-dark.png', 'assets/mark.png']) {
    assert.ok(existsSync(join(opts.publicDir, '_projects', 'demo', f)), f);
  }
  assert.equal(p.markUrl, '_projects/demo/assets/mark.png');
});

test('falls back when manifest missing', async () => {
  const p = await buildProjectContent(plain, source, dirs());
  assert.equal(p.fromFallback, true);
  assert.equal(p.manifest.name, 'Plain');
  assert.deepEqual(p.docs, []);
  assert.equal(p.latest.tag, '0.1.0');
  assert.equal(p.markUrl, null);
});

test('site: mark points into public', async () => {
  const entry = { ...plain, fallback: { ...plain.fallback!, mark: 'site:marks/plain.png' } };
  const p = await buildProjectContent(entry, source, dirs());
  assert.equal(p.markUrl, 'marks/plain.png');
});

test('listed docs page missing fails with path', async () => {
  const yml = 'name: Demo\nsummary: S\ndocs:\n  - docs/index.md\n  - docs/nope.md\n';
  await assert.rejects(buildProjectContent(demo, withFile('plainbytes.yml', yml), dirs()),
    (e: Error) => e.message.includes('docs/nope.md') && e.message.includes('v2.0.0') && e.message.includes('PlainBytes/demo'));
});

test('missing image fails with path', async () => {
  await assert.rejects(buildProjectContent(demo, withFile('docs/index.md', '# Demo\n\n![x](img/missing.png)\n'), dirs()),
    (e: Error) => e.message.includes('docs/img/missing.png') && e.message.includes('v2.0.0'));
});

test('no manifest and no fallback fails', async () => {
  await assert.rejects(buildProjectContent({ repo: 'PlainBytes/plain', slug: 'plain' }, source, dirs()),
    /PlainBytes\/plain@0\.1\.0: no plainbytes\.yml and no fallback/);
});

test('project with no published releases fails', async () => {
  const s: Source = { ...withFile('x', ''), releases: async () => [] };
  await assert.rejects(buildProjectContent(demo, s, dirs()), /PlainBytes\/demo: no published releases/);
});

test('buildAll writes projects.json in order', async () => {
  const opts = dirs();
  await buildAll([demo, plain], source, opts);
  const list = JSON.parse(readFileSync(join(opts.outDir, 'projects.json'), 'utf8')) as ProjectSummary[];
  assert.deepEqual(list.map((p) => [p.slug, p.hasDocs]), [['demo', true], ['plain', false]]);
});

test('docs pages that map to the same page fail', async () => {
  const yml = 'name: Demo\nsummary: S\ndocs:\n  - docs/getting-started.md\n  - docs/index.md\n';
  await assert.rejects(buildProjectContent(demo, withFile('plainbytes.yml', yml), dirs()), /docs\/index\.md.*(same page|reserved)/);
  const dup = 'name: Demo\nsummary: S\ndocs:\n  - docs/index.md\n  - docs/getting-started.md\n  - getting-started.md\n';
  await assert.rejects(buildProjectContent(demo, withFile('plainbytes.yml', dup), dirs()), /getting-started\.md.*same page/);
});

test('site link comes from the manifest, projects.yml overrides it', async () => {
  assert.deepEqual((await buildProjectContent(demo, source, dirs())).site, { url: 'https://example.com/demo/', label: 'Playground' });
  const logs: string[] = [];
  const over = await buildProjectContent({ ...demo, site: 'https://example.com/other/' }, source, { ...dirs(), log: (m) => logs.push(m) });
  assert.deepEqual(over.site, { url: 'https://example.com/other/', label: 'Website' });
  assert.ok(!logs.some((m) => m.includes('site in projects.yml')));
  await buildProjectContent({ ...demo, site: { url: 'https://example.com/demo/', label: 'Playground' } }, source, { ...dirs(), log: (m) => logs.push(m) });
  assert.ok(logs.some((m) => m.includes('site in projects.yml can be removed')));
});

test('no site link without one, override works with a fallback', async () => {
  assert.equal((await buildProjectContent(plain, source, dirs())).site, null);
  assert.deepEqual((await buildProjectContent({ ...plain, site: 'https://example.com/p/' }, source, dirs())).site, { url: 'https://example.com/p/', label: 'Website' });
});

test('buildAll records the search index of projects with a site', async () => {
  const opts = dirs();
  const asked: string[] = [];
  await buildAll([demo, plain], source, {
    ...opts,
    findSearchIndex: async (project, siteUrl) => {
      asked.push(`${project} ${siteUrl}`);
      return 'https://example.com/demo/pagefind/';
    },
  });
  assert.deepEqual(asked, ['PlainBytes/demo https://example.com/demo/']);
  const list = JSON.parse(readFileSync(join(opts.outDir, 'projects.json'), 'utf8')) as ProjectSummary[];
  assert.deepEqual(list.map((p) => [p.slug, p.searchIndex]), [['demo', 'https://example.com/demo/pagefind/'], ['plain', undefined]]);
});
