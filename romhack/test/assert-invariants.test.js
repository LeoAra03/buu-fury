// Tests de las comprobaciones puras de assert-invariants. El CLI se prueba
// aparte; acá se verifica la lógica que decide si un archivo cae o no.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  run, trackedBinaryProblems, missingToolTests, offsetProblems,
} from '../tools/assert-invariants.mjs';
import { OFFSETS } from '../tools/offsets.mjs';

test('detecta binarios propietarios versionados', () => {
  const files = [
    'romhack/tools/rom.mjs',
    'roms/buusfury.gba',
    'roms/save.sav',
    'roms/audio.gsf',
    'docs/readme.md',
  ];
  const problems = trackedBinaryProblems(files);
  assert.equal(problems.length, 3);
  assert.ok(problems[0].includes('buusfury.gba'));
});

test('un tool sin test se reporta; uno importado en un test no', () => {
  assert.deepEqual(missingToolTests(['solo.mjs'], ['otro.test.js']), ['tool sin test: tools/solo.mjs']);
  assert.deepEqual(
    missingToolTests(['solo.mjs'], ['import { x } from "../tools/solo.mjs";']),
    [],
  );
});

test('los helpers de infraestructura no exigen test propio', () => {
  assert.deepEqual(
    missingToolTests(['browser-shim.mjs', 'keyboard-shim.mjs'], []),
    [],
  );
});

test('una entrada pending o unknown es un problema de offsets', () => {
  const bad = {
    ...OFFSETS,
    entries: [
      ...OFFSETS.entries,
      {
        id: 'bad',
        addr: '0x0A000000',
        kind: 'table',
        provenance: { method: 'pending', confidence: 'unknown' },
      },
    ],
  };
  const problems = offsetProblems(bad);
  assert.ok(problems.length >= 2);
});

test('run falla si hay un binario versionado', () => {
  const res = run({
    gitFiles: ['roms/buusfury.gba'],
    toolFiles: [],
    testSources: [],
    offsetsData: OFFSETS,
  });
  assert.equal(res.ok, false);
  assert.equal(res.binaries.length, 1);
});

test('run pasa un árbol vacío con offsets válidos', () => {
  const res = run({
    gitFiles: [],
    toolFiles: [],
    testSources: [],
    offsetsData: OFFSETS,
  });
  assert.equal(res.ok, true);
  assert.deepEqual(res.binaries, []);
  assert.deepEqual(res.tools, []);
  assert.deepEqual(res.offsets, []);
});