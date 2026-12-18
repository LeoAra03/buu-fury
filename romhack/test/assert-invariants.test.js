// Tests de las comprobaciones puras de assert-invariants. El CLI se prueba
// aparte; acá se verifica la lógica que decide si un archivo cae o no.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  run, trackedBinaryProblems, missingToolTests, offsetProblems, scanSkipDebt, romsProblems,
} from '../tools/assert-invariants.mjs';
import { OFFSETS } from '../tools/offsets.mjs';

// Fixture válido independiente del estado transitivo del registro real (que
// puede estar marcado «sin verificar» durante una re-derivación).
const VALID_OFFSETS = {
  schema: 'log4-offsets/v1',
  base: { sha1: 'f1c4b07554d2a3b1ad2f325307051e775ce68087', size: 8388608, code: 'BG3E' },
  entries: [{
    id: 'ok.entry',
    addr: '0x0A000000',
    kind: 'table',
    count: 4,
    stride: 4,
    verified: true,
    base_sha1: 'f1c4b07554d2a3b1ad2f325307051e775ce68087',
    provenance: {
      method: 'romscan',
      confidence: 'verified',
      confirmations: { pattern: 'x', reference: 'y', structure: 'z' },
    },
  }],
};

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
    offsetsData: VALID_OFFSETS,
  });
  assert.equal(res.ok, false);
  assert.equal(res.binaries.length, 1);
});

test('run pasa un árbol vacío con offsets válidos', () => {
  const res = run({
    gitFiles: [],
    toolFiles: [],
    testSources: [],
    offsetsData: VALID_OFFSETS,
  });
  assert.equal(res.ok, true);
  assert.deepEqual(res.binaries, []);
  assert.deepEqual(res.tools, []);
  assert.deepEqual(res.offsets, []);
});

test('la deuda de saltos cuenta etiquetas y se ignora sin etiqueta', () => {
  const debt = scanSkipDebt([
    "test('x', { skip: ok ? false : 'A3-reanchor: requiere el dump viejo' }, () => {});",
    "test('y', { skip: !hasRom ? 'A3-reanchor: otra' : false }, () => {});",
    "test('z', { skip: !hasRom }, () => {});",
    "const legacySkip = 'A3-reanchor: lejos de cualquier skip';",
  ]);
  assert.deepEqual(debt, [{ tag: 'A3-reanchor', count: 2 }]);
});

test('roms:check exige las copias de roms.sha1 y nombra las líneas exactas', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'log4-roms-'));
  fs.mkdirSync(path.join(dir, 'romhack', 'roms'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'romhack', 'roms', 'a.gba'), Buffer.from('hola'));
  const sha = crypto.createHash('sha1').update(Buffer.from('hola')).digest('hex');
  fs.writeFileSync(path.join(dir, 'roms.sha1'), `${sha}  romhack/roms/a.gba\n`);
  assert.deepEqual(romsProblems(dir).problems, []);

  fs.writeFileSync(path.join(dir, 'roms.sha1'), `${'0'.repeat(40)}  romhack/roms/a.gba\n${sha}  romhack/roms/falta.gba\n`);
  const res = romsProblems(dir);
  assert.equal(res.lines.length, 2);
  assert.ok(res.problems.some((p) => /sha1 distinto/.test(p)));
  assert.ok(res.problems.some((p) => /falta romhack\/roms\/falta\.gba/.test(p)));
});