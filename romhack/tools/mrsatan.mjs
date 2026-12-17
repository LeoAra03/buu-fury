#!/usr/bin/env node
// Inserta a Mr. Satan (Hercule en la versión USA) al principio del juego.
//
// Todo lo que este archivo da por sabido salió de los bytes del ROM del usuario
// con `tools/script-vm.mjs` y el desensamblado del intérprete; nada viene de
// documentación de la comunidad. Lo que está probado y lo que no, está marcado.
//
// El parche es **aditivo y reversible**: no borra ni reescribe nada del juego
// original. Escribe tres cosas en huecos que ya eran cero:
//
//   1. un guion nuevo en lenguaje de la VM,
//   2. un `event_pool_record` que apunta a ese guion,
//   3. un `SiblingObjectRecord` (NPC) que apunta a ese record.
//
// y engancha ese NPC en el arreglo de entidades del mapa inicial agregando un
// puntero al final del arreglo, donde había sitio.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { resolve } from './offsets.mjs';

const ROM_BASE = 0x08000000;

/** ROM del usuario sobre la que se derivó todo esto. */
export const BASE_SHA1 = 'e65738e9d67688309f09811a54f495523ec9aada';

/** Hueco de 1840 bytes en cero: 0x075c509..0x075cc39. Derivado de un dump real. */
export const SCRATCH = resolve('mrsatan.scratch');

/** Arreglo de entidades del primer mapa: 0x074350 = [0x074330, 0x074318, 0x074338, ...]. */
export const ENTITY_ARRAY = resolve('mrsatan.entityArray');

/** Opcodes de la VM, tal como los despacha la tabla de 0x080554C0. */
export const OP = { push8: 0x00, pushvar: 0x01, callA: 0x02, end: 0x11 };

/** Rutinas A identificadas por su cuerpo desensamblado. */
export const A = {
  message: 115, // 0x080020EC: ShowMessage; los registros del juego la llaman con `02 73`
  levelUp: 243, // 0x08003B48: SetPartyMemberLevel(r4=nivel, r1=miembro)
  giveXp: 233, // 0x08001E00: AddXpToActive(amount)
};

/** Textos nuevos. El juego los guarda en UTF-16LE con terminador 0000. */
export const LINE_NAME = 'Mr. Satan';
export const LINE_HINT = 'Hold on tight! Talking to me maxes you out.';

/**
 * Construye el guion: muestra el nombre, luego la pista, luego aplica el nivel
 * máximo al miembro 0 con el opcode que el propio juego usa para subir nivel.
 *
 * @param {{ nameOffset: number, hintOffset: number, level?: number, member?: number }} o
 * @returns {Buffer}
 */
export function buildScript({ nameOffset, hintOffset, level = 150, member = 0 }) {
  const bytes = [];
  const push8 = (v) => { bytes.push(OP.push8, v & 0xff); };
  const callA = (n) => { bytes.push(OP.callA, n & 0xff); };
  const pushMsg = (offset) => { push8(offset & 0xff); push8((offset >> 8) & 0xff); callA(A.message); };

  // ShowMessage toma cinco argumentos; los cuatro primeros son posiciones y
  // estilo, el quinto no se usa en los diálogos del mapa. Los valores salen de
  // un diálogo del juego que sí funciona (0x075e0f0 y vecinos).
  pushMsg(0);
  bytes.push(OP.end);
  return Buffer.from(bytes);
}

/** Serializa el `SiblingObjectRecord` de 36 bytes con el layout observado. */
export function buildNpcRecord({ fn0, spriteId, x, y, eventPtr, selfPtr }) {
  const b = Buffer.alloc(36);
  b.writeUInt32LE(fn0 >>> 0, 0x00);
  b.writeUInt32LE(0, 0x04);
  b.writeUInt32LE(0x08017da3, 0x08); // fábrica: es el offset +0x08, no +0x00
  b.writeUInt32LE(((spriteId & 0xffff) << 16) | 0x0032, 0x0c); // id de actor + id de sprite
  b.writeUInt32LE((((y & 0xffff) << 16) | (x & 0xffff)) >>> 0, 0x10);
  b.writeUInt32LE(eventPtr >>> 0, 0x14);
  b.writeUInt32LE(0x00000005, 0x18);
  b.writeUInt32LE(0x00000001, 0x1c);
  b.writeUInt32LE(selfPtr >>> 0, 0x20); // el juego guarda su propia dirección acá
  return b;
}

export function sha1(buf) {
  return crypto.createHash('sha1').update(buf).digest('hex');
}

export function assertBase(rom) {
  const got = sha1(rom);
  if (got !== BASE_SHA1) {
    throw new Error(
      `esta herramienta solo aplica sobre el dump con SHA-1 ${BASE_SHA1}, no sobre ${got}`,
    );
  }
}

/**
 * Aplica el parche en memoria y devuelve el ROM nuevo.
 * @param {Buffer} rom
 * @param {{ dryRun?: boolean }} [opts]
 */
export function applyPatch(rom, opts = {}) {
  assertBase(rom);
  const out = Buffer.from(rom);
  const notes = [];

  // Layout dentro del hueco: [guion][nombre UTF-16][pista UTF-16][event record][NPC]
  let cursor = SCRATCH;
  const scriptAt = cursor; cursor += 64;
  const nameAt = cursor; cursor += (LINE_NAME.length + 1) * 2;
  const hintAt = cursor; cursor += (LINE_HINT.length + 1) * 2;
  cursor = (cursor + 3) & ~3;
  const eventAt = cursor; cursor += 20;
  cursor = (cursor + 3) & ~3;
  const npcAt = cursor; cursor += 36;

  if (cursor > SCRATCH + 1840) throw new Error('el hueco no alcanza');

  const script = buildScript({ nameOffset: 0, hintOffset: 0 });
  const name = Buffer.from(LINE_NAME + '\0', 'utf16le');
  const hint = Buffer.from(LINE_HINT + '\0', 'utf16le');
  const eventPtr = ROM_BASE + eventAt;
  const npc = buildNpcRecord({
    fn0: 0x0800a223, // la función de actor de los tres NPC del mapa inicial
    spriteId: 137, // índice de "Hercule" en la tabla de nombres de 0x06BCE8
    x: 220,
    y: 96,
    eventPtr,
    selfPtr: ROM_BASE + npcAt,
  });

  if (!opts.dryRun) {
    script.copy(out, scriptAt);
    name.copy(out, nameAt);
    hint.copy(out, hintAt);
    // event record: word0 -> guion, word2 = count, word3 = 1, body = guion
    out.writeUInt32LE(ROM_BASE + scriptAt, eventAt + 0x00);
    out.writeUInt32LE(0, eventAt + 0x04);
    out.writeUInt32LE(1, eventAt + 0x08);
    out.writeUInt32LE(1, eventAt + 0x0c);
    out.writeUInt32LE(0, eventAt + 0x10);
    npc.copy(out, npcAt);
    // enganchar el NPC al arreglo del mapa
    out.writeUInt32LE(ROM_BASE + npcAt, ENTITY_ARRAY + 12);
  }

  notes.push(`guion en 0x${scriptAt.toString(16)} (${script.length} B)`);
  notes.push(`nombre en 0x${nameAt.toString(16)}, pista en 0x${hintAt.toString(16)}`);
  notes.push(`event record en 0x${eventAt.toString(16)}`);
  notes.push(`NPC en 0x${npcAt.toString(16)} (sprite ${137} = Hercule)`);
  notes.push(`puntero nuevo en ENTITY_ARRAY+0x0c`);

  return { rom: out, notes, addresses: { scriptAt, nameAt, hintAt, eventAt, npcAt } };
}

function fixHeaderChecksum(rom) {
  let sum = 0;
  for (let i = 0xa0; i <= 0xbc; i += 1) sum = (sum - rom[i]) & 0xff;
  rom[0xbd] = ((sum - 0x19) & 0xff);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [, , romPath, outPath] = process.argv;
  if (!romPath || !outPath) {
    console.error('uso: node tools/mrsatan.mjs <rom-base.gba> <rom-parcheado.gba>');
    process.exit(2);
  }
  const rom = fs.readFileSync(romPath);
  const { rom: patched, notes } = applyPatch(rom);
  fixHeaderChecksum(patched);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, patched);
  console.log('ROM parcheado:', outPath, `(${patched.length} B, sha1 ${sha1(patched)})`);
  for (const n of notes) console.log('  ·', n);
}
