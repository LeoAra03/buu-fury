#!/usr/bin/env node
// Puerta de calidad de assets del pipeline de ROM.
//
// Trabaja sobre contenedores `log4-sprite/v1` (el JSON que emite
// tools/sprite-convert.mjs): celdas de 32x64, piezas OAM de 8x8 y tiles 8bpp.
// No decide si la silueta "se parece" al personaje — eso es revisión humana —
// pero sí falla lo medible:
//   - celda vacía;
//   - islas desconectadas (miembro flotando);
//   - huecos encerrados (fondo atravesando el cuerpo);
//   - píxeles recortados en el borde;
//   - más de 40 índices por celda (paleta fuera de rango);
//   - más de 128 piezas OAM o más de 32 por scanline.
//
// Uso: node tools/artcheck.mjs
//      (npm run art:check)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const GOLDEN_DIR = path.join(ROOT, 'fixtures', 'golden');

const TILE_BYTES = 64; // 8bpp, 8x8
const MAX_PIECES = 128;
const MAX_PER_SCANLINE = 32;
const MAX_COLORS = 40;
const MAX_ISLANDS = 3;

function isInt(v) {
  return Number.isInteger(v);
}

/** 8-connected islands of opaque (nonzero) pixels. */
export function islands(indices, w, h) {
  const seen = new Uint8Array(w * h);
  let n = 0;
  const stack = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (seen[i] || indices[i] === 0) continue;
      n++;
      seen[i] = 1;
      stack.push([x, y]);
      while (stack.length) {
        const [px, py] = stack.pop();
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = px + dx;
            const ny = py + dy;
            if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
            const j = ny * w + nx;
            if (seen[j] || indices[j] === 0) continue;
            seen[j] = 1;
            stack.push([nx, ny]);
          }
        }
      }
    }
  }
  return n;
}

/** 4-connected zero regions fully enclosed by opaque pixels. */
export function holes(indices, w, h) {
  const seen = new Uint8Array(w * h);
  const stack = [];
  for (let x = 0; x < w; x++) {
    stack.push([x, 0], [x, h - 1]);
  }
  for (let y = 0; y < h; y++) {
    stack.push([0, y], [w - 1, y]);
  }
  while (stack.length) {
    const [x, y] = stack.pop();
    if (x < 0 || y < 0 || x >= w || y >= h) continue;
    const i = y * w + x;
    if (seen[i] || indices[i] !== 0) continue;
    seen[i] = 1;
    stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  let n = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (seen[i] || indices[i] !== 0) continue;
      n++;
      seen[i] = 1;
      stack.push([x, y]);
      while (stack.length) {
        const [px, py] = stack.pop();
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = px + dx;
          const ny = py + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx;
          if (seen[j] || indices[j] !== 0) continue;
          seen[j] = 1;
          stack.push([nx, ny]);
        }
      }
    }
  }
  return n;
}

function bbox(indices, w, h) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (indices[y * w + x] === 0) continue;
      if (x < x0) x0 = x;
      if (y < y0) y0 = y;
      if (x > x1) x1 = x;
      if (y > y1) y1 = y;
    }
  }
  if (x1 < 0) return null;
  return { x0, y0, x1, y1 };
}

/**
 * Ensambla una celda a partir de sus piezas.
 * Las piezas usan coordenadas relativas al pivote del sprite (por defecto
 * [16,63], el centro-abajo de una celda 32x64); el contenedor puede declarar
 * otro pivote con el campo opcional `pivot`.
 */
function assembleCell(cell, cellW, cellH, pivot) {
  const [pivotX, pivotY] = pivot;
  const indices = new Uint8Array(cellW * cellH);
  const tiles = Buffer.from(cell.tiles ?? '', 'base64');
  let clipped = 0;
  let outside = 0;

  for (const piece of cell.pieces ?? []) {
    const px = piece.dx + pivotX;
    const py = piece.dy + pivotY;
    for (let y = 0; y < piece.h; y++) {
      for (let x = 0; x < piece.w; x++) {
        const cx = px + x;
        const cy = py + y;
        if (cx < 0 || cy < 0 || cx >= cellW || cy >= cellH) {
          clipped++;
          continue;
        }
        const sx = piece.hflip ? piece.w - 1 - x : x;
        const sy = piece.vflip ? piece.h - 1 - y : y;
        const src = piece.tile * TILE_BYTES + sy * 8 + sx;
        const v = src < tiles.length ? tiles[src] : 0;
        if (v) indices[cy * cellW + cx] = v;
      }
    }
    const covers = px < cellW && py < cellH && px + piece.w > 0 && py + piece.h > 0;
    if (!covers) outside++;
  }
  return { indices, clipped, outside };
}

/** Valida un contenedor y devuelve { ok, problems, stats }. */
export function checkContainer(container) {
  const problems = [];
  if (!container || container.format !== 'log4-sprite/v1') {
    problems.push('formato inválido (se esperaba log4-sprite/v1)');
    return { ok: false, problems, stats: {} };
  }
  const cell = container.cell;
  if (!Array.isArray(cell) || cell.length !== 2 || !isInt(cell[0]) || !isInt(cell[1]) || cell[0] <= 0 || cell[1] <= 0) {
    problems.push('cell inválido (se esperaba [ancho, alto])');
    return { ok: false, problems, stats: {} };
  }
  const [cellW, cellH] = cell;
  const cells = container.cells;
  if (!Array.isArray(cells) || cells.length === 0) {
    problems.push('sin celdas');
    return { ok: false, problems, stats: { cells: 0 } };
  }
  const pivot = Array.isArray(container.pivot) && container.pivot.length === 2
    ? container.pivot
    : [16, 63];
  const stats = { cells: cells.length, pieces: 0, colors: 0, clipped: 0 };

  for (let ci = 0; ci < cells.length; ci++) {
    const c = cells[ci];
    const label = `celda ${ci}`;
    if (!c || !Array.isArray(c.pieces)) {
      problems.push(`${label}: sin pieces`);
      continue;
    }
    const tiles = Buffer.from(c.tiles ?? '', 'base64');
    if (tiles.length % TILE_BYTES !== 0) {
      problems.push(`${label}: tiles no es un múltiplo de ${TILE_BYTES} bytes (8bpp)`);
    }
    const tileCount = Math.floor(tiles.length / TILE_BYTES);
    stats.pieces += c.pieces.length;
    if (c.pieces.length > MAX_PIECES) problems.push(`${label}: ${c.pieces.length} piezas (máx ${MAX_PIECES})`);

    for (const piece of c.pieces) {
      const name = `${label} pieza`;
      if (!piece || !isInt(piece.tile) || piece.tile < 0 || piece.tile >= tileCount) {
        problems.push(`${name}: tile fuera de rango (${piece?.tile ?? '—'} / ${tileCount})`);
      }
      if (!isInt(piece.dx) || !isInt(piece.dy)) problems.push(`${name}: dx/dy no son enteros`);
      if (!isInt(piece.w) || !isInt(piece.h) || piece.w !== 8 || piece.h !== 8) {
        problems.push(`${name}: se esperaba una pieza OAM de 8x8`);
      }
      if (typeof piece.hflip !== 'boolean' || typeof piece.vflip !== 'boolean') {
        problems.push(`${name}: hflip/vflip deben ser booleanos`);
      }
    }

    const assembled = assembleCell(c, cellW, cellH, pivot);
    stats.clipped += assembled.clipped;
    if (assembled.outside > 0) problems.push(`${label}: ${assembled.outside} pieza(s) totalmente fuera de la celda`);
    if (assembled.clipped > 0) problems.push(`${label}: ${assembled.clipped} píxel(es) recortados en el borde`);

    const opaque = assembled.indices.filter((v) => v !== 0).length;
    if (opaque === 0) {
      problems.push(`${label}: celda vacía`);
      continue;
    }
    const b = bbox(assembled.indices, cellW, cellH);
    if (b) {
      if (b.y0 < 2) problems.push(`${label}: toca el borde superior (y0=${b.y0}) — headroom insuficiente`);
      if (b.x0 < 1) problems.push(`${label}: toca el borde izquierdo (x0=${b.x0}) — clipping`);
      if (b.x1 > cellW - 2) problems.push(`${label}: toca el borde derecho (x1=${b.x1}/${cellW}) — clipping`);
    }
    const isl = islands(assembled.indices, cellW, cellH);
    if (isl > MAX_ISLANDS) problems.push(`${label}: ${isl} islas desconectadas (máx ${MAX_ISLANDS}) — miembros flotando`);
    const hh = holes(assembled.indices, cellW, cellH);
    if (hh > 0) problems.push(`${label}: ${hh} hueco(s) encerrado(s) — el fondo se ve a través del cuerpo`);
    const colors = new Set(assembled.indices.filter((v) => v !== 0));
    stats.colors = Math.max(stats.colors, colors.size);
    if (colors.size > MAX_COLORS) problems.push(`${label}: ${colors.size} índices usados (máx ${MAX_COLORS}) — paleta fuera de rango`);

    // OAM por scanline: cada pieza cubre 8 filas; el motor admite 32 por línea.
    const rows = new Array(cellH).fill(0);
    for (const piece of c.pieces) {
      const top = piece.dy + pivot[1];
      const bottom = top + piece.h;
      for (let y = Math.max(0, top); y < Math.min(cellH, bottom); y++) rows[y]++;
    }
    const worst = Math.max(0, ...rows);
    if (worst > MAX_PER_SCANLINE) problems.push(`${label}: ${worst} piezas en una scanline (máx ${MAX_PER_SCANLINE})`);
  }

  return { ok: problems.length === 0, problems, stats };
}

export function run({ dir = GOLDEN_DIR } = {}) {
  let files = [];
  try {
    files = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort();
  } catch {
    return { ok: true, checked: 0, message: `sin assets en ${path.relative(ROOT, dir)}` };
  }
  let checked = 0;
  const failures = [];
  for (const file of files) {
    let container;
    try {
      container = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
    } catch {
      failures.push({ file, problems: ['JSON inválido'] });
      continue;
    }
    if (container?.format !== 'log4-sprite/v1') continue;
    checked++;
    const res = checkContainer(container);
    if (!res.ok) failures.push({ file, problems: res.problems });
  }
  return { ok: failures.length === 0, checked, failures };
}

function main() {
  const res = run();
  if (res.checked === 0) {
    console.log(`art:check  ${res.message ?? 'sin contenedores log4-sprite/v1'}`);
    return 0;
  }
  console.log(`art:check  ${res.checked} contenedor(es)`);
  for (const f of res.failures) {
    console.error(`FAIL ${f.file}`);
    for (const p of f.problems.slice(0, 12)) console.error('  - ' + p);
    if (f.problems.length > 12) console.error(`  …y ${f.problems.length - 12} más`);
  }
  if (!res.ok) {
    console.error('\nART GATE FAILED — la celda no cumple el contrato.');
    return 1;
  }
  console.log('art gates ok');
  return 0;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  process.exit(main());
}
