import test from 'node:test';
import assert from 'node:assert/strict';
import { commandsForPlan } from '../tools/verify.mjs';

const root = new URL('../..', import.meta.url).pathname.replace(/\/$/, '');

test('f1c4 route uses the disassembly byte-verification gate, not runtime-only gates', () => {
  const plan = { gates: ['roms:check', 'assert', 'bootcheck:900', 'disassembly:byte-verification'] };
  const commands = commandsForPlan(plan, '/repo/romhack/roms/base.gba', root);
  assert.deepEqual(commands.map((step) => step.name), plan.gates);
  assert.ok(commands.some((step) => step.name === 'disassembly:byte-verification'));
  assert.ok(!commands.some((step) => step.name === 'playthrough' || step.name === 'fuzz'));
});

test('runtime route gates on bootcheck, playthrough, fuzz and art:check', () => {
  const plan = { gates: ['bootcheck:900', 'playthrough', 'fuzz', 'art:check'] };
  const commands = commandsForPlan(plan, '/repo/romhack/roms/base.gba', root);
  assert.deepEqual(commands.map((step) => step.name), plan.gates);
  assert.ok(commands.every((step) => Array.isArray(step.command)));
});
