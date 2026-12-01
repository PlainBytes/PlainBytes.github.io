import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GitHubSource, FixtureSource } from './source.ts';

type Call = { url: string; headers: Record<string, string> };

function stubFetch(responses: Array<{ status?: number; body?: unknown; link?: string }>) {
  const calls: Call[] = [];
  const fetchImpl = (async (input: string | URL, init?: RequestInit) => {
    calls.push({ url: String(input), headers: (init?.headers ?? {}) as Record<string, string> });
    const r = responses.shift() ?? { status: 500 };
    const headers = new Headers(r.link ? { link: r.link } : {});
    const body = typeof r.body === 'string' ? r.body : JSON.stringify(r.body ?? null);
    return new Response(body, { status: r.status ?? 200, headers });
  }) as typeof fetch;
  return { calls, fetchImpl };
}

const rel = (tag: string) => ({ tag_name: tag, name: tag, body: '', published_at: '2026-01-01T00:00:00Z', html_url: 'x', draft: false, prerelease: false });

test('follows Link pagination', async () => {
  const { calls, fetchImpl } = stubFetch([
    { body: [rel('v2')], link: '<https://api.github.com/repos/o/r/releases?per_page=100&page=2>; rel="next", <https://api.github.com/repos/o/r/releases?per_page=100&page=2>; rel="last"' },
    { body: [rel('v1')] },
  ]);
  const s = new GitHubSource({ fetch: fetchImpl });
  const out = await s.releases('o/r');
  assert.deepEqual(out.map((r) => r.tag_name), ['v2', 'v1']);
  assert.equal(calls.length, 2);
  assert.match(calls[0].url, /\/repos\/o\/r\/releases\?per_page=100$/);
  assert.match(calls[1].url, /page=2/);
});

test('sends bearer token when given', async () => {
  const { calls, fetchImpl } = stubFetch([{ body: { default_branch: 'main' } }]);
  await new GitHubSource({ token: 'abc', fetch: fetchImpl }).defaultBranch('o/r');
  assert.equal(calls[0].headers.Authorization, 'Bearer abc');
});

test('no auth header without token', async () => {
  const { calls, fetchImpl } = stubFetch([{ body: { default_branch: 'main' } }]);
  assert.equal(await new GitHubSource({ fetch: fetchImpl }).defaultBranch('o/r'), 'main');
  assert.equal(calls[0].headers.Authorization, undefined);
});

test('file reads raw content at ref', async () => {
  const { calls, fetchImpl } = stubFetch([{ body: 'hello' }]);
  const buf = await new GitHubSource({ fetch: fetchImpl }).file('o/r', 'docs/a b.md', 'v1.0.0');
  assert.equal(buf?.toString(), 'hello');
  assert.equal(calls[0].url, 'https://api.github.com/repos/o/r/contents/docs/a%20b.md?ref=v1.0.0');
  assert.equal(calls[0].headers.Accept, 'application/vnd.github.raw');
});

test('404 file returns null', async () => {
  const { fetchImpl } = stubFetch([{ status: 404, body: { message: 'Not Found' } }]);
  assert.equal(await new GitHubSource({ fetch: fetchImpl }).file('o/r', 'x.md', 'v1'), null);
});

test('non-OK status throws with repo and path', async () => {
  const { fetchImpl } = stubFetch([{ status: 403, body: { message: 'rate limit' } }]);
  await assert.rejects(new GitHubSource({ fetch: fetchImpl }).file('o/r', 'README.md', 'v1'),
    (e: Error) => e.message.includes('403') && e.message.includes('o/r') && e.message.includes('README.md'));
});

test('FixtureSource reads releases and files', async () => {
  const s = new FixtureSource(new URL('../fixtures', import.meta.url).pathname);
  const rels = await s.releases('PlainBytes/demo');
  assert.equal(rels[0].tag_name, 'v3.0.0-draft');
  assert.equal(await s.defaultBranch('PlainBytes/demo'), 'main');
  assert.match((await s.file('PlainBytes/demo', 'plainbytes.yml', 'v2.0.0'))!.toString(), /name: Demo/);
  assert.equal(await s.file('PlainBytes/demo', 'nope.md', 'v2.0.0'), null);
});
