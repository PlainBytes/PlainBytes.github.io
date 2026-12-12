import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findSearchIndex, searchIndexCandidates } from './search-index.ts';

const origin = 'https://plainbytes.github.io';

/** A fetch that answers from a map of URL -> body (string) or Error; anything else is 404. */
function stubFetch(answers: Record<string, string | Error>) {
  const calls: string[] = [];
  const fetchImpl = (async (input: string | URL) => {
    const url = String(input);
    calls.push(url);
    const a = answers[url];
    if (a instanceof Error) throw a;
    return a === undefined ? new Response('Not found', { status: 404 }) : new Response(a, { status: 200 });
  }) as typeof fetch;
  return { calls, fetchImpl };
}

/** pagefind-entry.json under a site directory. */
const entry = (dir: string) => `${dir}pagefind/pagefind-entry.json`;
const ok = '{"version":"1.6.0","languages":{}}';

test('candidates walk up from the URL directory and stop before the root', () => {
  assert.deepEqual(searchIndexCandidates(`${origin}/PlainBytes.Ui/components/`, origin), [
    `${origin}/PlainBytes.Ui/components/pagefind/`,
    `${origin}/PlainBytes.Ui/pagefind/`,
  ]);
  assert.deepEqual(searchIndexCandidates(`${origin}/PlainBytes.Ui/components/index.html?x=1#y`, origin), [
    `${origin}/PlainBytes.Ui/components/pagefind/`,
    `${origin}/PlainBytes.Ui/pagefind/`,
  ]);
  assert.deepEqual(searchIndexCandidates(`${origin}/PlainBytes.Ui`, origin), []);
  assert.deepEqual(searchIndexCandidates(`${origin}/`, origin), []);
});

test('found at the site URL directory', async () => {
  const { calls, fetchImpl } = stubFetch({ [entry(`${origin}/Lib/`)]: ok });
  assert.equal(await findSearchIndex('o/lib', `${origin}/Lib/`, { origin, fetch: fetchImpl }), `${origin}/Lib/pagefind/`);
  assert.deepEqual(calls, [`${origin}/Lib/pagefind/pagefind-entry.json`]);
});

test('found at a parent path', async () => {
  const { calls, fetchImpl } = stubFetch({ [entry(`${origin}/PlainBytes.Ui/`)]: ok });
  assert.equal(await findSearchIndex('o/ui', `${origin}/PlainBytes.Ui/components/`, { origin, fetch: fetchImpl }), `${origin}/PlainBytes.Ui/pagefind/`);
  assert.deepEqual(calls, [entry(`${origin}/PlainBytes.Ui/components/`), entry(`${origin}/PlainBytes.Ui/`)]);
});

test('404 everywhere gives none, without a warning, and never probes the root', async () => {
  const warnings: string[] = [];
  const { calls, fetchImpl } = stubFetch({ [entry(`${origin}/`)]: ok });
  assert.equal(await findSearchIndex('o/ui', `${origin}/A/B/`, { origin, fetch: fetchImpl, warn: (m) => warnings.push(m) }), null);
  assert.deepEqual(calls, [entry(`${origin}/A/B/`), entry(`${origin}/A/`)]);
  assert.ok(!calls.includes(`${origin}/pagefind/pagefind-entry.json`));
  assert.deepEqual(warnings, []);
});

test('other origin is not probed', async () => {
  const { calls, fetchImpl } = stubFetch({});
  assert.equal(await findSearchIndex('o/x', 'https://example.com/x/', { origin, fetch: fetchImpl }), null);
  assert.deepEqual(calls, []);
});

test('network error warns with the project and gives none', async () => {
  const warnings: string[] = [];
  const { fetchImpl } = stubFetch({ [entry(`${origin}/Lib/`)]: new TypeError('fetch failed') });
  assert.equal(await findSearchIndex('o/lib', `${origin}/Lib/`, { origin, fetch: fetchImpl, warn: (m) => warnings.push(m) }), null);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /o\/lib/);
});

test('timeout warns and gives none', async () => {
  const warnings: string[] = [];
  const hang = ((_: string, init?: RequestInit) => new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(init.signal!.reason));
  })) as typeof fetch;
  assert.equal(await findSearchIndex('o/lib', `${origin}/Lib/`, { origin, fetch: hang, timeoutMs: 10, warn: (m) => warnings.push(m) }), null);
  assert.equal(warnings.length, 1);
});

test('invalid JSON is not an index', async () => {
  const { fetchImpl } = stubFetch({ [entry(`${origin}/A/B/`)]: '<html>not json</html>', [entry(`${origin}/A/`)]: ok });
  assert.equal(await findSearchIndex('o/a', `${origin}/A/B/`, { origin, fetch: fetchImpl }), `${origin}/A/pagefind/`);
  const only = stubFetch({ [entry(`${origin}/A/`)]: 'nope' });
  assert.equal(await findSearchIndex('o/a', `${origin}/A/`, { origin, fetch: only.fetchImpl }), null);
});
