// A3.1 — cierra la ambigüedad de la base de la tabla de definiciones de sprite.
//
// La wiki fija el índice 0 en 0x086B6BDC; un escaneo previo de este repo arrancó
// en 0x006B6BD8 y encontró 298 punteros, o sea uno de más. Los dos no pueden ser
// ciertos a la vez. Este chequeo lo decide sobre la imagen, sin escribir nada:
//
//   entrada 0 -> 0x086A89D0  (Airship 1)
//   entrada 6 -> 0x086A8C58  (Android 18)
//
// Si no resuelven, la tabla no está donde dice la wiki y el script falla.
//
// Uso:
//   node tools/spritebase.mjs roms/buusfury.gba

import { readFileSync } from 'node:fs';

export const ROM_BASE = 0x08000000;
export const TABLE = 0x6b6bdc;
export const ALTERNATE = 0x6b6bd8;
export const EXPECTED = {
  0: 0x086a89d0,
  6: 0x086a8c58,
};
export const LABELS = { 0: 'Airship 1', 6: 'Android 18' };

function u32(buf, off) {
  if (off < 0 || off + 4 > buf.length) return null;
  return buf.readUInt32LE(off);
}

/** Lee la entrada `i` de una tabla que arranca en `base`. */
export function entry(buf, base, i) {
  return u32(buf, base + 4 * i);
}

/**
 * Verifica la base de la tabla. Devuelve { ok, base, mismatches, spare }.
 * `spare` describe qué hay en base-4, que es lo que el escaneo anterior contó de más.
 */
export function checkSpriteTableBase(buf) {
  const mismatches = [];
  for (const [idx, want] of Object.entries(EXPECTED)) {
    const got = entry(buf, TABLE, Number(idx));
    if (got !== want) {
      mismatches.push({ index: Number(idx), label: LABELS[idx], want, got });
    }
  }

  // ¿qué es el puntero extra de 0x6B6BD8?
  const prev = entry(buf, ALTERNATE, 0);
  const prevValid = prev !== null && prev >= ROM_BASE && prev < ROM_BASE + buf.length;
  const spare = {
    offset: ALTERNATE,
    value: prev,
    resolves: prevValid,
    note: prevValid
      ? 'apunta dentro de la ROM: es un puntero real, pero no es la entrada 0'
      : 'NO resuelve dentro de la ROM: probablemente es el último word de la estructura anterior',
  };

  return { ok: mismatches.length === 0, base: TABLE, mismatches, spare };
}

/** Cuenta punteros consecutivos que resuelven, desde `base`. */
export function runLength(buf, base, limit = 1024) {
  let n = 0;
  while (n < limit) {
    const v = entry(buf, base, n);
    if (v === null) break;
    if (v < ROM_BASE || v >= ROM_BASE + buf.length) break;
    n++;
  }
  return n;
}

const isCli = process.argv[1] && import.meta.url === `file://${process.argv[1]}`;
if (isCli) {
  const file = process.argv[2];
  if (!file) {
    console.error('uso: node tools/spritebase.mjs <rom.gba>');
    process.exit(2);
  }
  const buf = readFileSync(file);
  const r = checkSpriteTableBase(buf);

  console.log(`imagen: ${file} (${buf.length} B)`);
  console.log(`tabla declarada por la wiki: 0x${TABLE.toString(16)}`);
  console.log('');
  for (const [idx, want] of Object.entries(EXPECTED)) {
    const got = entry(buf, TABLE, Number(idx));
    const ok = got === want;
    console.log(`  ${ok ? '✓' : '✗'} entrada ${idx} (${LABELS[idx]}): esperado 0x${want.toString(16)}, obtenido ${got === null ? 'fuera de rango' : '0x' + got.toString(16)}`);
  }
  console.log('');
  console.log(`corrida de punteros desde 0x${TABLE.toString(16)}: ${runLength(buf, TABLE)}`);
  console.log(`corrida de punteros desde 0x${ALTERNATE.toString(16)}: ${runLength(buf, ALTERNATE)}`);
  console.log(`el word de 0x${ALTERNATE.toString(16)}: ${r.spare.value === null ? 'n/a' : '0x' + r.spare.value.toString(16)} — ${r.spare.note}`);
  console.log('');
  console.log(r.ok ? 'A3.1 PASS: la base es 0x' + TABLE.toString(16) : 'A3.1 FALLO: la tabla NO está donde dice la wiki. No escribir nada.');
  process.exit(r.ok ? 0 : 1);
}
