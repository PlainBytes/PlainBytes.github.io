import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tidyReleaseNotes, compareUrl, formatDate, toReleases } from './releases.ts';
import type { RawRelease } from './source.ts';

const WHIP_HAND_V0_11_0 = `## What's Changed
* Fix remote-access parity scenario race by @arpadbarta in https://github.com/PlainBytes/whip-hand/pull/75
* Generate the README screenshots with npm run screenshots by @arpadbarta in https://github.com/PlainBytes/whip-hand/pull/76
* Version/0.11.0 by @arpadbarta in https://github.com/PlainBytes/whip-hand/pull/77
* Feature/mobile UI by @arpadbarta in https://github.com/PlainBytes/whip-hand/pull/78
* Keep a pasted image's stash until its run ends by @arpadbarta in https://github.com/PlainBytes/whip-hand/pull/79
* Feature/mobile interactive terminal by @arpadbarta in https://github.com/PlainBytes/whip-hand/pull/80
* Launch the editor through core's Windows-aware launch planner by @arpadbarta in https://github.com/PlainBytes/whip-hand/pull/81


**Full Changelog**: https://github.com/PlainBytes/whip-hand/compare/v0.10.0...v0.11.0`;

test('strips auto boilerplate', () => {
  const out = tidyReleaseNotes(WHIP_HAND_V0_11_0, 'PlainBytes/whip-hand');
  assert.ok(!out.includes("What's Changed"));
  assert.ok(!out.includes('Full Changelog'));
  assert.ok(!out.includes('@arpadbarta'));
  assert.ok(out.includes('* Feature/mobile UI ([#78](https://github.com/PlainBytes/whip-hand/pull/78))'), out);
});

test('removes new contributors section', () => {
  const body = '## What\'s Changed\n* A by @x in https://github.com/o/r/pull/1\n\n## New Contributors\n* @x made their first contribution in https://github.com/o/r/pull/1\n\n**Full Changelog**: https://github.com/o/r/compare/a...b';
  const out = tidyReleaseNotes(body, 'o/r');
  assert.ok(!out.includes('New Contributors') && !out.includes('first contribution'), out);
  assert.ok(out.includes('* A ([#1](https://github.com/o/r/pull/1))'));
});

test('keeps hand-written notes as they are', () => {
  assert.equal(tidyReleaseNotes('Adds `IndexOf` for spans.\n', 'o/r'), 'Adds `IndexOf` for spans.');
});

test('empty body', () => {
  assert.equal(tidyReleaseNotes(null, 'x/y'), '');
  assert.equal(tidyReleaseNotes('**Full Changelog**: https://github.com/x/y/compare/1.2.0...1.2.1', 'x/y'), '');
  assert.equal(tidyReleaseNotes('  \n', 'x/y'), '');
});

test('compare link uses previous tag verbatim', () => {
  assert.equal(compareUrl('PlainBytes/PlainBytes.System.Extensions', '1.2.0', '1.2.1'), 'https://github.com/PlainBytes/PlainBytes.System.Extensions/compare/1.2.0...1.2.1');
  assert.equal(compareUrl('o/r', null, 'v1.0.0'), null);
});

test('formatDate', () => {
  assert.equal(formatDate('2026-11-26T06:00:12Z'), '26 Nov 2026');
  assert.equal(formatDate('2026-12-31T23:59:59Z'), '31 Dec 2026');
});

const raw = (tag: string, extra: Partial<RawRelease> = {}): RawRelease => ({
  tag_name: tag, name: tag, body: `Notes for ${tag}`, published_at: '2026-01-01T00:00:00Z', html_url: `https://github.com/o/r/releases/tag/${tag}`, draft: false, prerelease: false, ...extra,
});
const render = async (md: string) => `<p>${md}</p>`;

test('toReleases skips drafts and prereleases', async () => {
  const out = await toReleases([raw('v3', { draft: true }), raw('v2.1-rc', { prerelease: true }), raw('v2', { name: 'Big one' }), raw('v1', { body: null })], 'o/r', render);
  assert.deepEqual(out.map((r) => r.tag), ['v2', 'v1']);
  assert.equal(out[0].name, 'Big one');
  assert.equal(out[1].name, null);
  assert.equal(out[0].compareUrl, 'https://github.com/o/r/compare/v1...v2');
  assert.equal(out[1].compareUrl, null);
  assert.equal(out[1].html, '<p>No notes for this release.</p>');
  assert.equal(out[0].html, '<p>Notes for v2</p>');
});
