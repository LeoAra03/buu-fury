#!/usr/bin/env node
// Desensamblador de la máquina de bytecode de Buu's Fury.
//
// Todo lo de abajo está derivado de los bytes del ROM del usuario, no de la
// documentación de la comunidad: el intérprete vive en 0x08004038, su tabla de
// 31 handlers en 0x080554C0 (punteros con el bit 0 puesto, hay que limpiarlo) y
// los handlers `call` indexan dos tablas de 283 entradas:
//
//   A (valores, produce)  0x08055098
//   B (acciones, consume) 0x08055478
//
// El bytecode es un flujo de bytes con una pila de enteros. Los índices de
// opcode son los que la tabla despacha, así que lo que sigue es observación,
// no convención: 0x02 toma un byte y llama A[n], 0x11 termina.

import fs from 'node:fs';
import { getEntry, resolve } from './offsets.mjs';

export const VM = {
  interpreter: resolve('vm.interp'),
  handlerTable: resolve('vm.opcodes'),
  handlerCount: getEntry('vm.opcodes').count,
  tableA: resolve('vm.callbank.a'),
  tableB: resolve('vm.callbank.b'),
  tableCount: getEntry('vm.callbank.a').count,
};

/** Nombres que el desensamblado de los handlers permite afirmar. */
export const OPCODES = {
  0x00: { name: 'push8', operands: 'byte' },
  0x01: { name: 'pushvar', operands: 'varint' },
  0x02: { name: 'callA', operands: 'byte' },
  0x03: { name: 'callA_drop', operands: 'byte' },
  0x04: { name: 'and' },
  0x05: { name: 'or' },
  0x06: { name: 'neg' },
  0x07: { name: 'add' },
  0x08: { name: 'sub' },
  0x09: { name: 'mul' },
  0x0a: { name: 'div' },
  0x0b: { name: 'eq' },
  0x0c: { name: 'ne' },
  0x0d: { name: 'gt' },
  0x0e: { name: 'ge' },
  0x0f: { name: 'lt' },
  0x10: { name: 'le' },
  0x11: { name: 'end' },
  0x12: { name: 'jump', operands: 'rel8' },
  0x13: { name: 'jump_if_false', operands: 'rel8' },
  0x14: { name: 'drop' },
  0x15: { name: 'callA15', operands: 'byte' },
  0x16: { name: 'callA16', operands: 'byte' },
  0x17: { name: 'callA17', operands: 'byte' },
  0x18: { name: 'callA18', operands: 'byte' },
  0x19: { name: 'callA19', operands: 'byte' },
  0x1a: { name: 'callA1a', operands: 'byte' },
  0x1b: { name: 'aux_push' },
  0x1c: { name: 'aux_test' },
  0x1d: { name: 'aux_1d' },
  0x1e: { name: 'aux_pop' },
};

/** Nombre legible de las rutinas A que ya identificamos por su cuerpo. */
export const KNOWN_A = {
  115: 'ShowMessage (5 args: msg, ?, ?, ?, ?)',
  200: 'PushPlayerLevel',
  213: 'PushMessageId',
  233: 'AddXpToActive',
  234: 'AddXpToPartyMember',
  243: 'SetPartyMemberLevel(level, member)',
};

function readVarint(rom, pc) {
  let value = 0;
  for (let guard = 0; guard < 5; guard += 1) {
    const byte = rom[pc];
    if (byte === undefined) return { value, next: pc };
    pc += 1;
    value = (value << 7) | (byte & 0x7f);
    if ((byte & 0x80) === 0) break;
  }
  // bit bajo = signo, resto = magnitud / 2 (ver handler 0x01)
  const magnitude = value >> 1;
  return { value: value & 1 ? -magnitude : magnitude, next: pc };
}

/**
 * Desensambla hasta `end` (exclusivo) o hasta un terminador.
 * @param {Buffer} rom
 * @param {number} start offset de archivo
 * @param {number} [end] offset de archivo
 * @returns {{ offset: number, opcode: number, name: string, operand?: number, size: number }[]}
 */
export function disassemble(rom, start, end = rom.length) {
  const out = [];
  let pc = start;
  while (pc < end) {
    const opcode = rom[pc];
    const spec = OPCODES[opcode];
    if (!spec) {
      out.push({ offset: pc, opcode, name: `unknown_0x${opcode.toString(16)}`, size: 1 });
      pc += 1;
      continue;
    }
    if (spec.operands === 'byte') {
      out.push({ offset: pc, opcode, name: spec.name, operand: rom[pc + 1], size: 2 });
      pc += 2;
    } else if (spec.operands === 'rel8') {
      out.push({ offset: pc, opcode, name: spec.name, operand: rom[pc + 1], size: 2 });
      pc += 2;
    } else if (spec.operands === 'varint') {
      const { value, next } = readVarint(rom, pc + 1);
      out.push({ offset: pc, opcode, name: spec.name, operand: value, size: next - pc });
      pc = next;
    } else {
      out.push({ offset: pc, opcode, name: spec.name, size: 1 });
      pc += 1;
    }
    if (opcode === 0x11) break;
  }
  return out;
}

export function format(instructions) {
  return instructions
    .map((i) => {
      const op = i.opcode === undefined ? '' : `0x${i.opcode.toString(16).padStart(2, '0')}`;
      const operand = i.operand === undefined ? '' : ` ${i.operand} (0x${i.operand.toString(16)})`;
      const know = i.name === 'callA' && KNOWN_A[i.operand] ? `   ; ${KNOWN_A[i.operand]}` : '';
      return `  ${i.offset.toString(16).padStart(6, '0')}  ${op.padEnd(4)} ${i.name}${operand}${know}`;
    })
    .join('\n');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [, , romPath, startArg, endArg] = process.argv;
  if (!romPath || startArg === undefined) {
    console.error('uso: node tools/script-vm.mjs <rom.gba> <offset> [end]');
    process.exit(2);
  }
  const rom = fs.readFileSync(romPath);
  const start = Number(startArg);
  const end = endArg === undefined ? rom.length : Number(endArg);
  console.log(format(disassemble(rom, start, end)));
}
