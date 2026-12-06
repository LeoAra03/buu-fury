// Gates de regresión G5a–G5c, deterministas y sin depender de IA de enemigos.
//
// G5b: toda región de ROM no declarada como sobrescritura debe ser idéntica al
//      maestro limpio.
// G5c: los bytes distintos deben ser SUBCONJUNTO de las regiones declaradas.
// G5a: requiere frames de emulador; se apoya en tools/bootcheck.mjs y se
//      registra aparte (ver docs/CAMPAIGNS.md §8).
//
// Este script es el que decide si un parche "no rompe nada". No mira capturas:
// compara bytes.
//
// Uso:
//   node tools/regression.mjs maestro.gba parcheado.gba overrides.json
//
// overrides.json:
//   { "overwrites": [ { "offset": 478400, "len": 36, "reason": "NPC nuevo" } ] }

import { readFileSync } from 'node:fs';
import { classifyDiff, sha1 } from './romdiff.mjs';

/** Normaliza una sobrescritura a {start, end}. */
export function toRange(o) {
  const start = typeof o.offset === 'string' ? parseInt(o.offset, 16) : o.offset;
  if (!Number.isInteger(start) || start < 0) throw new Error(`offset inválido: ${JSON.stringify(o.offset)}`);
  const len = o.len ?? o.length;
  if (!Number.isInteger(len) || len <= 0) throw new Error(`len inválido en 0x${start.toString(16)}`);
  return { start, end: start + len, reason: o.reason ?? '(sin motivo declarado)' };
}

export function mergeRanges(ranges) {
  const sorted = [...ranges].sort((a, b) => a.start - b.start);
  const out = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    if (last && r.start <= last.end) last.end = Math.max(last.end, r.end);
    else out.push({ ...r });
  }
  return out;
}

export function inside(pos, ranges) {
  return ranges.some((r) => pos >= r.start && pos < r.end);
}

/**
 * Compara dos imágenes contra una lista de sobrescrituras declaradas.
 * Devuelve { ok, diff, declared, undeclared: [...], missing: [...], problems }.
 *
 *  - undeclared: posiciones que cambiaron fuera de toda región declarada  (falla G5c)
 *  - missing:    regiones declaradas que NO cambiaron (aviso: sobra declaración)
 */
export function checkRegression(master, patched, overwrites = []) {
  const ranges = mergeRanges(overwrites.map(toRange));
  const problems = [];

  if (master.length !== patched.length) {
    problems.push(`tamaños distintos: ${master.length} vs ${patched.length}`);
  }

  const diff = classifyDiff(master, patched);
  const undeclared = [];
  const touched = new Set();

  const n = Math.min(master.length, patched.length);
  for (let i = 0; i < n; i++) {
    if (master[i] === patched[i]) continue;
    const hit = ranges.find((r) => i >= r.start && i < r.end);
    if (hit) touched.add(hit.start);
    else if (undeclared.length < 64) undeclared.push(i);
  }

  // Cuenta total aparte del recorte de la lista.
  let undeclaredCount = 0;
  for (let i = 0; i < n; i++) {
    if (master[i] !== patched[i] && !inside(i, ranges)) undeclaredCount++;
  }

  if (undeclaredCount > 0) {
    problems.push(`${undeclaredCount} bytes cambiaron fuera de las regiones declaradas (G5c)`);
  }

  const missing = ranges.filter((r) => !touched.has(r.start));

  return {
    ok: problems.length === 0,
    diff,
    declared: ranges,
    undeclaredCount,
    undeclared,
    missing,
    problems,
  };
}

/** G5b: las regiones no declaradas son idénticas. Se deriva de checkRegression. */
export function untouchedRegionsEqual(master, patched, overwrites = []) {
  return checkRegression(master, patched, overwrites).undeclaredCount === 0;
}

const isCli = process.argv[1] && import.meta.url === `file://${process.argv[1]}`;
if (isCli) {
  const [, , masterPath, patchedPath, overridesPath] = process.argv;
  if (!masterPath || !patchedPath) {
    console.error('uso: node tools/regression.mjs <maestro.gba> <parcheado.gba> [overrides.json]');
    process.exit(2);
  }
  const master = readFileSync(masterPath);
  const patched = readFileSync(patchedPath);
  const overrides = overridesPath ? JSON.parse(readFileSync(overridesPath, 'utf8')) : { overwrites: [] };
  const r = checkRegression(master, patched, overrides.overwrites ?? []);

  console.log(`maestro   ${masterPath}  sha1 ${sha1(master)}`);
  console.log(`parcheado ${patchedPath}  sha1 ${sha1(patched)}`);
  console.log('');
  console.log(`bytes distintos en total: ${r.diff.total}`);
  console.log(`regiones declaradas: ${r.declared.length}`);
  for (const g of r.declared) {
    const changed = r.missing.some((m) => m.start === g.start) ? 'SIN CAMBIOS' : 'tocada';
    console.log(`   0x${g.start.toString(16)}..0x${(g.end - 1).toString(16)} (${g.end - g.start} B) ${changed} — ${g.reason}`);
  }
  console.log('');
  console.log(`fuera de lo declarado: ${r.undeclaredCount} bytes`);
  if (r.undeclared.length) {
    console.log(`   primeros: ${r.undeclared.slice(0, 16).map((o) => '0x' + o.toString(16)).join(' ')}`);
  }
  for (const m of r.missing) {
    console.log(`   ! región declarada sin cambios: 0x${m.start.toString(16)} — ${m.reason}`);
  }
  console.log('');
  if (r.ok) {
    console.log('G5b/G5c PASS: todo cambio está declarado y nada más se movió.');
  } else {
    console.log('G5b/G5c FALLO:');
    for (const p of r.problems) console.log(`  · ${p}`);
  }
  process.exit(r.ok ? 0 : 1);
}
