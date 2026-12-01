import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderMarkdown, stripReadmeHeader, type LinkContext } from './markdown.ts';

const docRoutes = new Map([
  ['docs/index.md', 'demo/docs/'],
  ['docs/getting-started.md', 'demo/docs/getting-started/'],
  ['docs/guides/advanced.md', 'demo/docs/guides/advanced/'],
]);
const ctx = (over: Partial<LinkContext> = {}): LinkContext => ({
  repo: 'PlainBytes/demo', tag: 'v2.0.0', slug: 'demo', sourcePath: 'README.md', docRoutes, base: '/', ...over,
});

test('rewrites listed doc link keeping fragment', async () => {
  const { html } = await renderMarkdown('[i](docs/getting-started.md#install)', ctx());
  assert.match(html, /href="\/demo\/docs\/getting-started\/#install"/);
});

test('resolves ../ against file dir', async () => {
  const { html } = await renderMarkdown('[x](../index.md)', ctx({ sourcePath: 'docs/guides/advanced.md' }));
  assert.match(html, /href="\/demo\/docs\/"/);
});

test('unlisted markdown goes to GitHub', async () => {
  const { html } = await renderMarkdown('[n](internal.md)', ctx({ sourcePath: 'docs/getting-started.md' }));
  assert.match(html, /href="https:\/\/github\.com\/PlainBytes\/demo\/blob\/v2\.0\.0\/docs\/internal\.md"/);
});

test('pins GitHub links to tag verbatim', async () => {
  const { html } = await renderMarkdown('[l](LICENSE)', ctx({ tag: '1.2.0' }));
  assert.match(html, /href="https:\/\/github\.com\/PlainBytes\/demo\/blob\/1\.2\.0\/LICENSE"/);
});

test('link escaping the repo root goes to the repo root on GitHub', async () => {
  const { html } = await renderMarkdown('[l](../LICENSE)', ctx());
  assert.match(html, /href="https:\/\/github\.com\/PlainBytes\/demo\/blob\/v2\.0\.0\/LICENSE"/);
});

test('leaves absolute and anchor links alone', async () => {
  const md = '[a](https://example.com) [b](mailto:a@b.c) ![c](//cdn.x/y.png) [d](#usage)';
  const { html, images } = await renderMarkdown(md, ctx());
  for (const h of ['href="https://example.com"', 'href="mailto:a@b.c"', 'src="//cdn.x/y.png"', 'href="#usage"']) assert.ok(html.includes(h), h);
  assert.deepEqual(images, []);
});

test('rewrites picture srcset and collects images', async () => {
  const md = readFileSync(new URL('../fixtures/demo/files/v2.0.0/README.md', import.meta.url), 'utf8');
  const { html, images } = await renderMarkdown(md, ctx());
  assert.match(html, /srcset="\/_projects\/demo\/docs\/img\/shot-dark\.png"/);
  assert.match(html, /src="\/_projects\/demo\/docs\/img\/shot-light\.png"/);
  assert.match(html, /<picture>/);
  assert.deepEqual([...images].sort(), ['docs/img/shot-dark.png', 'docs/img/shot-light.png']);
});

test('srcset keeps descriptors', async () => {
  const { html } = await renderMarkdown('<img src="a.png" srcset="a.png 1x, a@2x.png 2x">', ctx());
  assert.match(html, /srcset="\/_projects\/demo\/a\.png 1x, \/_projects\/demo\/a@2x\.png 2x"/);
});

test('images listed once', async () => {
  const { images } = await renderMarkdown('![a](x.png) ![b](./x.png)', ctx());
  assert.deepEqual(images, ['x.png']);
});

test('respects base', async () => {
  const { html } = await renderMarkdown('[i](docs/getting-started.md) ![s](docs/img/shot-light.png)', ctx({ base: '/preview/' }));
  assert.match(html, /href="\/preview\/demo\/docs\/getting-started\/"/);
  assert.match(html, /src="\/preview\/_projects\/demo\/docs\/img\/shot-light\.png"/);
});

test('highlights code', async () => {
  const { html } = await renderMarkdown('```ts\nconst a = 1;\n```', ctx());
  assert.match(html, /class="shiki/);
});

test('renders GFM tables', async () => {
  const { html } = await renderMarkdown('| a | b |\n|---|---|\n| 1 | 2 |', ctx());
  assert.match(html, /<table>/);
});

test('stripReadmeHeader drops title and badges', () => {
  assert.equal(stripReadmeHeader('# Demo\n\n[![a](b)](c) [![d](e)](f)\n![g](h)\n\nText\n'), 'Text\n');
  assert.equal(stripReadmeHeader('Intro\n\n# Later\n'), 'Intro\n\n# Later\n');
  assert.equal(stripReadmeHeader('# Demo\n\nText with ![inline](x) image\n'), 'Text with ![inline](x) image\n');
});

test('headings get ids so fragment links work', async () => {
  const { html } = await renderMarkdown('## Install\n\n### Quick start', ctx());
  assert.match(html, /<h2 id="install">/);
  assert.match(html, /<h3 id="quick-start">/);
});

test('strips scripts and event handlers from raw HTML', async () => {
  const md = '* Fix <img src=x onerror="alert(1)"> thing\n\n<script>alert(2)</script>\n\n<a href="javascript:alert(3)">x</a>';
  const { html } = await renderMarkdown(md, ctx());
  assert.ok(!/onerror|<script|javascript:/i.test(html), html);
});

test('sanitising keeps picture, srcset and code highlighting', async () => {
  const md = '<picture><source media="(prefers-color-scheme: dark)" srcset="d.png"><img alt="s" src="l.png" width="320"></picture>\n\n```ts\nconst a = 1;\n```';
  const { html } = await renderMarkdown(md, ctx());
  assert.match(html, /<picture><source media="\(prefers-color-scheme: dark\)" srcset="\/_projects\/demo\/d\.png">/);
  assert.match(html, /<img alt="s" src="\/_projects\/demo\/l\.png" width="320">/);
  assert.match(html, /class="shiki[^"]*"/);
  assert.match(html, /style="[^"]*--shiki-light/);
});
