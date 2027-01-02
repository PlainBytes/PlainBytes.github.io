import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseManifest, parseProjectsFile, packageUrl, resolveSite } from './manifest.ts';

test('parses minimal manifest', () => {
  const m = parseManifest('name: Demo\nsummary: A demo.\n', 'demo@v1');
  assert.deepEqual(m, { name: 'Demo', summary: 'A demo.' });
});

test('rejects unknown key', () => {
  assert.throws(() => parseManifest('name: D\nsummary: S\ndocz: []\n', 'PlainBytes/demo@v1'),
    (e: Error) => e.message.startsWith('PlainBytes/demo@v1') && e.message.includes('docz'));
});

test('rejects missing summary', () => {
  assert.throws(() => parseManifest('name: D\n', 'x'), /summary/);
});

test('docs accepts strings and objects', () => {
  const m = parseManifest('name: D\nsummary: S\ndocs:\n  - docs/index.md\n  - path: docs/a.md\n    title: A\n', 'x');
  assert.deepEqual(m.docs, ['docs/index.md', { path: 'docs/a.md', title: 'A' }]);
});

test('default slug', () => {
  const e = parseProjectsFile('- repo: PlainBytes/whip-hand\n- repo: PlainBytes/PlainBytes.Mediation\n- repo: PlainBytes/PlainBytes.System.Extensions\n');
  assert.deepEqual(e.map((x) => x.slug), ['whip-hand', 'mediation', 'system-extensions']);
});

test('duplicate slug throws', () => {
  assert.throws(() => parseProjectsFile('- repo: A/x\n- repo: B/x\n'), /duplicate slug/i);
});

test('packageUrl nuget and npm', () => {
  assert.equal(packageUrl({ registry: 'nuget', id: 'PlainBytes.System.Extensions' }), 'https://www.nuget.org/packages/PlainBytes.System.Extensions');
  assert.equal(packageUrl({ registry: 'npm', id: '@plainbytes/x' }), 'https://www.npmjs.com/package/@plainbytes/x');
  assert.equal(packageUrl(undefined), null);
});

test('projects.yml parses', () => {
  const e = parseProjectsFile(readFileSync(new URL('../../projects.yml', import.meta.url), 'utf8'));
  assert.deepEqual(e.map((x) => x.slug), ['whip-hand', 'mediation', 'system-extensions', 'marketplace', 'ui', 'litedb']);
  assert.ok(e.filter((x) => !['marketplace', 'ui', 'litedb'].includes(x.slug)).every((x) => x.fallback), 'projects without a released manifest need a fallback');
});

test('rejects paths that escape the repo', () => {
  for (const bad of ['../secrets.md', 'docs/../../x.md', '/etc/passwd', 'docs\\x.md']) {
    assert.throws(() => parseManifest(`name: D\nsummary: S\ndocs:\n  - "${bad.replace(/\\/g, '\\\\')}"\n`, 'x'), /path/i, bad);
    assert.throws(() => parseManifest(`name: D\nsummary: S\nmark: "${bad.replace(/\\/g, '\\\\')}"\n`, 'x'), /path/i, bad);
  }
  assert.throws(() => parseManifest('name: D\nsummary: S\ndocs:\n  - path: ../x.md\n', 'x'), /path/i);
});

test('docs pages must be markdown', () => {
  assert.throws(() => parseManifest('name: D\nsummary: S\ndocs:\n  - docs/a.txt\n', 'x'), /\.md/);
});

test('site: mark is allowed only as a plain public path', () => {
  assert.equal(parseManifest('name: D\nsummary: S\nmark: site:marks/x.png\n', 'x').mark, 'site:marks/x.png');
  assert.throws(() => parseManifest('name: D\nsummary: S\nmark: site:../x.png\n', 'x'), /path/i);
});

test('site accepts a URL or { url, label }', () => {
  assert.equal(parseManifest('name: D\nsummary: S\nsite: https://example.com/d/\n', 'x').site, 'https://example.com/d/');
  assert.deepEqual(parseManifest('name: D\nsummary: S\nsite: { url: "https://example.com/", label: Catalogue }\n', 'x').site,
    { url: 'https://example.com/', label: 'Catalogue' });
});

test('site must be https and has no unknown keys', () => {
  for (const bad of ['http://example.com/', '/PlainBytes.Ui/', 'javascript:alert(1)', 'example.com']) {
    assert.throws(() => parseManifest(`name: D\nsummary: S\nsite: "${bad}"\n`, 'x'), /site.*https/, bad);
  }
  assert.throws(() => parseManifest('name: D\nsummary: S\nsite: { url: "https://example.com/", text: X }\n', 'x'), /text/);
});

test('resolveSite defaults the label to Website', () => {
  assert.deepEqual(resolveSite('https://example.com/'), { url: 'https://example.com/', label: 'Website' });
  assert.deepEqual(resolveSite({ url: 'https://example.com/' }), { url: 'https://example.com/', label: 'Website' });
  assert.deepEqual(resolveSite({ url: 'https://example.com/', label: 'Catalogue' }), { url: 'https://example.com/', label: 'Catalogue' });
  assert.equal(resolveSite(undefined), null);
});

test('projects.yml entries can set site', () => {
  const [e] = parseProjectsFile('- repo: A/x\n  site: https://example.com/x/\n');
  assert.equal(e.site, 'https://example.com/x/');
  assert.throws(() => parseProjectsFile('- repo: A/x\n  site: http://example.com/\n'), /site/);
});
