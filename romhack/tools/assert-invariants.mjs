#!/usr/bin/env node
// T0.1 — puertas de invariante del repo.
//
// No es un test de contenido: es una comprobación de que el andamio sigue
// siendo el andamio. Falla si:
//   1. hay un binario propietario (.gba/.sav/.gsf/…) versionado en git;
//   2. un tool de tools/ no tiene ningún test que lo importe;
//   3. state/offsets.json tiene entradas sin procedimiento de derivación.
//
// Uso: node tools/assert-invariants.mjs
import fs from 'node:fs';
import path from 'node:path';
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
  return {
    ok: binaries.length === 0 && tools.length === 0 && offsets.length === 0,
    binaries,
    tools,
    offsets,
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
  const res = run();
  console.log(`assert  ${res.counts.tools} tools · ${res.counts.tests} test files · ${res.counts.offsets} offsets`);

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
