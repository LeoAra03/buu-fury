// El registro de offsets es la única fuente de direcciones. Estos tests
// comprueban que las herramientas que antes tenían literales ahora resuelven
// el mismo valor desde state/offsets.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OFFSETS, ENTRIES, resolve, getEntry, validateOffsets, check,
} from '../tools/offsets.mjs';
import { VM } from '../tools/script-vm.mjs';
import { SPRITE_PAL_OFFSET } from '../tools/sprite-convert.mjs';
import { SCRATCH, ENTITY_ARRAY } from '../tools/mrsatan.mjs';

test('resuelve los offsets que antes estaban hardcodeados', () => {
  assert.equal(resolve('sprite.defs'), 0x006B6BD8);
  assert.equal(resolve('tiles.banks'), 0x00179764);
  assert.equal(resolve('events.pool'), 0x0079B704);
  assert.equal(resolve('pal.sprite'), 0x05652E);
  assert.equal(resolve('vm.interp'), 0x08004038);
  assert.equal(resolve('vm.callbank.a'), 0x08055098);
  assert.equal(resolve('vm.callbank.b'), 0x08055478);
});

test('los contadores vienen del registro, no de constantes sueltas', () => {
  assert.equal(getEntry('vm.opcodes').count, 31);
  assert.equal(getEntry('vm.callbank.a').count, 283);
  assert.equal(VM.handlerCount, 31);
  assert.equal(VM.tableCount, 283);
});

test('las herramientas resuelven los mismos valores', () => {
  assert.equal(VM.interpreter, resolve('vm.interp'));
  assert.equal(VM.handlerTable, resolve('vm.opcodes'));
  assert.equal(VM.tableA, resolve('vm.callbank.a'));
  assert.equal(VM.tableB, resolve('vm.callbank.b'));
  assert.equal(SPRITE_PAL_OFFSET, resolve('pal.sprite'));
  assert.equal(SCRATCH, resolve('mrsatan.scratch'));
  assert.equal(ENTITY_ARRAY, resolve('mrsatan.entityArray'));
});

test('el registro real compila', () => {
  assert.deepEqual(validateOffsets(), []);
  assert.equal(check().ok, true);
  assert.equal(ENTRIES.length, 13);
});

test('un offset inexistente lanza un error claro', () => {
  assert.throws(() => resolve('no-existe'), /Offset desconocido: no-existe/);
});

test('una entrada pending o con confidence unknown no compila', () => {
  const bad = {
    ...OFFSETS,
    entries: [
      ...OFFSETS.entries,
      {
        id: 'bad.entry',
        addr: '0x0A000000',
        kind: 'table',
        provenance: { method: 'pending', confidence: 'unknown' },
      },
    ],
  };
  const problems = validateOffsets(bad);
  assert.ok(problems.some((p) => p.includes('método pending')));
  assert.ok(problems.some((p) => p.includes('confidence unknown')));
});

test('una dirección mal formada se rechaza', () => {
  const bad = {
    ...OFFSETS,
    entries: [
      ...OFFSETS.entries,
      {
        id: 'bad.addr',
        addr: '0x123',
        kind: 'table',
        provenance: { method: 'romscan', confidence: 'verified' },
      },
    ],
  };
  assert.ok(validateOffsets(bad).some((p) => p.includes('dirección inválida')));
});