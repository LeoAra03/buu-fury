// A1.1 — ¿el maestro y el dump archivado son la misma ROM?
//
// Compara dos imágenes byte a byte y clasifica las diferencias en dos clases:
// cabecera GBA (<= 0xC0) y cuerpo del cartucho. La respuesta decide si los
// offsets de docs/MR_SATAN.md transfieren al maestro o si hay que re-derivarlos.
//
// No hay categoría "padding": más allá del último byte de contenido el relleno
// de un cartucho GBA es 0xFF, así que una diferencia ahí es una escritura real,
// no ruido. Contarla como cuerpo es lo correcto.
//
// Uso:
//   node tools/romdiff.mjs maestro.gba archivada.gba
//   node tools/romdiff.mjs --json maestro.gba archivada.gba

import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

export const HEADER_BYTES = 0xc0;

export function sha1(buf) {
  return createHash('sha1').update(buf).digest('hex');
}

export function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (~c >>> 0).toString(16).padStart(8, '0');
}

/**
 * Diff clasificado de dos imágenes.
 * Devuelve { same, total, header, body, firstDiffs, sizeMismatch, sizeA, sizeB }.
 */
export function classifyDiff(a, b) {
  const sizeMismatch = a.length !== b.length;
  const n = Math.min(a.length, b.length);

  let total = 0;
  let header = 0;
  let body = 0;
  const firstDiffs = [];

  for (let i = 0; i < n; i++) {
    if (a[i] === b[i]) continue;
    total++;
    if (i < HEADER_BYTES) header++;
    else body++;
    if (firstDiffs.length < 24) firstDiffs.push(i);
  }

  return {
    same: total === 0 && !sizeMismatch,
    total,
    header,
    body,
    firstDiffs,
    sizeMismatch,
    sizeA: a.length,
    sizeB: b.length,
  };
}

/**
 * Interpreta el resultado de classifyDiff: qué implica para los offsets.
 * Esto es el discriminador de A1.1, en una función, para que no dependa de
 * leer la salida a ojo.
 */
export function interpret(diff) {
  if (diff.sizeMismatch) {
    return {
      verdict: 'revisiones-distintas',
      reason: `tamaños distintos (${diff.sizeA} vs ${diff.sizeB}): no es un simple cambio de cabecera`,
      offsetsTransfer: false,
    };
  }
  if (diff.total === 0) {
    return {
      verdict: 'identicas',
      reason: 'mismos bytes: los offsets transfieren tal cual',
      offsetsTransfer: true,
    };
  }
  if (diff.body === 0) {
    return {
      verdict: 'solo-cabecera',
      reason: `${diff.total} bytes distintos, todos en la cabecera: misma ROM, distinto header`,
      offsetsTransfer: true,
    };
  }
  return {
    verdict: 'revisiones-distintas',
    reason: `${diff.body} bytes distintos en el cuerpo: no es la misma ROM; los offsets medidos en la otra son hipótesis`,
    offsetsTransfer: false,
  };
}

const isCli = process.argv[1] && import.meta.url === `file://${process.argv[1]}`;
if (isCli) {
  const args = process.argv.slice(2);
  const json = args.includes('--json');
  const files = args.filter((a) => !a.startsWith('--'));
  if (files.length !== 2) {
    console.error('uso: node tools/romdiff.mjs [--json] <a.gba> <b.gba>');
    process.exit(2);
  }
  const [pa, pb] = files;
  const a = readFileSync(pa);
  const b = readFileSync(pb);
  const diff = classifyDiff(a, b);
  const verdict = interpret(diff);

  if (json) {
    console.log(JSON.stringify({
      a: { path: pa, size: a.length, sha1: sha1(a), crc32: crc32(a) },
      b: { path: pb, size: b.length, sha1: sha1(b), crc32: crc32(b) },
      diff,
      verdict,
    }, null, 2));
  } else {
    console.log(`A  ${pa}`);
    console.log(`   ${a.length} B  crc32 ${crc32(a).toUpperCase()}  sha1 ${sha1(a)}`);
    console.log(`B  ${pb}`);
    console.log(`   ${b.length} B  crc32 ${crc32(b).toUpperCase()}  sha1 ${sha1(b)}`);
    console.log('');
    console.log(`bytes distintos: ${diff.total}`);
    console.log(`   cabecera (<= 0x${HEADER_BYTES.toString(16)}): ${diff.header}`);
    console.log(`   cuerpo:                ${diff.body}`);
    if (diff.firstDiffs.length) {
      console.log(`   primeros: ${diff.firstDiffs.map((o) => '0x' + o.toString(16)).join(' ')}`);
    }
    console.log('');
    console.log(`veredicto: ${verdict.verdict}`);
    console.log(`   ${verdict.reason}`);
    console.log(`   ¿los offsets transfieren? ${verdict.offsetsTransfer ? 'SÍ' : 'NO'}`);
  }
  process.exit(verdict.offsetsTransfer ? 0 : 1);
}
