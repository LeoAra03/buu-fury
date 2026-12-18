import test from 'node:test';
import assert from 'node:assert/strict';
import { runFuzz } from '../tools/fuzz.mjs';

test('tools/fuzz.mjs runs deterministic property checks for BPS, tile and byte-search round trips', () => {
  const first = runFuzz({ seed: 0x1234abcd, cases: 32 });
  const second = runFuzz({ seed: 0x1234abcd, cases: 32 });
  assert.deepEqual(first, second);
  assert.equal(first.bpsCases, 32);
  assert.equal(first.tileCases, 32);
  assert.equal(first.searchCases, 32);
});

test('tools/fuzz.mjs rejects unreasonable case counts', () => {
  assert.throws(() => runFuzz({ cases: 0 }), /1\.\.10000/);
  assert.throws(() => runFuzz({ cases: 10001 }), /1\.\.10000/);
});
