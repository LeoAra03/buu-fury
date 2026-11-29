import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  applyPatch, buildScript, buildNpcRecord, sha1, BASE_SHA1,
  SCRATCH, ENTITY_ARRAY, A, OP,
} from '../tools/mrsatan.mjs';
import { disassemble, KNOWN_A } from '../tools/script-vm.mjs';

const ROM_PATH = path.join(import.meta.dirname, '..', 'roms', 'buusfury.gba');
const hasRom = fs.existsSync(ROM_PATH);

test('el guion empuja un mensaje y termina', () => {
  const script = buildScript({ nameOffset: 0, hintOffset: 0 });
  assert.equal(script[0], OP.push8);
  assert.equal(script[script.length - 1], OP.end);
  assert.ok([...script].includes(OP.callA));
});

test('el registro de NPC usa el layout observado', () => {
  const b = buildNpcRecord({ fn0: 0x0800a223, spriteId: 137, x: 220, y: 96, eventPtr: 0x08000000, selfPtr: 0x08074cc0 });
  assert.equal(b.length, 36);
  assert.equal(b.readUInt32LE(0x00), 0x0800a223);
  assert.equal(b.readUInt32LE(0x04), 0);
  assert.equal(b.readUInt16LE(0x0e), 137, 'el id de sprite va en el halfword alto de +0x0c');
  assert.equal(b.readUInt32LE(0x08), 0x08017da3, 'la fábrica va en +0x08, no en +0x00');
  assert.equal(b.readUInt32LE(0x10), (96 << 16) | 220);
  assert.equal(b.readUInt32LE(0x18), 5);
  assert.equal(b.readUInt32LE(0x1c), 1);
});

test('las rutinas A que el parche usa están identificadas', () => {
  assert.equal(A.levelUp, 243);
  assert.match(KNOWN_A[A.levelUp], /Level/);
  assert.equal(A.message, 115);
});

test('el parche rechaza cualquier ROM que no sea la del usuario', () => {
  const fake = Buffer.alloc(16 * 1024 * 1024);
  assert.throws(() => applyPatch(fake), /SHA-1/);
  assert.equal(BASE_SHA1.length, 40);
});

test('el parche es aditivo: solo escribe en el hueco y en el puntero nuevo', { skip: !hasRom }, () => {
  const rom = fs.readFileSync(ROM_PATH);
  const { rom: patched } = applyPatch(rom);
  assert.equal(patched.length, rom.length);
  const changed = [];
  for (let i = 0; i < rom.length; i += 1) if (rom[i] !== patched[i]) changed.push(i);
  assert.ok(changed.length > 0, 'el parche tiene que escribir algo');
  const holeEnd = SCRATCH + 1840;
  const outside = changed.filter((i) => !(i >= SCRATCH && i < holeEnd)
    && !(i >= ENTITY_ARRAY && i < ENTITY_ARRAY + 16));
  assert.deepEqual(outside, [], 'escribió fuera del hueco y del arreglo de entidades');
  assert.ok(sha1(patched) !== sha1(rom));
});

test('el guion nuevo se desensambla con la VM', { skip: !hasRom }, () => {
  const rom = fs.readFileSync(ROM_PATH);
  const { rom: patched, addresses } = applyPatch(rom);
  const ops = disassemble(patched, addresses.scriptAt, addresses.scriptAt + 64);
  assert.equal(ops[0].name, 'push8');
  assert.equal(ops[ops.length - 1].name, 'end');
  assert.ok(ops.every((o) => o.name !== 'unknown_0x' ? true : false), 'ningún opcode desconocido');
});
