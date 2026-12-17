// state.mjs es determinista: sin ROM no inventa un hash; con buffer calcula
// el SHA-1 y clasifica el estado; --check detecta archivos desactualizados,
// pero ignora la sección «medición local» (varía con el entorno: CI no tiene
// ROM y no por eso el estado está desactualizado).
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  renderState, renderLayout, writeState, checkState, stripLocalMeasurement,
} from '../tools/state.mjs';

function tmpPair() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'log4-state-'));
  return { stateDir: dir, docsDir: dir };
}

test('sin ROM el estado lo dice y no inventa un hash', () => {
  const out = renderState({ romPath: '/no/existe.gba' });
  assert.match(out, /no encontrada/);
  assert.match(out, /Sin `roms\/buusfury\.gba` no hay hash que reportar/);
  assert.doesNotMatch(out, /SHA-1 \| `[0-9a-f]{40}`/);
});

test('con un buffer calcula el hash y clasifica el estado', () => {
  const rom = Buffer.alloc(8388608);
  const hash = crypto.createHash('sha1').update(rom).digest('hex');
  const out = renderState({ romBuffer: rom });
  assert.ok(out.includes(hash));
  assert.match(out, /parcheada/);
  assert.match(out, /buffer en memoria/);
});

test('ROM_LAYOUT se genera desde el registro', () => {
  const out = renderLayout();
  assert.match(out, /# ROM_LAYOUT/);
  assert.match(out, /`sprite\.defs`/);
  assert.match(out, /0x006B6BD8/);
  assert.match(out, /`bank\.09000000`/);
  assert.match(out, /sin evaluar/);
});

test('writeState genera ambos archivos y checkState los valida', () => {
  const dirs = tmpPair();
  const files = writeState(dirs);
  assert.ok(fs.existsSync(files.romState));
  assert.ok(fs.existsSync(files.romLayout));
  const res = checkState(dirs);
  assert.equal(res.ok, true, res.problems.join('; '));
});

test('checkState ignora la medición local: un archivo medido con ROM valida sin ROM', () => {
  const dirs = tmpPair();
  const files = writeState(dirs);
  // Simula un dev con ROM: el archivo quedó medido (hash real en la sección local).
  const rom = Buffer.alloc(8388608, 0xff);
  fs.writeFileSync(files.romState, renderState({ romBuffer: rom }));
  // CI (sin ROM) re-renderiza "no encontrada": la medición local no cuenta.
  const res = checkState(dirs);
  assert.equal(res.ok, true, res.problems.join('; '));
  assert.notEqual(stripLocalMeasurement(fs.readFileSync(files.romState, 'utf8')), '');
});

test('checkState detecta desactualización fuera de la medición local', () => {
  const dirs = tmpPair();
  const files = writeState(dirs);
  const actual = fs.readFileSync(files.romState, 'utf8');
  fs.writeFileSync(files.romState, actual.replace('| Boot |', '| Boot | TAMPED |'));
  const res = checkState(dirs);
  assert.equal(res.ok, false);
  assert.ok(res.problems.some((p) => /ROM_STATE/.test(p)));
});
