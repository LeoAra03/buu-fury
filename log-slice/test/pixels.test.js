// Regression tests for the pixel primitives. Every case here is a bug that
// actually shipped into a generated sheet before it was caught by artcheck.
import test from 'node:test';
import assert from 'node:assert/strict';
import { surface, subSurface, mirrorCell, outlineCell, fillEnclosedHoles } from '../tools/png.mjs';
import { checkCharacterCell, checkTileCell, decodePNG, cellView } from '../tools/artcheck.mjs';

test('subSurface clips instead of spilling into the neighbouring cell', () => {
  const s = surface(32, 128);
  const cell = subSurface(s, 0, 0, 32, 64);
  // 63.6 rounds to row 64 — historically this wrote into row 1 of the sheet
  cell.px(10, 63.6, [255, 0, 0, 255]);
  cell.ellipse(16, 63.5, 9, 2, [255, 0, 0, 255]);
  cell.rect(0, 60, 32, 10, [0, 255, 0, 255]);
  cell.capsule(10, 55, 12, 70, 2, [0, 0, 255, 255]);
  for (let x = 0; x < 32; x++) {
    const i = (64 * 32 + x) * 4 + 3;
    assert.equal(s.data[i], 0, `row 64, column ${x} was written by the cell above`);
  }
  // and the cell itself still received the drawing
  assert.ok(s.data[(63 * 32 + 16) * 4 + 3] > 0, 'the cell should keep its own pixels');
});

test('mirrorCell uses the sheet stride, not the cell width', () => {
  const s = surface(4 * 3, 2);
  s.px(0, 0, [255, 0, 0, 255]);   // cell 0
  s.px(5, 1, [0, 255, 0, 255]);   // cell 1
  mirrorCell(s, 0, 0, 4, 2, s.w);
  assert.deepEqual([...s.data.slice((0 * s.w + 3) * 4, (0 * s.w + 3) * 4 + 4)], [255, 0, 0, 255]);
  assert.equal(s.data[(0 * s.w + 0) * 4 + 3], 0, 'the source pixel must be cleared');
  // cell 1 must be untouched
  assert.equal(s.data[(1 * s.w + 5) * 4 + 3], 255);
});

test('mirrorCell is an involution', () => {
  const s = surface(8, 4);
  for (let x = 0; x < 8; x++) s.px(x, 1, [x * 30, 10, 20, 255]);
  const before = [...s.data];
  mirrorCell(s, 0, 0, 8, 4, s.w);
  mirrorCell(s, 0, 0, 8, 4, s.w);
  assert.deepEqual([...s.data], before);
});

test('fillEnclosedHoles closes a 1px gap but keeps the outside open', () => {
  const s = surface(16, 16);
  s.rect(2, 2, 10, 1, [0, 0, 0, 255]);
  s.rect(2, 11, 10, 1, [0, 0, 0, 255]);
  s.rect(2, 2, 1, 10, [0, 0, 0, 255]);
  s.rect(11, 2, 1, 10, [0, 0, 0, 255]);
  fillEnclosedHoles(s, 0, 0, 16, 16, [10, 20, 30, 255]);
  assert.equal(s.data[(6 * 16 + 6) * 4 + 3], 255, 'the enclosed gap must be filled');
  assert.equal(s.data[(0 * 16 + 0) * 4 + 3], 0, 'the outside must stay transparent');
});

test('a fighter cell with a hole in the silhouette fails the art gate', () => {
  const s = surface(32, 64);
  s.rect(6, 20, 20, 40, [40, 90, 160, 255]);   // body
  // punch a real hole: surface.px() ignores alpha 0, so clear it directly
  for (let y = 40; y < 43; y++) for (let x = 14; x < 17; x++) s.data[(y * 32 + x) * 4 + 3] = 0;
  const res = checkCharacterCell(cellOf(s, 32, 64), { maxDensity: 1 });
  assert.ok(res.errors.some((e) => e.includes('hole')), res.errors.join('; '));
});

test('a cell touching the border fails only in strict mode', () => {
  const s = surface(32, 64);
  s.rect(0, 20, 32, 40, [40, 90, 160, 255]);
  const cell = cellOf(s, 32, 64);
  const opts = { maxDensity: 1 };
  assert.ok(checkCharacterCell(cell, { ...opts, clipping: 'strict' })
    .errors.some((e) => e.includes('border')));
  assert.equal(checkCharacterCell(cell, { ...opts, clipping: 'lenient' }).errors.length, 0);
});

test('a ground tile with a transparent pixel fails the tile gate', () => {
  const s = surface(16, 16);
  s.rect(0, 0, 16, 16, [60, 120, 60, 255]);
  s.data[(4 * 16 + 4) * 4 + 3] = 0; // punch a transparent pixel directly
  assert.ok(checkTileCell(cellOf(s, 16, 16)).errors.length > 0);
});

test('outlineCell does not paint over glow (partial alpha)', () => {
  const s = surface(16, 16);
  s.rect(4, 4, 6, 6, [200, 200, 200, 255]);
  s.px(3, 3, [100, 150, 255, 90]); // glow, diagonal to the body
  const glowBefore = [...s.data.slice((3 * 16 + 3) * 4, (3 * 16 + 3) * 4 + 4)];
  outlineCell(s, 0, 0, 16, 16, [0, 0, 0, 255], 250);
  assert.deepEqual([...s.data.slice((3 * 16 + 3) * 4, (3 * 16 + 3) * 4 + 4)], glowBefore);
});

function cellOf(s, w, h) {
  return {
    w, h,
    px(x, y) {
      const i = (y * s.w + x) * 4;
      return [s.data[i], s.data[i + 1], s.data[i + 2], s.data[i + 3]];
    },
    opaque(x, y) { return this.px(x, y)[3] > 0; },
  };
}

test('generated sheets decode and match their manifest', () => {
  const png = decodePNG(new URL('../public/assets/hero_goku.png', import.meta.url).pathname);
  assert.equal(png.w, 384);
  assert.equal(png.h, 640);
  const cell = cellView(png, 0, 0, 32, 64);
  assert.equal(checkCharacterCell(cell).errors.length, 0, 'stand/side#0 must pass the gate');
});
