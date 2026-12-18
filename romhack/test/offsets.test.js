// El registro de offsets es la única fuente de direcciones. Estos tests
// comprueban que las herramientas que antes tenían literales ahora resuelven
// el mismo valor desde state/offsets.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OFFSETS, ENTRIES, A3_OFFSET_IDS, resolve, getEntry, validateOffsets, check, canonicalBase,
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

test('el denominador A3 contiene exactamente las 13 semillas y excluye BGM exploratorio', () => {
  assert.equal(ENTRIES.length, 13);
  assert.deepEqual(
    ENTRIES.map((entry) => entry.id).sort(),
    [...A3_OFFSET_IDS].sort(),
  );
  assert.ok(!A3_OFFSET_IDS.includes('bgm.table'));
  assert.ok(ENTRIES.every((entry) => entry.base_sha1 === 'e65738e9d67688309f09811a54f495523ec9aada'));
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

test('el registro real cumple su contrato según su estado', () => {
  // Durante la re-derivación A3 el registro está marcado (verified:false +
  // base_sha1 ≠ base): validateOffsets debe exigir re-derivación entrada por
  // entrada. Cuando esté al día con la base canónica, cero problemas.
  const marked = ENTRIES.some((e) => e.verified === false);
  const problems = validateOffsets(undefined, { strict: true });
  if (marked) {
    assert.ok(problems.length >= ENTRIES.length);
    for (const e of ENTRIES) assert.ok(problems.some((p) => p.startsWith(`${e.id}:`)), e.id);
    for (const p of problems) assert.match(p, /derivado|re-derivar|verified|base_sha1|confirmación|round-trip|firma/);
    assert.equal(check().ok, false);
  } else {
    assert.deepEqual(problems, []);
    assert.equal(check().ok, true);
  }
  assert.equal(ENTRIES.length, 13);
});

test('offsets:check ancla la base a roms.sha1, state/roms.json y baserom.sha1 disponible', () => {
  const canonical = canonicalBase();
  assert.equal(canonical.sha1, OFFSETS.base.sha1);
  assert.deepEqual(canonical.problems, []);

  assert.equal(canonical.disasm.mode, 'reference-only', 'baserom.sha1 metadata is not byte evidence without baserom.gba');

  const mutated = {
    ...OFFSETS,
    base: { ...OFFSETS.base, sha1: '0'.repeat(40) },
  };
  const problems = validateOffsets(mutated, { strict: true });
  assert.ok(problems.some((p) => /no coincide con baserom\.sha1 canónico/.test(p)));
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

test('una entrada sin base_sha1, de otra revisión o sin confirmaciones no compila', () => {
  const mk = (extra, provExtra = {}) => ({
    ...OFFSETS,
    entries: [{
      id: 'bad.base',
      addr: '0x0A000000',
      kind: 'table',
      verified: true,
      base_sha1: OFFSETS.base.sha1,
      provenance: {
        method: 'romscan',
        confidence: 'verified',
        confirmations: { pattern: 'x', reference: 'y', structure: 'z' },
        ...provExtra,
      },
      roundTrip: {
        sameAddress: true,
        matches: ['0x0A000000'],
        signatureBytes: 4,
        signatureSha256: 'a'.repeat(64),
      },
      ...extra,
    }],
  });
  const strict = (d) => validateOffsets(d, { strict: true });
  const of = (res) => res.filter((p) => p.includes('bad.base'));
  assert.ok(of(strict(mk({ base_sha1: undefined }))).some((p) => /falta base_sha1/.test(p)));
  assert.ok(of(strict(mk({ base_sha1: 'e65738e9d67688309f09811a54f495523ec9aada' }))).some((p) => /base_sha1 e65738e9.*baserom\.sha1/.test(p)));
  assert.ok(of(strict(mk({ verified: false }))).some((p) => /verified !== true/.test(p)));
  assert.ok(of(strict(mk({}, { confirmations: { pattern: '', reference: 'y', structure: 'z' } }))).some((p) => /confirmación "pattern" vacía/.test(p)));
  assert.ok(of(strict(mk({}, {}))).length === 0, 'la entrada completa no debe generar problemas');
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