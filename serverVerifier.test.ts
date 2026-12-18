import test from 'node:test';
import assert from 'node:assert/strict';
import { extractVerdictsJson } from './serverVerifier.ts';

test('extractVerdictsJson handles raw JSON, fenced markdown blocks, and surrounding prose', () => {
  const fenced = 'Here is the result:\n```json\n{"verdicts":[{"id":"a","status":"verified"}]}\n```';
  assert.deepEqual(extractVerdictsJson(fenced), [{ id: 'a', status: 'verified' }]);

  const prose = 'Analysis complete: {"verdicts":[{"id":"b","status":"partial"}]} done.';
  assert.deepEqual(extractVerdictsJson(prose), [{ id: 'b', status: 'partial' }]);

  assert.deepEqual(extractVerdictsJson('not json'), []);
});
