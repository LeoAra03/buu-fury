// Tests del pipeline de hackrom. Ningún test usa una ROM comercial: se construyen
// cartuchos sintéticos con cabecera válida, que es suficiente para probar el
// validador, el formato BPS, los tiles y la detección de crashes.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { validateRom, readHeader, headerChecksum, EXPECTED, findRom, sha1 } from '../tools/rom.mjs';
import { applyBPS, createBPS, verifyRomIntegrity, crc32 } from '../tools/bps.mjs';
import {
  indicesToTiles, tilesToIndices, decodePalette, mapPaletteToRom, rgb888To555, assembleOAM,
} from '../tools/tiles.mjs';
import { fileOffsetForAddress, findMatches, confirmEntry, confirmAll, disasmRefs } from '../tools/romscan.mjs';

/** Cartucho GBA sintético: 8 MiB, cabecera plausible, checksum correcto. */
function syntheticCart({ code = 'BG3E', size = 8388608, fill = 0x00 } = {}) {
  const rom = Buffer.alloc(size, fill);
  rom.writeUInt32LE(0xea00002e, 0);
  Buffer.from("BUUSFURY").copy(rom, 0xa0, 0, 8);
  rom.write(code, 0xac, 'latin1');
  rom[0x14] = 0x0c;
  rom[0xbd] = headerChecksum(rom);
  return rom;
}

test('el validador rechaza una ROM con tamaño distinto', () => {
  const res = validateRom(syntheticCart({ size: 4194304 }));
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.includes('tamaño')));
});

test('el validador rechaza una ROM con código de juego distinto', () => {
  const res = validateRom(syntheticCart({ code: 'BG4E' }));
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.includes('BG3E')));
});

test('el validador no acepta ninguna ROM sintética, por el SHA-1', () => {
  const res = validateRom(syntheticCart());
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.includes('SHA-1')));
  assert.equal(res.info.sha1.length, 40);
});

test('el checksum de header se calcula como GBATEK manda', () => {
  const rom = syntheticCart();
  assert.equal(rom[0xbd], headerChecksum(rom));
  rom[0xac] = 0x41; // rompe el código
  assert.notEqual(headerChecksum(rom), rom[0xbd]);
  assert.equal(readHeader(rom).headerChecksum !== readHeader(rom).computedChecksum, true);
});

test('findRom usa la ruta declarada en el registro local de ROMs', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'log4-rom-location-'));
  const romPath = path.join(dir, 'roms', 'base.gba');
  fs.mkdirSync(path.dirname(romPath), { recursive: true });
  fs.mkdirSync(path.join(dir, 'state'), { recursive: true });
  fs.writeFileSync(romPath, Buffer.from('base-fixture'));
  fs.writeFileSync(path.join(dir, 'state', 'roms.json'), JSON.stringify({
    base: { path: 'roms/base.gba', sha1: 'a'.repeat(40), size: 12, code: 'BG3E' },
    trackedBinaryExceptions: ['roms/base.gba'],
  }));
  try {
    assert.equal(findRom(dir), romPath);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('A3 cita xrefs de código, no definiciones ni documentación', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'log4-disasm-refs-'));
  const asm = path.join(dir, 'asm');
  fs.mkdirSync(asm);
  fs.writeFileSync(path.join(asm, 'table.s'), ['|loc_08000300|', '  LDR r0, =0x08000300'].join('\n'));
  fs.writeFileSync(path.join(asm, 'README.md'), 'referencia 0x08000300');
  try {
    assert.deepEqual(disasmRefs(dir, 0x300), ['asm/table.s:2']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('A3 normaliza direcciones GBA y busca coincidencias byte-exactas sin fuentes externas', () => {
  const source = Buffer.alloc(0x800, 0x55);
  const target = Buffer.alloc(0x800, 0x66);
  const sourceOffset = 0x200;
  const targetOffset = 0x300;
  for (let i = 0; i < 4; i += 1) {
    source.writeUInt32LE(0x08000500 + i * 4, sourceOffset + i * 4);
  }
  source.subarray(sourceOffset - 64, sourceOffset + 64).copy(target, targetOffset - 64);

  assert.equal(fileOffsetForAddress('0x08000200', source.length), sourceOffset);
  const exactWindow = source.subarray(sourceOffset - 64, sourceOffset + 64);
  assert.deepEqual(findMatches(target, exactWindow), [targetOffset - 64]);
  target[targetOffset - 64 + 10] ^= 0xff;
  assert.deepEqual(findMatches(target, exactWindow), [], 'una ventana parcialmente parecida no es coincidencia');

  const pending = confirmEntry(source, {
    id: 'table.synthetic', addr: '0x00000200', kind: 'table', count: 4, stride: 4,
  });
  assert.equal(pending.status, 'PENDING', 'no hay una estrategia ciega registrada para una tabla arbitraria');
  assert.equal(pending.roundTrip, null);
  assert.deepEqual(pending.confirmations, [], 'no se fabrican pruebas desde el destino');
});

test('A3 no fabrica una firma desde el destino cuando no existe estrategia ciega', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'log4-a3-pending-'));
  const target = syntheticCart();
  const targetPath = path.join(dir, 'target.gba');
  const offsetsPath = path.join(dir, 'offsets.json');
  fs.mkdirSync(path.join(dir, 'state'), { recursive: true });
  fs.writeFileSync(targetPath, target);
  const entry = {
    id: 'table.synthetic', addr: null, kind: 'table', count: 4, stride: 4,
    base_sha1: sha1(target), verified: false,
    provenance: { method: 'blind-romscan-pending', confidence: 'unverified' },
  };
  fs.writeFileSync(path.join(dir, 'state', 'roms.json'), JSON.stringify({
    base: { path: 'target.gba', sha1: sha1(target), size: target.length, code: 'BG3E' },
    trackedBinaryExceptions: [],
  }));
  fs.writeFileSync(offsetsPath, JSON.stringify({
    schema: 'log4-offsets/v1',
    base: { sha1: sha1(target), size: target.length, code: 'BG3E' },
    entries: [entry],
  }));
  try {
    const report = confirmAll(targetPath, offsetsPath, { root: dir, disasmRoot: dir });
    assert.deepEqual(report.summary, { total: 1, verified: 0, blocked: 0, pending: 1 });
    assert.equal(report.entries[0].status, 'PENDING');
    assert.match(report.entries[0].reason, /no blind-search strategy/);
    assert.equal(report.entries[0].roundTrip, null);
    assert.deepEqual(report.entries[0].confirmations, []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('BPS: ida y vuelta byte-exacta', () => {
  const a = syntheticCart();
  for (let i = 0x1000; i < 0x2000; i++) a[i] = i & 0xff;
  const b = Buffer.from(a);
  for (let i = 0x1100; i < 0x1200; i++) b[i] = 0xaa;
  for (let i = 0x800000; i < 0x801000; i++) b[i] = 0x55;

  const patch = createBPS(a, b, Buffer.from('LOG4'));
  const { data } = applyBPS(a, patch);
  assert.equal(data.length, b.length);
  assert.ok(data.equals(b), 'el ROM parcheado debe ser idéntico al modificado');
  assert.equal(crc32(data), crc32(b));
});

test('BPS: un parche se niega a aplicarse sobre otra ROM', () => {
  const a = syntheticCart();
  const b = Buffer.from(a);
  b[0x3000] = 0xff;
  const patch = createBPS(a, b);
  const other = syntheticCart({ fill: 0x01 });
  assert.throws(() => applyBPS(other, patch), /CRC|origen/);
});

test('BPS: un parche corrupto se detecta antes de escribir', () => {
  const a = syntheticCart();
  const b = Buffer.from(a);
  b[0x4000] = 0x77;
  const patch = createBPS(a, b);
  const broken = Buffer.from(patch);
  broken[10] ^= 0xff;
  assert.throws(() => applyBPS(a, broken), /corrupto/);
});

test('verifyRomIntegrity: detecta la cabecera tocada sin recalcular', () => {
  const rom = syntheticCart();
  const mod = Buffer.from(rom);
  mod.write('BG4E', 0xac, 'latin1'); // edición típica de un editor casero
  const res = verifyRomIntegrity(mod);
  assert.equal(res.ok, false);
  assert.ok(res.problems.some((p) => p.message.includes('checksum de header')));
});

test('tiles 8bpp y 4bpp: ida y vuelta sin pérdida', () => {
  for (const bpp of [4, 8]) {
    const w = 32, h = 64;
    const src = new Uint8Array(w * h);
    for (let i = 0; i < src.length; i++) src[i] = i % (bpp === 4 ? 15 : 200);
    const { tiles, tilemap } = indicesToTiles(src, w, h, { bpp });
    const back = tilesToIndices(tiles, tilemap, w / 8, h / 8, bpp);
    assert.deepEqual([...back.indices], [...src], `bpp=${bpp}`);
  }
});

test('tiles: 4bpp rechaza índices mayores que 15 en vez de truncarlos', () => {
  assert.throws(() => indicesToTiles(new Uint8Array(64).fill(20), 8, 8, { bpp: 4 }), /4bpp/);
});

test('tiles: exige dimensiones múltiplo de 8', () => {
  assert.throws(() => indicesToTiles(new Uint8Array(30), 5, 6, { bpp: 8 }), /múltiplos de 8/);
});

test('paleta GBA: 15 bits por canal, rojo puro = 0x001F', () => {
  const pal = Buffer.alloc(512);
  pal.writeUInt16LE(0x001f, 2);
  assert.deepEqual(decodePalette(pal)[1], [255, 0, 0, 255]);
  assert.equal(rgb888To555(255, 0, 0), 0x001f);
});

test('paleta: los colores ausentes se reportan, no se aproximan', () => {
  const rom = [[0, 0, 0, 255], [255, 255, 255, 255]];
  const src = [[255, 0, 0, 255], [0, 0, 0, 255]];
  const { missing, map } = mapPaletteToRom(src, rom);
  assert.equal(missing.length, 1);
  assert.deepEqual(missing[0], [255, 0, 0]);
  assert.equal(map.get(0x000000), 0);
});

test('OAM: ensambla piezas 8x8 con flip y descarta el índice 0', () => {
  const tiles = new Uint8Array(64 * 2);
  // tile 0: una fila encendida arriba; tile 1: lo mismo espejado
  for (let x = 0; x < 8; x++) tiles[x] = 5;
  for (let x = 0; x < 8; x++) tiles[64 + 56 + x] = 7;
  const { indices, w, h } = assembleOAM(
    [{ dx: 0, dy: 0, w: 8, h: 8, tile: 1, hflip: false, vflip: true }],
    tiles, { w: 16, h: 16 },
  );
  assert.equal(w, 16);
  // vflip mueve la fila inferior del tile a la fila superior del bloque
  assert.equal(indices[0], 7, 'la fila pintada debe quedar arriba tras vflip');
  assert.equal(indices[15 * 16 + 15], 0, 'el resto queda transparente');
});

test('romscan: encuentra paletas y tablas de punteros en un cartucho sintético', async () => {
  const { findPalettes, findPointerTables } = await import('../tools/romscan.mjs');
  const rom = syntheticCart();
  // paleta válida: idx0 negro, idx1 blanco, idx2 rojo
  const palOff = 0x2000;
  rom.writeUInt16LE(0x0000, palOff);
  rom.writeUInt16LE(0x7fff, palOff + 2);
  rom.writeUInt16LE(0x001f, palOff + 4);
  for (let i = 3; i < 256; i++) rom.writeUInt16LE((i * 37) & 0x7fff, palOff + i * 2);
  const pals = findPalettes(rom, { limit: 3 });
  assert.ok(pals.some((p) => Math.abs(p.offset - palOff) < 8), 'debe encontrar la paleta sembrada');

  // tabla de 64 punteros válidos a 0x08100000 + i*64
  const tabOff = 0x4000;
  for (let i = 0; i < 64; i++) rom.writeUInt32LE(0x08100000 + i * 64, tabOff + i * 4);
  const tables = findPointerTables(rom, { minRun: 50, limit: 5 });
  assert.ok(tables.some((t) => t.offset === tabOff && t.count === 64), JSON.stringify(tables));
});

test('paleta por cercanía: acepta con umbral y reporta la distancia real', async () => {
  const { mapPaletteToRomNearest } = await import('../tools/tiles.mjs');
  const romPal = [[0, 0, 0, 255], [255, 255, 255, 255], [200, 0, 0, 255]];
  const src = [[205, 5, 5, 255]]; // casi el rojo del ROM
  const ok = mapPaletteToRomNearest(src, romPal, 40);
  assert.equal(ok.missing.length, 0);
  assert.equal(ok.map.get((205 << 16) | (5 << 8) | 5), 2);
  assert.equal(ok.used[0].distance, 15); // |205-200| + 5 + 5

  const strict = mapPaletteToRomNearest(src, romPal, 5);
  assert.equal(strict.missing.length, 1, 'con umbral corto no debe aceptar');
  assert.equal(strict.missing[0].distance, 15);
});

test('paleta por cercanía: nunca usa el índice 0 (transparente)', async () => {
  const { mapPaletteToRomNearest } = await import('../tools/tiles.mjs');
  const romPal = [[0, 0, 0, 255], [10, 10, 10, 255]];
  const black = mapPaletteToRomNearest([[3, 3, 3, 255]], romPal, 40);
  assert.equal(black.map.get((3 << 16) | (3 << 8) | 3), 1, 'el negro debe caer en idx 1, no en el 0');
});

test('el validador acepta una revisión no canónica pero lo dice en voz alta', async () => {
  const { validateRom, ACCEPTED_REVISIONS } = await import('../tools/rom.mjs');
  const rom = syntheticCart();
  // fingimos que esta es una revisión aceptada
  const { createHash } = await import('node:crypto');
  const sha1 = createHash('sha1').update(rom).digest('hex');
  const saved = ACCEPTED_REVISIONS.length;
  ACCEPTED_REVISIONS.push({ sha1, label: 'test', notes: 'tubería de test' });
  try {
    const res = validateRom(rom);
    assert.equal(res.ok, true, res.errors.join('; '));
    assert.ok(res.warnings.some((w) => w.includes('no canónica')));
  } finally {
    ACCEPTED_REVISIONS.length = saved;
  }
});
