#!/usr/bin/env node
// PNG indexado -> piezas OAM 8bpp + tiles, con la paleta REAL del ROM.
//
// Esta es la diferencia con el pipeline del slice: en un hack no eliges colores,
// heredas la paleta del juego (sprite.pal en 0x05652C). Un color que no esté ahí
// no se "aproxima": se reporta y el comando falla, porque aproximadamente es como
// se ven los sprites con artefactos en los hacks mal hechos.

import fs from 'node:fs';
import path from 'node:path';
import {
  decodePNG, decodePalette, mapPaletteToRom, mapPaletteToRomNearest, indicesToTiles, tilesToIndices, assembleOAM, blitIndices,
} from './tiles.mjs';
import { findRom } from './rom.mjs';
import { resolve } from './offsets.mjs';

/* ------------------------------------------------------------------ layout */

/**
 * Corta una hoja de sprites en celdas y devuelve, por celda, sus índices.
 * El contrato es el mismo que ya usa el repo: 32x64, columnas = dirección x frame.
 */
export function sliceSheet(img, cellW, cellH, cols, rows) {
  const cells = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = new Uint8Array(cellW * cellH);
      for (let y = 0; y < cellH; y++) {
        for (let x = 0; x < cellW; x++) {
          const sx = c * cellW + x, sy = r * cellH + y;
          idx[y * cellW + x] = img.indices[sy * img.w + sx];
        }
      }
      cells.push({ col: c, row: r, indices: idx, w: cellW, h: cellH });
    }
  }
  return cells;
}

/**
 * Empaqueta una celda como piezas OAM.
 *
 * El motor de Buu's Fury arma sprites a partir de piezas (dx, dy, w, h, tile,
 * hflip, vflip). Aquí se emite la descomposición más simple y verificable: una
 * pieza por bloque de 8x8 NO vacío, con las coordenadas ya relativas al pivote.
 * Los bloques vacíos se saltan, que es exactamente lo que hace el original para
 * no gastar OAM en aire.
 */
export function cellToOAM(cell, romTiles, { pivotX = 16, pivotY = 63 } = {}) {
  const pieces = [];
  const blocksW = cell.w / 8, blocksH = cell.h / 8;
  for (let by = 0; by < blocksH; by++) {
    for (let bx = 0; bx < blocksW; bx++) {
      let empty = true;
      const block = new Uint8Array(64);
      for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 8; x++) {
          const v = cell.indices[(by * 8 + y) * cell.w + (bx * 8 + x)];
          block[y * 8 + x] = v;
          if (v) empty = false;
        }
      }
      if (empty) continue;
      pieces.push({
        dx: bx * 8 - pivotX,
        dy: by * 8 - pivotY,
        w: 8,
        h: 8,
        tile: -1,          // se resuelve al deduplicar
        block,
        hflip: false,
        vflip: false,
      });
    }
  }
  // deduplicar bloques idénticos -> mismo índice de tile
  const seen = new Map();
  const tiles = [];
  for (const p of pieces) {
    const key = Buffer.from(p.block).toString('hex');
    if (seen.has(key)) { p.tile = seen.get(key); continue; }
    p.tile = tiles.length;
    seen.set(key, p.tile);
    tiles.push(Buffer.from(p.block));
  }
  return { pieces: pieces.map(({ block, ...rest }) => rest), tiles };
}

/* ------------------------------------------------------------------ palette */

// 0x05652E, no 0x05652C: el byte de menos apunta al último color de la paleta
// anterior y corre todos los índices uno. Verificado con romscan sobre un dump real.
// El valor vive en state/offsets.json; acá solo se resuelve.
export const SPRITE_PAL_OFFSET = resolve('pal.sprite');

export function loadRomPalette(romPath, { offset = SPRITE_PAL_OFFSET } = {}) {
  const fd = fs.openSync(romPath, 'r');
  const buf = Buffer.alloc(512);
  fs.readSync(fd, buf, 0, 512, offset);
  fs.closeSync(fd);
  return decodePalette(buf);
}

/**
 * Reindexa la imagen a la paleta del ROM.
 * Devuelve { indices, used, missing, remap }.
 */
export function reindexToRom(img, romPalette, { maxDistance = 0 } = {}) {
  // maxDistance 0 = igualdad exacta (lo estricto). Cualquier valor > 0 acepta el
  // color más cercano y devuelve la lista de reemplazos para revisar.
  const res = maxDistance > 0
    ? mapPaletteToRomNearest(img.palette, romPalette, maxDistance)
    : mapPaletteToRom(img.palette, romPalette);
  const { map, missing } = res;
  if (missing.length) {
    return { indices: null, used: 0, missing, remap: map, replacements: res.used ?? [] };
  }
  const remap = new Uint8Array(256);
  img.palette.forEach(([r, g, b, a], i) => {
    const key = a === 0 ? 'transparent' : (r << 16) | (g << 8) | b;
    remap[i] = map.get(key) ?? 0;
  });
  const indices = new Uint8Array(img.w * img.h);
  for (let i = 0; i < indices.length; i++) indices[i] = remap[img.indices[i]];
  const used = new Set();
  for (const v of indices) if (v) used.add(v);
  return { indices, used: used.size, missing: [], remap, replacements: res.used ?? [] };
}

/* --------------------------------------------------------------- container */

/**
 * Formato de salida del conversor (JSON + binario), pensado para que lo consuma
 * el editor o un insertador, sin acoplarse a ninguno:
 *
 *   { cell: [32,64], cells: [ { col,row, pieces:[...], tiles: base64 } ], tiles: base64 }
 */
export function buildContainer(cells, { cellW, cellH, romSha1 }) {
  const out = { format: 'log4-sprite/v1', cell: [cellW, cellH], romSha1, cells: [] };
  for (const cell of cells) {
    const { pieces, tiles } = cellToOAM(cell, null);
    out.cells.push({
      col: cell.col,
      row: cell.row,
      pieces,
      tiles: Buffer.concat(tiles.map((t) => Buffer.from(t))).toString('base64'),
    });
  }
  return out;
}

/* ---------------------------------------------------------------------- cli */

function fail(msg, extra = [], hints = []) {
  console.error('error   ' + msg);
  for (const line of extra.slice(0, 20)) console.error('        ' + line);
  if (extra.length > 20) console.error(`        …y ${extra.length - 20} más`);
  for (const h of hints) console.error('        ' + h);
  process.exit(1);
}

function main(argv) {
  const args = Object.fromEntries(
    argv.filter((a) => a.startsWith('--')).map((a) => {
      const [k, ...v] = a.slice(2).split('=');
      return [k, v.join('=') || true];
    }),
  );
  const files = argv.filter((a) => !a.startsWith('--'));
  const sheetPath = files[0];
  const outPath = files[1] ?? 'sprite.json';
  if (!sheetPath) {
    console.log('uso: node tools/sprite-convert.mjs <hoja.png> [salida.json] --cell=32x64 --cols=12 --rows=10 --rom=roms/buusfury.gba');
    process.exit(1);
  }
  const [cw, ch] = String(args.cell ?? '32x64').split('x').map(Number);
  const cols = Number(args.cols ?? 12);
  const rows = Number(args.rows ?? 10);

  const romPath = args.rom ? path.resolve(String(args.rom)) : findRom(process.cwd());
  let romPalette = null;
  if (romPath && fs.existsSync(romPath)) {
    romPalette = loadRomPalette(romPath, { offset: Number(args['palette-offset'] ?? SPRITE_PAL_OFFSET) });
  } else if (!args['no-rom']) {
    fail('sin ROM no hay paleta real. Pasa --rom=<ruta> o --no-rom para emitir solo los índices del PNG.',
      ['La paleta del juego vive en 0x05652C; sin ella no se puede garantizar que el sprite se vea bien.']);
  }

  const img = decodePNG(fs.readFileSync(sheetPath));
  if (img.w % cw || img.h % ch) fail(`la hoja ${img.w}x${img.h} no es múltiplo de la celda ${cw}x${ch}`);
  const realCols = Math.floor(img.w / cw), realRows = Math.floor(img.h / ch);
  if (realCols !== cols || realRows !== rows) {
    console.log(`aviso   la hoja tiene ${realCols}x${realRows} celdas, no ${cols}x${rows}; uso la real`);
  }

  let indices = img.indices;
  let usedColors = img.palette.length;
  if (romPalette) {
    const maxDistance = Number(args['max-distance'] ?? 0);
    const res = reindexToRom(img, romPalette, { maxDistance });
    if (res.missing.length) {
      fail(`${res.missing.length} colores no existen en la paleta del ROM`,
        res.missing.map((m) => (m.color
          ? `rgb(${m.color.join(',')}) — más cercano rgb(${m.nearest?.join(',')}) a distancia ${m.distance}`
          : `rgb(${m.join(',')})`)),
        ['Sube --max-distance para aceptar el más cercano, o corrige la paleta del sprite.']);
    }
    if (res.replacements.length) {
      const worst = res.replacements.reduce((a, b) => (b.distance > a.distance ? b : a));
      console.log(`aviso   ${res.replacements.length} colores remapeados por cercanía (max-distance=${maxDistance})`);
      console.log(`        peor caso: rgb(${worst.from.join(',')}) -> idx ${worst.to} rgb(${worst.color.join(',')}) dist ${worst.distance}`);
    }
    indices = res.indices;
    usedColors = res.used;
    console.log(`paleta  ${res.used} índices usados de la paleta del ROM`);
  }

  const sliced = sliceSheet({ ...img, indices }, cw, ch, realCols, realRows);
  const container = buildContainer(sliced, { cellW: cw, cellH: ch, romSha1: args['rom-sha1'] ?? null });
  fs.writeFileSync(outPath, JSON.stringify(container, null, 2));

  const totalPieces = container.cells.reduce((n, c) => n + c.pieces.length, 0);
  // base64: 4 chars = 3 bytes; 64 bytes por tile de 8bpp
  const totalTiles = container.cells.reduce((n, c) => n + Math.round((c.tiles.length * 3) / 4 / 64), 0);
  console.log(`ok      ${outPath}`);
  console.log(`celdas  ${container.cells.length} (${realCols}x${realRows})`);
  console.log(`piezas  ${totalPieces} OAM de 8x8 en total (${(totalPieces / container.cells.length).toFixed(1)} por celda)`);
  console.log(`tiles   ${Math.round(totalTiles)} únicos`);
  console.log(`colores ${usedColors}`);
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv.slice(2));
