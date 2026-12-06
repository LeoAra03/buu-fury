import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyDiff, interpret, sha1, crc32,
} from '../tools/romdiff.mjs';
import {
  checkRegression, mergeRanges, toRange, untouchedRegionsEqual,
} from '../tools/regression.mjs';
import { checkSpriteTableBase, runLength, TABLE, ALTERNATE, EXPECTED } from '../tools/spritebase.mjs';

function image(size = 0x1000, fill = 0xaa) {
  return Buffer.alloc(size, fill);
}

// --- romdiff -------------------------------------------------------------

test('dos imágenes idénticas no dan diferencias', () => {
  const a = image();
  const d = classifyDiff(a, Buffer.from(a));
  assert.equal(d.same, true);
  assert.equal(d.total, 0);
  assert.equal(interpret(d).verdict, 'identicas');
});

test('cambiar solo la cabecera se interpreta como misma ROM, offsets transfieren', () => {
  const a = image();
  const b = Buffer.from(a);
  b[0xbd] = 0x00; // checksum de cabecera
  b[0xbc] = 0x01; // versión
  const d = classifyDiff(a, b);
  assert.equal(d.header, 2);
  assert.equal(d.body, 0);
  const v = interpret(d);
  assert.equal(v.verdict, 'solo-cabecera');
  assert.equal(v.offsetsTransfer, true);
});

test('un cambio en el cuerpo invalida la transferencia de offsets', () => {
  const a = image();
  const b = Buffer.from(a);
  b[0x500] = 0x00;
  const d = classifyDiff(a, b);
  assert.equal(d.body, 1);
  const v = interpret(d);
  assert.equal(v.verdict, 'revisiones-distintas');
  assert.equal(v.offsetsTransfer, false);
});

test('tamaños distintos es veredicto de revisiones distintas, no excepción', () => {
  const d = classifyDiff(image(0x1000), image(0x800));
  assert.equal(d.sizeMismatch, true);
  assert.equal(interpret(d).offsetsTransfer, false);
});

test('una diferencia más allá del contenido es una escritura real, no padding', () => {
  // El relleno de un cartucho GBA es 0xFF; si alguien lo cambia, lo cambió.
  const a = image(0x10000, 0xff);
  const b = Buffer.from(a);
  b[0xf000] = 0x00;
  const d = classifyDiff(a, b);
  assert.equal(d.body, 1);
  assert.equal(interpret(d).offsetsTransfer, false);
});

test('un relleno 0xFF idéntico no cuenta como diferencia', () => {
  const a = image(0x1000, 0xff);
  const d = classifyDiff(a, Buffer.from(a));
  assert.equal(d.total, 0);
});

test('crc32 y sha1 son estables para el mismo contenido', () => {
  const a = image(64, 0x00);
  assert.equal(sha1(a), sha1(Buffer.from(a)));
  assert.match(sha1(a), /^[0-9a-f]{40}$/);
  assert.match(crc32(a), /^[0-9a-f]{8}$/);
  assert.notEqual(crc32(a), crc32(image(64, 0xff)));
});

// --- regression ----------------------------------------------------------

test('toRange acepta offset hex en string', () => {
  assert.deepEqual(toRange({ offset: '0x10', len: 4 }).start, 16);
  assert.deepEqual(toRange({ offset: 16, length: 4 }).end, 20);
});

test('toRange rechaza un largo cero', () => {
  assert.throws(() => toRange({ offset: 0, len: 0 }), /len inválido/);
});

test('mergeRanges une rangos solapados y contiguos', () => {
  const m = mergeRanges([
    { start: 0, end: 4 }, { start: 4, end: 8 }, { start: 100, end: 104 },
  ]);
  assert.equal(m.length, 2);
  assert.deepEqual(m[0], { start: 0, end: 8 });
});

test('sin cambios, la regresión pasa', () => {
  const a = image();
  const r = checkRegression(a, Buffer.from(a), []);
  assert.equal(r.ok, true);
  assert.equal(r.undeclaredCount, 0);
});

test('un cambio declarado pasa', () => {
  const a = image();
  const b = Buffer.from(a);
  b.writeUInt32LE(0x12345678, 0x100);
  const r = checkRegression(a, b, [{ offset: 0x100, len: 4, reason: 'prueba' }]);
  assert.equal(r.ok, true, r.problems.join('; '));
  assert.equal(r.undeclaredCount, 0);
  assert.equal(r.missing.length, 0);
});

test('un byte fuera de lo declarado hace fallar G5c', () => {
  const a = image();
  const b = Buffer.from(a);
  b.writeUInt32LE(0x12345678, 0x100);
  b[0x900] = 0x00;
  const r = checkRegression(a, b, [{ offset: 0x100, len: 4, reason: 'prueba' }]);
  assert.equal(r.ok, false);
  assert.equal(r.undeclaredCount, 1);
  assert.deepEqual(r.undeclared, [0x900]);
  assert.match(r.problems.join(), /G5c/);
});

test('una región declarada sin cambios se reporta pero no falla', () => {
  const a = image();
  const r = checkRegression(a, Buffer.from(a), [{ offset: 0x100, len: 4, reason: 'sobra' }]);
  assert.equal(r.ok, true);
  assert.equal(r.missing.length, 1);
});

test('untouchedRegionsEqual resume G5b', () => {
  const a = image();
  const b = Buffer.from(a);
  b[0x10] = 0x00;
  assert.equal(untouchedRegionsEqual(a, b, [{ offset: 0x10, len: 1 }]), true);
  assert.equal(untouchedRegionsEqual(a, b, []), false);
});

// --- spritebase ----------------------------------------------------------

test('la tabla en la base de la wiki valida con los dos anclajes', () => {
  const rom = image(0x800000, 0x00);
  rom.writeUInt32LE(EXPECTED[0], TABLE);
  rom.writeUInt32LE(EXPECTED[6], TABLE + 4 * 6);
  const r = checkSpriteTableBase(rom);
  assert.equal(r.ok, true, JSON.stringify(r.mismatches));
});

test('un anclaje corrido un word falla y no se escribe nada', () => {
  const rom = image(0x800000, 0x00);
  // tabla corrida 4 bytes: la entrada 0 cae en lo que debería ser la 1
  rom.writeUInt32LE(0x086a0000, ALTERNATE);
  rom.writeUInt32LE(EXPECTED[0], TABLE + 4);
  const r = checkSpriteTableBase(rom);
  assert.equal(r.ok, false);
  assert.equal(r.mismatches.length >= 1, true);
});

test('runLength se detiene en el primer puntero que no resuelve', () => {
  const rom = image(0x2000, 0xff);
  rom.writeUInt32LE(0x08000100, 0x100);
  rom.writeUInt32LE(0x08000200, 0x104);
  rom.writeUInt32LE(0x00000000, 0x108);
  rom.writeUInt32LE(0x08000300, 0x10c);
  assert.equal(runLength(rom, 0x100), 2);
});
