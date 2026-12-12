import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeList } from './search.ts';

test('lists each project search index once, in order', () => {
  assert.equal(mergeList([
    { searchIndex: 'https://example.com/a/pagefind/' },
    {},
    { searchIndex: 'https://example.com/b/pagefind/' },
    { searchIndex: 'https://example.com/a/pagefind/' },
  ]), 'https://example.com/a/pagefind/ https://example.com/b/pagefind/');
});

test('is undefined when no project has a search index', () => {
  assert.equal(mergeList([]), undefined);
  assert.equal(mergeList([{}, {}]), undefined);
});
