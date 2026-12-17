#!/usr/bin/env node
// Registro único de offsets del pipeline.
//
// Todo tool que lea un offset lo importa de acá. Un offset que no tiene
// procedencia (método, fecha, evidencia y confianza) no compila: escribe el
// byte equivocado y produce un ROM que arranca y se rompe veinte minutos
// después. Este archivo valida el registro antes de que el resto del pipeline
// confíe en él.
//
// Uso:
//   node tools/offsets.mjs --check     valida y sale 1 si hay entradas sin procedencia
//   node tools/offsets.mjs --list      tabla de entradas
//   node tools/offsets.mjs --id <id>   imprime la entrada como JSON

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const OFFSETS_PATH = path.join(ROOT, 'state', 'offsets.json');

const ADDR_RE = /^0x[0-9a-fA-F]{6,8}$/;
const SHA1_RE = /^[0-9a-f]{40}$/i;

export const OFFSETS = JSON.parse(fs.readFileSync(OFFSETS_PATH, 'utf8'));
export const ENTRIES = OFFSETS.entries ?? [];
export const BANKS = OFFSETS.banks ?? [];

/** Problemas estructurales/de procedencia de un registro de offsets. */
/**
 * Valida el registro de offsets. Por defecto, comprobaciones estructurales
 * (forma, ids, direcciones, provenance) — ahí vive la compuerta de
 * assert-invariants. Con `{ strict: true }` (offsets:check, writers) se exige
 * además el estado de derivación: base_sha1 == base.sha1, verified:true y las
 * tres confirmaciones del protocolo A3. Durante una re-derivación el registro
 * está marcado y el modo estricto falla a propósito, entrada por entrada.
 */
export function validateOffsets(data = OFFSETS, { strict = false } = {}) {
  const problems = [];

  if (data.schema !== 'log4-offsets/v1') {
    problems.push(`schema inesperado: ${JSON.stringify(data.schema)} (se esperaba log4-offsets/v1)`);
  }

  const base = data.base;
  if (!base || !SHA1_RE.test(base.sha1 ?? '')) {
    problems.push('base.sha1 falta o no es un SHA-1 de 40 caracteres');
  }
  if (!Number.isInteger(base?.size) || base.size <= 0) {
    problems.push('base.size falta o no es un entero positivo');
  }
  if (typeof base?.code !== 'string' || !base.code) {
    problems.push('base.code falta');
  }

  if (!Array.isArray(data.entries)) {
    problems.push('entries no es un arreglo');
    return problems;
  }

  const seen = new Set();
  for (const entry of data.entries) {
    const id = entry?.id ?? '<sin id>';
    if (typeof entry?.id !== 'string' || !entry.id) {
      problems.push('entrada sin id');
      continue;
    }
    if (seen.has(entry.id)) problems.push(`id duplicado: ${entry.id}`);
    seen.add(entry.id);

    if (!ADDR_RE.test(entry.addr ?? '')) {
      problems.push(`${entry.id}: dirección inválida ${JSON.stringify(entry.addr)} (se esperaba 0x… de 6–8 dígitos)`);
    }
    if (typeof entry.kind !== 'string' || !entry.kind) {
      problems.push(`${entry.id}: falta kind`);
    }
    if (entry.count !== undefined && (!Number.isInteger(entry.count) || entry.count < 0)) {
      problems.push(`${entry.id}: count inválido`);
    }
    if (entry.stride !== undefined && (!Number.isInteger(entry.stride) || entry.stride <= 0)) {
      problems.push(`${entry.id}: stride inválido`);
    }

    const prov = entry.provenance;
    if (!prov || typeof prov !== 'object') {
      problems.push(`${entry.id}: sin provenance`);
      continue;
    }
    if (typeof prov.method !== 'string' || !prov.method) {
      problems.push(`${entry.id}: provenance.method vacío`);
    } else if (prov.method === 'pending') {
      problems.push(`${entry.id}: método pending (aún no derivado)`);
    }
    if (typeof prov.confidence !== 'string' || !prov.confidence) {
      problems.push(`${entry.id}: provenance.confidence vacío`);
    } else if (prov.confidence === 'unknown') {
      problems.push(`${entry.id}: confidence unknown`);
    }

    if (strict) {
      // Base de derivación: una entrada sin base_sha1 o derivada de otra
      // revisión no compila (orden de trabajo 1.2: no se mezclan revisiones).
      const baseSha1 = data.base?.sha1;
    if (typeof entry.base_sha1 !== 'string' || !/^[0-9a-f]{40}$/.test(entry.base_sha1)) {
      problems.push(`${entry.id}: falta base_sha1 (revisión sobre la que se derivó)`);
    } else if (baseSha1 && entry.base_sha1 !== baseSha1) {
      problems.push(`${entry.id}: derivado de ${entry.base_sha1.slice(0, 12)}…, no de la base ${baseSha1.slice(0, 12)}… — re-derivar antes de usar`);
    }
    if (entry.verified !== true) {
      problems.push(`${entry.id}: verified !== true (pendiente de re-derivación con tres confirmaciones)`);
    }
    const conf = prov.confirmations;
    if (!conf || typeof conf !== 'object') {
      problems.push(`${entry.id}: sin confirmaciones (pattern/reference/structure)`);
    } else {
      for (const k of ['pattern', 'reference', 'structure']) {
        if (typeof conf[k] !== 'string' || !conf[k].trim()) {
          problems.push(`${entry.id}: confirmación "${k}" vacía`);
        }
      }
      }
    }
  }

  return problems;
}

/** Lanza si el registro no es usable. Los writers lo llaman antes de tocar bytes. */
export function assertProvenance(data = OFFSETS) {
  const problems = validateOffsets(data, { strict: true });
  if (problems.length) {
    throw new Error(`state/offsets.json no compila:\n  - ${problems.join('\n  - ')}`);
  }
  return true;
}

export function getEntry(id) {
  const entry = ENTRIES.find((e) => e.id === id);
  if (!entry) throw new Error(`Offset desconocido: ${id}`);
  return entry;
}

/** Devuelve la dirección como entero, o lanza si el offset no está verificado. */
export function resolve(id) {
  const entry = getEntry(id);
  if (!ADDR_RE.test(entry.addr ?? '')) {
    throw new Error(`Offset ${id}: dirección inválida ${JSON.stringify(entry.addr)}`);
  }
  const prov = entry.provenance;
  const problems = [];
  if (!prov || typeof prov.method !== 'string' || !prov.method || prov.method === 'pending') {
    problems.push('sin método de derivación');
  }
  if (!prov || typeof prov.confidence !== 'string' || !prov.confidence || prov.confidence === 'unknown') {
    problems.push('confianza unknown');
  }
  if (problems.length) throw new Error(`Offset ${id} no verificado: ${problems.join('; ')}`);
  return parseInt(entry.addr, 16);
}

export function check(data = OFFSETS) {
  const problems = validateOffsets(data, { strict: true });
  const banks = data.banks ?? [];
  return {
    ok: problems.length === 0,
    problems,
    banks: {
      total: banks.length,
      usable: banks.filter((b) => b.usable === true).length,
      broken: banks.filter((b) => b.usable === false).length,
      unknown: banks.filter((b) => b.usable == null).length,
    },
  };
}

function usage() {
  return [
    'uso: node tools/offsets.mjs [--check|--list|--id <id>]',
    '',
    '  --check        valida el registro y sale 1 si hay entradas sin procedencia',
    '  --list         tabla de entradas ordenada por dirección',
    '  --id <id>      imprime una entrada como JSON',
    '',
    'Un offset sin procedencia no compila: se deriva con tools/romscan.mjs y se registra',
    'con método, fecha, evidencia y confidence antes de usarlo.',
  ].join('\n');
}

function main(argv) {
  const args = argv.filter((a) => !a.startsWith('-'));
  const flag = argv.find((a) => a.startsWith('--'));

  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(usage());
    return 0;
  }

  if (flag === '--check') {
    const res = check();
    console.log(`offsets  ${ENTRIES.length} entradas · ${BANKS.length} bancos declarados`);
    if (res.problems.length) {
      console.error('\nOFFSETS INVALIDOS');
      for (const p of res.problems) console.error('  - ' + p);
      console.error('\nUn offset sin evidencia no compila. Derívalo con tools/romscan.mjs y registra');
      console.error('método, fecha, evidencia y confidence antes de usarlo.');
      return 1;
    }
    console.log(`  ok  ${ENTRIES.length}/${ENTRIES.length} entradas con procedencia verificada`);
    console.log(`  bancos: ${res.banks.usable} usable · ${res.banks.broken} broken · ${res.banks.unknown} sin evaluar`);
    return 0;
  }

  if (flag === '--list') {
    const sorted = [...ENTRIES].sort((a, b) => parseInt(a.addr, 16) - parseInt(b.addr, 16));
    console.log('ID\tDIRECCIÓN\tKIND\tCONTEO\tSTRIDE\tMÉTODO\tCONFIANZA');
    for (const e of sorted) {
      console.log([e.id, e.addr, e.kind, e.count ?? '', e.stride ?? '', e.provenance?.method ?? '', e.provenance?.confidence ?? ''].join('\t'));
    }
    return 0;
  }

  if (flag === '--id') {
    const id = args[0];
    if (!id) {
      console.error('uso: node tools/offsets.mjs --id <id>');
      return 2;
    }
    console.log(JSON.stringify(getEntry(id), null, 2));
    return 0;
  }

  const res = check();
  console.log(`offsets  ${ENTRIES.length} entradas · ${BANKS.length} bancos declarados`);
  if (res.problems.length) {
    console.error('Hay entradas sin procedencia. Usa --list para revisarlas.');
    return 1;
  }
  console.log('registro válido. Usa --list o --id <id> para consultar una entrada.');
  return 0;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  process.exit(main(process.argv.slice(2)));
}
