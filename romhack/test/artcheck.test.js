// Tests de la puerta de assets. Un contenedor válido se arma en memoria:
// tile 8bpp de 64 bytes + una pieza OAM 8x8.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { checkContainer, run } from '../tools/artcheck.mjs';

const PIECE = { dx: -16, dy: -63, w: 8, h: 8, tile: 0, hflip: false, vflip: false };

function tile(fn) {
  const bytes = Buffer.alloc(64);
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) bytes[y * 8 + x] = fn(x, y) ?? 0;
  }
  return bytes.toString('base64');
}

function container(tilesB64, pieces = [PIECE]) {
  return {
    format: 'log4-sprite/v1',
    cell: [32, 64],
    cells: [{ col: 0, row: 0, pieces, tiles: tilesB64 }],
  };
}

test('una celda simple y bien anclada pasa', () => {
  const t = tile((x, y) => (x >= 2 && x <= 3 && y >= 2 && y <= 3 ? 5 : 0));
  const res = checkContainer(container(t));
  assert.equal(res.ok, true, res.problems.join('; '));
  assert.equal(res.stats.pieces, 1);
});

test('una celda vacía falla', () => {
  const res = checkContainer(container(tile(() => 0)));
  assert.equal(res.ok, false);
  assert.ok(res.problems.some((p) => p.includes('celda vacía')));
});

test('un hueco encerrado falla', () => {
  const t = tile((x, y) => {
    if (x < 2 || x > 7 || y < 2 || y > 7) return 0;
    return x === 4 && y === 4 ? 0 : 1;
  });
  const res = checkContainer(container(t));
  assert.equal(res.ok, false);
  assert.ok(res.problems.some((p) => p.includes('hueco')));
});

test('cuatro islas desconectadas fallan', () => {
  const t = tile((x, y) => ((x === 2 || x === 5) && (y === 2 || y === 5) ? 1 : 0));
  const res = checkContainer(container(t));
  assert.equal(res.ok, false);
  assert.ok(res.problems.some((p) => p.includes('islas')));
});

test('más de 40 índices en una celda falla', () => {
  const t = tile((x, y) => {
    if (x < 1 || x > 7 || y < 2 || y > 7) return 0;
    return (y - 2) * 7 + (x - 1) + 1;
  });
  const res = checkContainer(container(t));
  assert.equal(res.ok, false);
  assert.ok(res.problems.some((p) => p.includes('índices usados')));
});

test('un píxel recortado en el borde falla', () => {
  const t = tile((x, y) => (x === 0 && y === 0 ? 1 : 0));
  const piece = { ...PIECE, dx: 12 }; // pivote 16 → x=28, cubre 28..35
  const res = checkContainer(container(t, [piece]));
  assert.equal(res.ok, false);
  assert.ok(res.problems.some((p) => p.includes('recortados')));
});

test('una pieza totalmente fuera de la celda falla', () => {
  const t = tile((x, y) => (x === 0 && y === 0 ? 1 : 0));
  const piece = { ...PIECE, dx: 16 }; // pivote 16 → x=32, fuera
  const res = checkContainer(container(t, [piece]));
  assert.equal(res.ok, false);
  assert.ok(res.problems.some((p) => p.includes('totalmente fuera')));
});

test('más de 32 piezas en una scanline falla', () => {
  const t = tile((x, y) => (x === 0 && y === 0 ? 1 : 0));
  const pieces = Array.from({ length: 33 }, () => ({ ...PIECE }));
  const res = checkContainer(container(t, pieces));
  assert.equal(res.ok, false);
  assert.ok(res.problems.some((p) => p.includes('scanline')));
});

test('sin assets el runner pasa y dice que no hay nada que revisar', () => {
  const res = run({ dir: '/no/existe/fixtures' });
  assert.equal(res.ok, true);
  assert.equal(res.checked, 0);
  assert.match(res.message, /sin assets/);
});
