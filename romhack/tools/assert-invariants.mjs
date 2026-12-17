#!/usr/bin/env node
// T0.1 — puertas de invariante del repo.
//
// No es un test de contenido: es una comprobación de que el andamio sigue
// siendo el andamio. Falla si:
//   1. hay un binario propietario (.gba/.sav/.gsf/…) versionado en git;
//   2. un tool de tools/ no tiene ningún test que lo importe;
//   3. state/offsets.json tiene entradas sin procedimiento de derivación.
//
// Uso:
//   node tools/assert-invariants.mjs          las tres puertas + deuda de saltos
//   node tools/assert-invariants.mjs --roms   exige las copias locales de roms.sha1
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { OFFSETS, validateOffsets } from './offsets.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const TOOL_DIR = HERE;
const TEST_DIR = path.join(HERE, '..', 'test');

// Binarios que contienen datos del juego: nunca entran al repo.
const BINARY_RE = /\.(gba|gbc|sav|srm|gsf|sappy)$/i;

// Helpers de infraestructura, no tools de pipeline. No necesitan test de
// comportamiento propio; los tests de bootcheck/playthrough los ejercitan.
const TOOL_EXCLUDES = new Set(['browser-shim.mjs', 'keyboard-shim.mjs']);

/** 1. Binarios propietarios versionados. */
export function trackedBinaryProblems(files) {
  return files
    .filter((file) => BINARY_RE.test(file))
    .map((file) => `binario propietario versionado: ${file}`);
}

/**
 * 2. Todo tool debe estar cubierto por al menos un test.
 * Un test "cubre" un tool si su fuente menciona la ruta tools/<name>.mjs.
 */
export function missingToolTests(toolFiles, testSources) {
  const problems = [];
  for (const tool of toolFiles) {
    if (TOOL_EXCLUDES.has(tool)) continue;
    const base = tool.replace(/\.mjs$/, '');
    const needle = `tools/${base}.mjs`;
    const covered = testSources.some((src) => src.includes(needle));
    if (!covered) problems.push(`tool sin test: tools/${tool}`);
  }
  return problems;
}

/** 3. Entradas de offsets sin método de derivación o con confianza unknown. */
export function offsetProblems(data = OFFSETS) {
  return validateOffsets(data);
}

/**
 * 4. Deuda de saltos: un skip de deuda lleva su etiqueta como literal en la
 * razón (p. ej. `'A3-reanchor: requiere el dump e65738e9…'`). La puerta solo
 * imprime el contador; la deuda se cierra cuando los tests corren de nuevo.
 */
export function scanSkipDebt(testSources) {
  const debt = new Map();
  for (const src of testSources) {
    const re = /'([A-Z][A-Za-z0-9-]*):[^']*'/g;
    for (const m of src.matchAll(re)) {
      const window = src.slice(Math.max(0, m.index - 160), m.index + m[0].length + 40);
      if (!/skip/.test(window)) continue;
      debt.set(m[1], (debt.get(m[1]) ?? 0) + 1);
    }
  }
  return [...debt.entries()].map(([tag, count]) => ({ tag, count }));
}

/**
 * 5. Copias locales de ROM: roms.sha1 versionado (solo hashes) describe qué
 * archivos hacen falta y con qué SHA-1. Sin ellas el pipeline estricto no corre
 * y hay que decirlo con las líneas exactas, no con un skip silencioso.
 */
export function romsProblems(root = ROOT) {
  const problems = [];
  const lines = [];
  try {
    const txt = fs.readFileSync(path.join(root, 'roms.sha1'), 'utf8');
    for (const line of txt.split('\n')) {
      const m = line.match(/^([0-9a-f]{40})  (.+)$/);
      if (!m) continue;
      const [, want, rel] = m;
      lines.push(`${want}  ${rel}`);
      const p = path.join(root, rel);
      if (!fs.existsSync(p)) {
        problems.push(`falta ${rel} — se espera sha1 ${want}`);
        continue;
      }
      const got = crypto.createHash('sha1').update(fs.readFileSync(p)).digest('hex');
      if (got !== want) problems.push(`sha1 distinto en ${rel}: medido ${got}, esperado ${want}`);
    }
    if (!lines.length) problems.push('roms.sha1 sin líneas válidas');
  } catch {
    problems.push('falta roms.sha1 en la raíz del repo');
  }
  return { problems, lines };
}

function gitTrackedFiles(root) {
  const out = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' });
  return out.split('\0').filter(Boolean);
}

function listTools() {
  return fs.readdirSync(TOOL_DIR).filter((f) => f.endsWith('.mjs')).sort();
}

function listTestSources() {
  return fs.readdirSync(TEST_DIR)
    .filter((f) => f.endsWith('.test.js'))
    .map((f) => fs.readFileSync(path.join(TEST_DIR, f), 'utf8'));
}

export function run({
  root = ROOT,
  gitFiles,
  toolFiles = listTools(),
  testSources = listTestSources(),
  offsetsData = OFFSETS,
} = {}) {
  const files = gitFiles ?? gitTrackedFiles(root);
  const binaries = trackedBinaryProblems(files);
  const tools = missingToolTests(toolFiles, testSources);
  const offsets = offsetProblems(offsetsData);
  const debt = scanSkipDebt(testSources);
  return {
    ok: binaries.length === 0 && tools.length === 0 && offsets.length === 0,
    binaries,
    tools,
    offsets,
    debt,
    counts: {
      trackedFiles: files.length,
      binaries: files.filter((f) => BINARY_RE.test(f)).length,
      tools: toolFiles.filter((t) => !TOOL_EXCLUDES.has(t)).length,
      tests: testSources.length,
      offsets: (offsetsData?.entries ?? []).length,
    },
  };
}

function main() {
  if (process.argv.includes('--roms')) {
    const { problems, lines } = romsProblems();
    if (!problems.length) {
      console.log(`roms ok — ${lines.length} copias locales verificadas contra roms.sha1`);
      return 0;
    }
    console.error('roms:check FALLÓ. Sube exactamente estas copias (gitignored, nunca al git):');
    for (const l of lines) console.error('  ' + l);
    for (const p of problems) console.error('  - ' + p);
    return 1;
  }

  const res = run();
  console.log(`assert  ${res.counts.tools} tools · ${res.counts.tests} test files · ${res.counts.offsets} offsets`);
  if (res.debt.length) {
    console.log(`deuda   ${res.debt.map((d) => `${d.tag} ×${d.count}`).join(' · ')}`);
  } else {
    console.log('deuda   0 saltos etiquetados');
  }

  const report = [
    ['binarios propietarios', res.binaries, res.counts.binaries],
    ['tools con test', res.tools, res.counts.tools],
    ['offsets con procedencia', res.offsets, res.counts.offsets],
  ];
  for (const [label, problems, total] of report) {
    if (problems.length) {
      console.error(`FAIL  ${label}: ${problems.length}/${total}`);
      for (const p of problems) console.error('  - ' + p);
    } else if (label === 'binarios propietarios') {
      console.log(`ok    ${label}: ninguno de ${res.counts.trackedFiles} archivos versionados`);
    } else {
      console.log(`ok    ${label}: ${total}/${total}`);
    }
  }

  if (!res.ok) {
    console.error('\nassert-invariants falló. Corrige antes de commitear.');
    return 1;
  }
  console.log('invariantes ok');
  return 0;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  process.exit(main());
}
