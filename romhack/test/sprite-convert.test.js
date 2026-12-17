// Tests del conversor de hojas a contenedores. No necesita ROM: se proban las
// funciones puras de corte, empaquetado y reindexado.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sliceSheet, cellToOAM, reindexToRom, SPRITE_PAL_OFFSET,
} from '../tools/sprite-convert.mjs';
import { resolve } from '../tools/offsets.mjs';

test('la paleta de sprites se resuelve desde el registro', () => {
  assert.equal(SPRITE_PAL_OFFSET, 0x05652e);
  assert.equal(SPRITE_PAL_OFFSET, resolve('pal.sprite'));
});

test('sliceSheet corta la hoja en celdas sin mezclar bordes', () => {
  const indices = new Uint8Array(16 * 16);
  for (let i = 0; i < indices.length; i++) indices[i] = (i % 8) + 1;
  const cells = sliceSheet({ w: 16, h: 16, indices }, 8, 8, 2, 2);
  assert.equal(cells.length, 4);
  assert.deepEqual([...cells[0].indices], [...indices.slice(0, 64)]);
  assert.deepEqual([...cells[1].indices], [...indices.slice(8, 72)]);
  assert.deepEqual([...cells[2].indices], [...indices.slice(64, 128)]);
});

test('cellToOAM deduplica bloques idénticos', () => {
  const cell = new Uint8Array(16 * 16);
  for (const [ox, oy] of [[0, 0], [8, 8]]) {
    cell[(oy + 0) * 16 + ox + 0] = 1;
    cell[(oy + 0) * 16 + ox + 1] = 1;
    cell[(oy + 1) * 16 + ox + 0] = 1;
    cell[(oy + 1) * 16 + ox + 1] = 1;
  }
  const { pieces, tiles } = cellToOAM({ w: 16, h: 16, indices: cell }, null);
  assert.equal(pieces.length, 2);
  assert.equal(tiles.length, 1);
  assert.equal(pieces[0].tile, 0);
  assert.equal(pieces[1].tile, 0);
});

test('reindexToRom conserva los índices exactos y reporta los ausentes', () => {
  const img = {
    w: 2,
    h: 2,
    indices: new Uint8Array([0, 1, 1, 1]),
    palette: [[255, 0, 0, 255], [0, 0, 0, 255]],
  };
  const romPalette = [[0, 0, 0, 255], [255, 0, 0, 255]];
  const ok = reindexToRom(img, romPalette);
  assert.equal(ok.missing.length, 0);
  assert.equal(ok.used, 1);
  assert.deepEqual([...ok.indices], [1, 0, 0, 0]);

  const blue = {
    w: 1,
    h: 1,
    indices: new Uint8Array([0]),
    palette: [[0, 0, 255, 255]],
  };
  const missing = reindexToRom(blue, romPalette);
  assert.equal(missing.indices, null);
  assert.equal(missing.missing.length, 1);
});
