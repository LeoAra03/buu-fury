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

/** 1. Binarios propietarios: solo la excepción declarada de la ROM base se trackea. */
export function trackedBinaryProblems(files, exceptions = []) {
  const allowed = new Set(exceptions);
  return files
    .filter((file) => BINARY_RE.test(file) && !allowed.has(file))
    .map((file) => `binario propietario versionado fuera de la excepción: ${file}`);
}

export function binaryExceptionPolicy(root = ROOT) {
  const problems = [];
  try {
    const registry = JSON.parse(fs.readFileSync(path.join(root, 'state', 'roms.json'), 'utf8'));
    const basePath = registry.base?.path;
    const exceptions = registry.trackedBinaryExceptions;
    if (typeof basePath !== 'string' || !basePath || !BINARY_RE.test(basePath)) {
      problems.push('state/roms.json debe declarar base.path con extensión binaria');
    }
    if (!Array.isArray(exceptions)) {
      problems.push('state/roms.json debe declarar trackedBinaryExceptions como lista');
      return { basePath, exceptions: [], problems };
    }
    if (exceptions.length !== 1 || exceptions[0] !== basePath) {
      problems.push('trackedBinaryExceptions debe contener únicamente base.path');
    }
    return { basePath, exceptions, problems };
  } catch {
    return { basePath: null, exceptions: [], problems: ['no se puede leer state/roms.json para la política de binarios'] };
  }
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

  // Recorre solo el segundo argumento (opciones) de cada llamada test(). Así
  // ejemplos, comentarios y cadenas de tests del propio scanner no inflan la
  // deuda real de skips ejecutables.
  const callEnd = (src, open) => {
    let depth = 1;
    let quote = null;
    let lineComment = false;
    let blockComment = false;
    for (let i = open + 1; i < src.length; i += 1) {
      const c = src[i], n = src[i + 1];
      if (lineComment) { if (c === '\n') lineComment = false; continue; }
      if (blockComment) { if (c === '*' && n === '/') { blockComment = false; i += 1; } continue; }
      if (quote) {
        if (c === '\\') { i += 1; continue; }
        if (c === quote) quote = null;
        continue;
      }
      if (c === '/' && n === '/') { lineComment = true; i += 1; continue; }
      if (c === '/' && n === '*') { blockComment = true; i += 1; continue; }
      if (c === "'" || c === '"' || c === '`') { quote = c; continue; }
      if (c === '(') depth += 1;
      else if (c === ')' && --depth === 0) return i;
    }
    return -1;
  };

  const maskStringsAndComments = (src) => {
    const chars = src.split('');
    let quote = null, lineComment = false, blockComment = false;
    for (let i = 0; i < chars.length; i += 1) {
      const c = chars[i], n = chars[i + 1];
      if (lineComment) {
        if (c === '\n') lineComment = false;
        else chars[i] = ' ';
        continue;
      }
      if (blockComment) {
        if (c === '*' && n === '/') { chars[i] = chars[i + 1] = ' '; blockComment = false; i += 1; }
        else if (c !== '\n') chars[i] = ' ';
        continue;
      }
      if (quote) {
        if (c === '\\') { chars[i] = ' '; if (i + 1 < chars.length) chars[++i] = ' '; continue; }
        if (c === quote) { chars[i] = ' '; quote = null; }
        else if (c !== '\n') chars[i] = ' ';
        continue;
      }
      if (c === '/' && n === '/') { chars[i] = chars[i + 1] = ' '; lineComment = true; i += 1; continue; }
      if (c === '/' && n === '*') { chars[i] = chars[i + 1] = ' '; blockComment = true; i += 1; continue; }
      if (c === "'" || c === '"' || c === '`') { quote = c; chars[i] = ' '; }
    }
    return chars.join('');
  };

  const splitArgs = (text) => {
    const args = [];
    let start = 0, round = 0, curly = 0, square = 0, quote = null;
    let lineComment = false, blockComment = false;
    for (let i = 0; i < text.length; i += 1) {
      const c = text[i], n = text[i + 1];
      if (lineComment) { if (c === '\n') lineComment = false; continue; }
      if (blockComment) { if (c === '*' && n === '/') { blockComment = false; i += 1; } continue; }
      if (quote) {
        if (c === '\\') { i += 1; continue; }
        if (c === quote) quote = null;
        continue;
      }
      if (c === '/' && n === '/') { lineComment = true; i += 1; continue; }
      if (c === '/' && n === '*') { blockComment = true; i += 1; continue; }
      if (c === "'" || c === '"' || c === '`') { quote = c; continue; }
      if (c === '(') round += 1;
      else if (c === ')') round -= 1;
      else if (c === '{') curly += 1;
      else if (c === '}') curly -= 1;
      else if (c === '[') square += 1;
      else if (c === ']') square -= 1;
      else if (c === ',' && round === 0 && curly === 0 && square === 0) {
        args.push(text.slice(start, i).trim());
        start = i + 1;
      }
    }
    args.push(text.slice(start).trim());
    return args;
  };

  for (const src of testSources) {
    const scanSrc = maskStringsAndComments(src);
    const re = /\btest\s*\(/g;
    for (const match of scanSrc.matchAll(re)) {
      const open = src.indexOf('(', match.index);
      const end = callEnd(src, open);
      if (end < 0) continue;
      const args = splitArgs(src.slice(open + 1, end));
      if (!args[1]?.startsWith('{')) continue;
      const skip = args[1].match(/\bskip\s*:\s*([\s\S]*)/);
      if (!skip) continue;
      const tag = skip[1].match(/[\'\"]([A-Z][A-Za-z0-9-]*):/);
      if (tag) debt.set(tag[1], (debt.get(tag[1]) ?? 0) + 1);
    }
  }
  return [...debt.entries()].map(([tag, count]) => ({ tag, count }));
}

/**
 * 5. Copias locales: roms.sha1 (solo hashes) describe la base versionada y las
 * ROM de referencia locales no versionadas; cada archivo se valida por SHA-1.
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
  binaryExceptions,
  basePath,
  requireBaseTracked = gitFiles === undefined,
} = {}) {
  const files = gitFiles ?? gitTrackedFiles(root);
  const policy = binaryExceptionPolicy(root);
  const activeBasePath = basePath ?? policy.basePath;
  const exceptions = binaryExceptions ?? policy.exceptions;
  const binaries = [...(binaryExceptions === undefined ? policy.problems : []), ...trackedBinaryProblems(files, exceptions)];
  if (requireBaseTracked && activeBasePath && !files.includes(activeBasePath)) {
    binaries.push(`la ROM base configurada debe estar versionada: ${activeBasePath}`);
  }
  const tools = missingToolTests(toolFiles, testSources);
  const offsets = offsetProblems(offsetsData);
  const debt = scanSkipDebt(testSources);
  const trackedBinaryCount = files.filter((file) => BINARY_RE.test(file)).length;
  return {
    ok: binaries.length === 0 && tools.length === 0 && offsets.length === 0,
    binaries,
    tools,
    offsets,
    debt,
    basePath: activeBasePath,
    counts: {
      trackedFiles: files.length,
      binaries: trackedBinaryCount,
      declaredBinaryExceptions: exceptions.length,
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
    console.error('roms:check FALLÓ. Verifica la base configurada y las copias locales declaradas en roms.sha1:');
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
    ['binarios propietarios', res.binaries, Math.max(res.counts.binaries, res.counts.declaredBinaryExceptions)],
    ['tools con test', res.tools, res.counts.tools],
    ['offsets con procedencia', res.offsets, res.counts.offsets],
  ];
  for (const [label, problems, total] of report) {
    if (problems.length) {
      console.error(`FAIL  ${label}: ${problems.length}/${total}`);
      for (const p of problems) console.error('  - ' + p);
    } else if (label === 'binarios propietarios') {
      console.log(`ok    ${label}: ${res.basePath} es la única excepción versionada`);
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
