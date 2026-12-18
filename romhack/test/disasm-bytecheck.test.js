import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDisassemblyBytes } from '../tools/disasm-bytecheck.mjs';

test('configured disassembly route fails closed when the reference ROM bytes are absent', () => {
  const result = checkDisassemblyBytes();
  assert.equal(result.mode, 'byte-verification');
  assert.equal(result.ok, false);
  assert.ok(result.problems.some((problem) => /no baserom\.gba/.test(problem)), result.problems.join('; '));
  assert.equal(result.byteComparison, 'not performed');
});
