#!/usr/bin/env node
// T0.3 — estado generado.
//
// ROM_STATE.md responde "¿sobre qué ROM estoy trabajando y qué falta?" sin que
// nadie tenga que recalcular hashes a mano. ROM_LAYOUT.md es el mapa de
// offsets generado desde state/offsets.json: si un offset se mueve, el layout
// se regenera; no es una copia editable.
//
// Sin ROM el estado lo dice explícitamente. No se inventa un hash ni se da por
// bueno un build: en CI esto es el estado normal.
//
// Uso:
//   node tools/state.mjs            regenera state/ROM_STATE.md y docs/ROM_LAYOUT.md
//   node tools/state.mjs --check    falla si alguno quedó desactualizado
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { OFFSETS, ENTRIES, BANKS, validateOffsets } from './offsets.mjs';
import { findRom, readHeader } from './rom.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const ROMHACK = path.join(ROOT, 'romhack');
const STATE_DIR = path.join(ROOT, 'state');
const DOCS_DIR = path.join(ROMHACK, 'docs');
const ROM_STATE_PATH = path.join(STATE_DIR, 'ROM_STATE.md');
const ROM_LAYOUT_PATH = path.join(DOCS_DIR, 'ROM_LAYOUT.md');

const LOCAL_START = '<!-- medicion-local:start -->';
const LOCAL_END = '<!-- medicion-local:end -->';

/**
 * La medición local varía con el entorno (con ROM mide hashes, sin ROM dice
 * "no encontrada"). `--check` la ignora en ambos lados: CI no tiene ROM y no
 * por eso el estado está desactualizado. La parte estable se valida siempre.
 */
export function stripLocalMeasurement(content) {
  return content.replace(
    /<!-- medicion-local:start -->[\s\S]*?<!-- medicion-local:end -->/g,
    '<!-- medicion-local -->',
  );
}

function sha1(buf) {
  return crypto.createHash('sha1').update(buf).digest('hex');
}

function readRomState() {
  try {
    return JSON.parse(fs.readFileSync(path.join(STATE_DIR, 'rom.json'), 'utf8'));
  } catch {
    return { schema: 'log4-rom-state/v1', stages: { expanded: null, patched: null } };
  }
}

function readRom() {
  const romPath = findRom(ROMHACK);
  if (!romPath || !fs.existsSync(romPath)) return { path: null, buffer: null };
  return { path: romPath, buffer: fs.readFileSync(romPath) };
}

function bootCaptures() {
  try {
    return fs.readdirSync(path.join(DOCS_DIR, 'boot'))
      .filter((f) => /^boot-.*\.png$/.test(f))
      .sort();
  } catch {
    return [];
  }
}

function describeRom(rom) {
  if (!rom.buffer) return { status: 'sin ROM', hash: null, size: null };
  const hash = sha1(rom.buffer);
  const size = rom.buffer.length;
  const base = OFFSETS.base;
  if (hash === base.sha1) return { status: 'base', hash, size };
  if (size === 32 * 1024 * 1024) return { status: 'expandida', hash, size };
  if (size === base.size) return { status: 'parcheada', hash, size };
  return { status: 'desconocida', hash, size };
}

/** Contenido determinista de state/ROM_STATE.md. */
export function renderState({ romPath = null, romBuffer = null } = {}) {
  let rom;
  if (romBuffer) {
    rom = { path: romPath ?? null, buffer: romBuffer };
  } else if (romPath) {
    rom = fs.existsSync(romPath) ? { path: romPath, buffer: fs.readFileSync(romPath) } : { path: null, buffer: null };
  } else {
    rom = readRom();
  }
  const info = describeRom(rom);
  const romState = readRomState();
  const banks = BANKS;
  const usable = banks.filter((b) => b.usable === true).length;
  const broken = banks.filter((b) => b.usable === false).length;
  const unknown = banks.filter((b) => b.usable == null).length;
  const captures = bootCaptures();
  const base = OFFSETS.base;
  const expandedHash = romState.stages?.expanded?.sha1;
  const patchedHash = romState.stages?.patched?.sha1;
  const romLabel = !rom.buffer
    ? 'no encontrada'
    : rom.path
      ? '`' + path.relative(ROOT, rom.path) + '`'
      : 'buffer en memoria';

  const lines = [
    '# ROM_STATE',
    '',
    'Generado por `node tools/state.mjs`. No editar a mano: se regenera desde',
    '`state/offsets.json` y `state/rom.json`.',
    '',
    '| Campo | Valor |',
    '|---|---|',
    `| Esquema | \`${romState.schema ?? 'log4-rom-state/v1'}\` |`,
    `| Cadena | base ${base.sha1.slice(0, 12)}… (${base.size} bytes) → expandida: ${expandedHash ? '`' + expandedHash + '`' : 'no'} → parcheada: ${patchedHash ? '`' + patchedHash + '`' : 'no'} |`,
    `| Bancos | ${banks.length} declarado · ${usable} usable · ${broken} broken · ${unknown} sin evaluar |`,
    '| Espacio libre | no calculado (`freespace.mjs` aún no implementado) |',
    '| Tests | no ejecutados por state.mjs; `npm test` |',
    '| Boot | no verificado por state.mjs; `npm run boot` |',
    `| Capturas | ${captures.length ? captures.map((c) => '`' + c + '`').join(', ') : 'sin capturas de boot'} |`,
    '',
    '## Notas',
    '',
  ];

  if (captures.length) {
    lines.push(`- Capturas de boot en \`romhack/docs/boot/\`: ${captures.join(', ')}. No implican por sí solas que el ROM pase 900 frames; revisa el log de \`npm run boot\`.`);
  } else {
    lines.push('- Sin capturas de boot todavía; ver `romhack/docs/boot/`.');
  }

  lines.push(
    '',
    '## Medición local',
    '',
    'Última medición del entorno que ejecutó `node tools/state.mjs`. `--check`',
    'ignora esta sección: CI no tiene ROM y no por eso el estado está',
    'desactualizado. La parte estable de arriba se valida siempre.',
    '',
    LOCAL_START,
    '| Campo | Valor |',
    '|---|---|',
    `| ROM | ${romLabel} |`,
    `| SHA-1 | ${info.hash ? '`' + info.hash + '`' : '—'} |`,
    `| Tamaño | ${info.size !== null ? `${info.size} bytes (${(info.size / 1048576).toFixed(1)} MiB)` : '—'} |`,
    `| Estado | ${info.status} |`,
    '',
  );

  if (!rom.buffer) {
    lines.push('- Sin la copia de Buu\'s Fury indicada por `roms.sha1` no hay hash que reportar. Este estado es el esperado en CI; no es un fallo.');
    lines.push('- Las copias existentes pueden quedar en `romhack/` con su nombre original; no se mueven. Para una copia nueva, `romhack/roms/` sigue siendo una ruta local válida.');
  } else if (info.status === 'expandida') {
    lines.push('- El archivo mide 32 MiB: es una ROM expandida. Confirma que `state/rom.json` registra su SHA-1 antes de escribir encima.');
    lines.push('- La expansión 24 MiB reales + 8 MiB de colchón se decide con canarios; ver `docs/decisions/ADR-0001-expansion-32mib.md`.');
  } else if (info.status === 'parcheada') {
    lines.push('- El archivo no coincide con el hash base: está parcheado o modificado. Los writers deben comprobar `state/rom.json` antes de escribir.');
  } else if (info.status === 'desconocida') {
    lines.push('- Tamaño y SHA-1 no coinciden con ninguna etapa conocida. No lo uses como base sin revisarlo.');
  }
  lines.push(LOCAL_END);

  return lines.join('\n') + '\n';
}

/** Contenido determinista de romhack/docs/ROM_LAYOUT.md. */
export function renderLayout() {
  const problems = validateOffsets();
  const sorted = [...ENTRIES].sort((a, b) => parseInt(a.addr, 16) - parseInt(b.addr, 16));
  const verified = ENTRIES.filter((e) => e.verified === true).length;
  const lines = [
    '# ROM_LAYOUT',
    '',
    'Generado desde `state/offsets.json` por `node tools/state.mjs`. No editar a',
    'mano: si un offset se mueve, se actualiza el registro y este documento se',
    'regenera.',
    '',
    `${ENTRIES.length} entradas · ${verified} con confianza \`verified\` · ${ENTRIES.length - verified} pendientes o desconocidas`,
    '',
    '| ID | Dirección | Tipo | Conteo | Stride | Método | Confianza | A3 | Evidencia |',
    '|---|---|---|---|---|---|---|---|---|',
  ];

  for (const e of sorted) {
    const prov = e.provenance ?? {};
    lines.push(`| \`${e.id}\` | ${e.addr} | ${e.kind ?? '—'} | ${e.count ?? '—'} | ${e.stride ?? '—'} | ${prov.method ?? '—'} | ${prov.confidence ?? '—'} | ${e.verified === true ? 'verificado' : 'pendiente'} | ${prov.evidence ?? '—'} |`);
  }

  lines.push('', '## Bancos candidatos', '', 'Los bancos no son entradas de contenido: son ranuras de expansión.', 'Su estado lo decide el canario, no una suposición.', '', '| ID | Dirección | Usable | Método | Confianza | Nota |', '|---|---|---|---|---|---|');
  for (const b of BANKS) {
    const prov = b.provenance ?? {};
    lines.push(`| \`${b.id}\` | ${b.addr} | ${b.usable === null ? 'sin evaluar' : b.usable ? 'usable' : 'broken'} | ${prov.method ?? '—'} | ${prov.confidence ?? '—'} | ${prov.note ?? '—'} |`);
  }

  if (problems.length) {
    lines.push('', '## Advertencias', '');
    for (const p of problems) lines.push(`- ${p}`);
  }

  return lines.join('\n') + '\n';
}

export function writeState({ stateDir = STATE_DIR, docsDir = DOCS_DIR } = {}) {
  fs.mkdirSync(stateDir, { recursive: true });
  fs.mkdirSync(docsDir, { recursive: true });
  const romStatePath = path.join(stateDir, 'ROM_STATE.md');
  const romLayoutPath = path.join(docsDir, 'ROM_LAYOUT.md');
  fs.writeFileSync(romStatePath, renderState());
  fs.writeFileSync(romLayoutPath, renderLayout());
  return { romState: romStatePath, romLayout: romLayoutPath };
}

/**
 * Datos canónicos: lo medido (sha1 + código de cabecera) debe estar en
 * state/roms.json cuando existe. Esto sí se compara siempre que hay ROM — la
 * sección «medición local» es informativa, esto no.
 */
export function romsJsonProblems(rom, stateDir = STATE_DIR) {
  if (!rom?.buffer) return [];
  let rec;
  try {
    rec = JSON.parse(fs.readFileSync(path.join(stateDir, 'roms.json'), 'utf8'));
  } catch {
    return []; // sin state/roms.json no hay canónico que comparar
  }
  const problems = [];
  const measured = sha1(rom.buffer);
  const header = readHeader(rom.buffer);
  const hit = (rec.roms ?? []).find((r) => r.sha1 === measured);
  if (!hit) {
    problems.push(`la ROM medida ${measured} no figura en state/roms.json (revisión distinta o registro desactualizado)`);
    return problems;
  }
  if (hit.code && header?.code && hit.code !== header.code) {
    problems.push(`state/roms.json dice código ${hit.code} para ${measured}, la ROM mide ${header.code}`);
  }
  return problems;
}

export function checkState({ stateDir = STATE_DIR, docsDir = DOCS_DIR, strict = false, rom } = {}) {
  const problems = [];
  const measured = rom ?? readRom();
  if (strict && !measured.buffer) {
    problems.push('modo --strict: se exige una ROM local registrada en roms.sha1 y no está');
  }
  problems.push(...romsJsonProblems(measured, stateDir));
  const expected = [
    [path.join(stateDir, 'ROM_STATE.md'), renderState(), true],
    [path.join(docsDir, 'ROM_LAYOUT.md'), renderLayout(), false],
  ];
  for (const [file, content, isRomState] of expected) {
    let actual = null;
    try {
      actual = fs.readFileSync(file, 'utf8');
    } catch {
      problems.push(`falta ${path.relative(ROOT, file)}`);
      continue;
    }
    const norm = (s) => (isRomState ? stripLocalMeasurement(s) : s);
    if (norm(actual) !== norm(content)) problems.push(`desactualizado: ${path.relative(ROOT, file)}`);
  }
  return { ok: problems.length === 0, problems };
}

function usage() {
  return [
    'uso: node tools/state.mjs [--check] [--strict]',
    '',
    '  (sin flag)   regenera state/ROM_STATE.md y docs/ROM_LAYOUT.md',
    '  --check      falla si alguno de los dos archivos no coincide con el registro',
    '  --strict     con --check: exige la ROM local y compara contra state/roms.json',
    '',
    'Sin ROM el estado lo dice explícitamente. No se inventa un hash ni se da por',
    'bueno un build. La sección «medición local» es informativa: --check la ignora.',
  ].join('\n');
}

function main(argv) {
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(usage());
    return 0;
  }
  if (argv.includes('--check')) {
    const res = checkState({ strict: argv.includes('--strict') });
    if (!res.ok) {
      console.error('state desactualizado:');
      for (const p of res.problems) console.error('  - ' + p);
      console.error('\nEjecuta `npm run state` y vuelve a intentar.');
      return 1;
    }
    console.log('state ok — ROM_STATE.md y ROM_LAYOUT.md están al día.');
    return 0;
  }
  const files = writeState();
  console.log(`state  escrito ${path.relative(ROOT, files.romState)}`);
  console.log(`layout escrito ${path.relative(ROOT, files.romLayout)}`);
  return 0;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  process.exit(main(process.argv.slice(2)));
}
