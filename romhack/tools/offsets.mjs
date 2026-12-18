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
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { getConfiguredBase, readBaseProfile } from './base.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const OFFSETS_PATH = path.join(ROOT, 'state', 'offsets.json');

const ADDR_RE = /^0x[0-9a-fA-F]{6,8}$/;
const SHA1_RE = /^[0-9a-f]{40}$/i;

export const A3_OFFSET_IDS = Object.freeze([
  'sprite.defs', 'tiles.banks', 'events.pool', 'pal.bg', 'pal.sprite',
  'vm.interp', 'vm.opcodes', 'vm.callbank.a', 'vm.callbank.b', 'table.xp',
  'art.licenseImage', 'mrsatan.scratch', 'mrsatan.entityArray',
]);

/** La revisión activa proviene de state/roms.json, no de un hash del tool. */
export function canonicalBase(root = ROOT) {
  const problems = [];
  let base = null;
  let profile = null;
  let manifestSha1 = null;
  try {
    base = getConfiguredBase(root);
  } catch (error) {
    problems.push(error.message);
  }
  if (base) {
    try {
      profile = readBaseProfile(base.sha1, root);
      if (!profile) problems.push(`falta bases/${base.sha1}.json para la base configurada`);
      else if (profile.base?.size !== base.size || profile.base?.code !== base.code) {
        problems.push('el perfil de base no coincide en size/code con state/roms.json');
      }
    } catch (error) {
      problems.push(error.message);
    }
    try {
      const records = fs.readFileSync(path.join(root, 'roms.sha1'), 'utf8')
        .split(/\r?\n/)
        .map((line) => line.match(/^([0-9a-f]{40})  (.+)$/i))
        .filter(Boolean);
      const match = records.find((record) => record[1].toLowerCase() === base.sha1
        && record[2] === base.path);
      if (match) manifestSha1 = match[1].toLowerCase();
      else problems.push(`roms.sha1 no contiene la base configurada ${base.sha1}  ${base.path}`);
    } catch {
      problems.push('no se puede leer roms.sha1 para identificar la base configurada');
    }
    if (manifestSha1 && manifestSha1 !== base.sha1) {
      problems.push(`state/roms.json (${base.sha1}) y roms.sha1 (${manifestSha1}) discrepan`);
    }
  }

  const disasmRoot = path.join(root, 'work', 'buusfury-disasm');
  const disasmHashPath = path.join(disasmRoot, 'baserom.sha1');
  const disasmRomPath = path.join(disasmRoot, 'baserom.gba');
  let disasmSha1 = null;
  if (fs.existsSync(disasmHashPath)) {
    disasmSha1 = fs.readFileSync(disasmHashPath, 'utf8').trim().toLowerCase();
    if (!SHA1_RE.test(disasmSha1)) disasmSha1 = null;
  }
  let disasmMode = 'reference-only';
  if (base && disasmSha1 === base.sha1 && fs.existsSync(disasmRomPath) && fs.existsSync(base.resolvedPath)) {
    try {
      const reference = fs.readFileSync(disasmRomPath);
      const configured = fs.readFileSync(base.resolvedPath);
      const referenceSha1 = crypto.createHash('sha1').update(reference).digest('hex');
      if (reference.length === base.size && referenceSha1 === base.sha1 && reference.equals(configured)) {
        disasmMode = 'byte-gate';
      }
    } catch {
      // Metadata remains reference-only unless exact reference bytes are readable.
    }
  }
  return {
    sha1: base?.sha1 ?? manifestSha1,
    path: base?.path ?? null,
    profilePath: profile?.profilePath ?? null,
    disasm: { sha1: disasmSha1, mode: disasmMode },
    problems,
  };
}

const configuredBase = getConfiguredBase(ROOT);
const configuredProfile = readBaseProfile(configuredBase.sha1, ROOT);
const stateOffsets = JSON.parse(fs.readFileSync(OFFSETS_PATH, 'utf8'));

function mergeProfileEntries(catalog = [], profile = []) {
  const overrides = new Map(profile.map((entry) => [entry.id, entry]));
  const merged = catalog.map((entry) => overrides.get(entry.id) ?? entry);
  for (const entry of profile) {
    if (!catalog.some((item) => item.id === entry.id)) merged.push(entry);
  }
  return merged;
}

const mergedEntries = mergeProfileEntries(stateOffsets.entries ?? [], configuredProfile?.entries ?? []);
export const OFFSETS = {
  ...stateOffsets,
  base: {
    sha1: configuredBase.sha1,
    size: configuredBase.size,
    code: configuredBase.code,
    title: configuredBase.title,
    path: configuredBase.path,
  },
  banks: configuredProfile?.banks ?? stateOffsets.banks ?? [],
  entries: mergedEntries,
};
export const ENTRIES = OFFSETS.entries ?? [];
export const BANKS = OFFSETS.banks ?? [];

/** Problemas estructurales/de procedencia de un registro de offsets. */
/**
 * Valida el registro de offsets. Por defecto, comprobaciones estructurales
 * (forma, ids, direcciones, provenance) — ahí vive la compuerta de
 * assert-invariants. Con `{ strict: true }` (offsets:check, writers) se exige
 * además el estado de derivación: base_sha1 == el hash canónico de baserom,
 * verified:true y las tres confirmaciones del protocolo A3. Durante una
 * re-derivación el registro está marcado y el modo estricto falla a propósito.
 */
export function validateOffsets(data = OFFSETS, { strict = false, root = ROOT, canonicalBaseSha1 } = {}) {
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

  let strictBaseSha1 = base?.sha1;
  if (strict) {
    const canonical = canonicalBase(root);
    problems.push(...canonical.problems);
    strictBaseSha1 = canonicalBaseSha1 ?? canonical.sha1;
    if (strictBaseSha1 && base?.sha1 !== strictBaseSha1) {
      problems.push(`base.sha1 ${base?.sha1 ?? '<falta>'} no coincide con baserom.sha1 canónico ${strictBaseSha1}`);
    }
  }

  if (!Array.isArray(data.entries)) {
    problems.push('entries no es un arreglo');
    return problems;
  }

  if (data === OFFSETS) {
    const actual = data.entries.map((entry) => entry?.id).filter((id) => typeof id === 'string');
    for (const id of A3_OFFSET_IDS) {
      if (!actual.includes(id)) problems.push(`falta offset A3 obligatorio: ${id}`);
    }
    for (const id of actual) {
      if (!A3_OFFSET_IDS.includes(id)) problems.push(`offset fuera del conjunto A3 de 13: ${id}`);
    }
    if (actual.length !== A3_OFFSET_IDS.length) {
      problems.push(`el conjunto A3 debe tener exactamente ${A3_OFFSET_IDS.length} offsets; tiene ${actual.length}`);
    }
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
      // La base viene de los hashes versionados y, si existe, de
      // work/buusfury-disasm/baserom.sha1; nunca se confía en offsets.json solo.
      if (typeof entry.base_sha1 !== 'string' || !SHA1_RE.test(entry.base_sha1)) {
        problems.push(`${entry.id}: falta base_sha1 (revisión sobre la que se derivó)`);
      } else if (strictBaseSha1 && entry.base_sha1 !== strictBaseSha1) {
        problems.push(`${entry.id}: base_sha1 ${entry.base_sha1} no coincide con baserom.sha1 ${strictBaseSha1} — re-derivar antes de usar`);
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
        const independent = ['pattern', 'reference', 'structure']
          .map((key) => typeof conf[key] === 'string' ? conf[key].trim() : '')
          .filter(Boolean);
        if (new Set(independent).size !== 3) {
          problems.push(`${entry.id}: confirmación: las tres pruebas deben ser independientes y distintas`);
        }
      }
      const roundTrip = entry.roundTrip;
      const roundTripMatches = Array.isArray(roundTrip?.matches) ? roundTrip.matches : [];
      const matchesAddress = roundTripMatches.length === 1
        && String(roundTripMatches[0]).toUpperCase() === String(entry.addr).toUpperCase();
      if (roundTrip?.sameAddress !== true || !matchesAddress) {
        problems.push(`${entry.id}: falta romscan round-trip único a ${entry.addr}`);
      }
      if (!Number.isInteger(roundTrip?.signatureBytes) || roundTrip.signatureBytes <= 0
          || !/^[0-9a-f]{64}$/i.test(roundTrip?.signatureSha256 ?? '')) {
        problems.push(`${entry.id}: firma de round-trip incompleta (bytes/SHA-256)`);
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

/** Devuelve la dirección declarada como candidato; offsets:check aplica la compuerta estricta. */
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
