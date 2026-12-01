import { test } from 'node:test';
import assert from 'node:assert/strict';
import { url } from './url.ts';

test('joins base and path', () => {
  assert.equal(url('whip-hand/', '/'), '/whip-hand/');
  assert.equal(url('/whip-hand/changelog/', '/preview/'), '/preview/whip-hand/changelog/');
  assert.equal(url('', '/preview/'), '/preview/');
  assert.equal(url('_projects/x/a.png', '/preview'), '/preview/_projects/x/a.png');
});
