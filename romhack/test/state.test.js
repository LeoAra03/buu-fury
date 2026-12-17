// state.mjs es determinista: sin ROM no inventa un hash; con buffer calcula
// el SHA-1 y clasifica el estado; --check detecta archivos desactualizados.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import {
  renderState, renderLayout, writeState, checkState,
} from '../tools/state.mjs';

test('sin ROM el estado lo dice y no inventa un hash', () => {
  const out = renderState({ romPath: '/no/existe.gba' });
  assert.match(out, /no encontrada/);
  assert.match(out, /Sin `roms\/buusfury\.gba` no hay hash que reportar/);
  assert.doesNotMatch(out, /SHA-1 \| `0-9a-f{40}`/);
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
  const files = writeState();
  assert.ok(fs.existsSync(files.romState));
  assert.ok(fs.existsSync(files.romLayout));
  const res = checkState();
  assert.equal(res.ok, true, res.problems.join('; '));
});