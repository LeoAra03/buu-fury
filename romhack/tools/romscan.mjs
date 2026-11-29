#!/usr/bin/env node
// Deriva offsets desde la ROM en vez de confiar en documentación.
//
// Los offsets que circulan (0x05652C, 0x086B6BDC, …) valen para UNA revisión del
// dump. Si tu copia es otra revisión — distinta tanda, distinto region, parcheada,
// o simplemente otro dump del mismo cartucho — esos offsets están corridos y
// escribir ahí corrompe gráficos sin dar ningún error.
//
// Este escáner encuentra las estructuras por su firma y reporta dónde están en TU
// ROM. No reemplaza el trabajo de la comunidad: lo valida contra tus bytes.

import fs from 'node:fs';
import { decodePalette } from './tiles.mjs';
import { readHeader } from './rom.mjs';

const ROM_BASE = 0x08000000;

/**
 * Busca una paleta de 256 entradas con las características de la paleta de sprites
 * del motor: no vacía, con el índice 0 transparente/negro, y entrada 1 blanca.
 * Devuelve todas las candidatas ordenadas por "cuán paleta-de-sprite parece".
 */
export function findPalettes(rom, { limit = 8 } = {}) {
  const candidatos = [];
  for (let off = 0; off + 512 <= rom.length; off += 2) {
    // heurística barata antes de decodificar: la entrada 0 debe ser 0x0000
    if (rom.readUInt16LE(off) !== 0x0000) continue;
    const pal = decodePalette(rom.subarray(off, off + 512));
    const noNegras = pal.filter(([r, g, b]) => r + g + b > 0).length;
    if (noNegras < 16) continue;          // una paleta de verdad tiene decenas de colores
    const [r1, g1, b1] = pal[1];
    const blanca = r1 > 240 && g1 > 240 && b1 > 240;
    const [r2, g2, b2] = pal[2];
    // una paleta de sprites suele arrancar con blanco y después colores saturados
    const saturada = Math.max(r2, g2, b2) - Math.min(r2, g2, b2) > 100;
    let score = noNegras / 256;
    if (blanca) score += 1.0;
    if (saturada) score += 0.5;
    candidatos.push({ offset: off, noNegras, blanca, score, head: pal.slice(0, 8).map((p) => p.slice(0, 3)) });
  }
  // colapsar duplicados contiguos (la misma paleta aparece en pasos de 2 bytes)
  const unicos = [];
  for (const c of candidatos.sort((a, b) => b.score - a.score)) {
    if (unicos.some((u) => Math.abs(u.offset - c.offset) < 512)) continue;
    unicos.push(c);
    if (unicos.length >= limit) break;
  }
  return unicos;
}

/**
 * Busca la tabla de punteros de definiciones de sprites.
 *
 * El motor guarda un array de punteros de 32 bits; la firma es un run de punteros
 * consecutivos que caen dentro de la ROM y apuntan a datos alineados. No hace falta
 * saber cuántas entradas hay: se mide el run.
 */
export function findPointerTables(rom, { minRun = 50, limit = 10 } = {}) {
  const isPtr = (v) => v >= ROM_BASE && v < ROM_BASE + rom.length && ((v - ROM_BASE) % 4 === 0);
  const tables = [];
  let runStart = -1;
  let runLen = 0;
  for (let off = 0; off + 4 <= rom.length; off += 4) {
    const v = rom.readUInt32LE(off);
    if (isPtr(v)) {
      if (runStart < 0) { runStart = off; runLen = 0; }
      runLen++;
    } else {
      if (runLen >= minRun) tables.push({ offset: runStart, count: runLen });
      runStart = -1;
      runLen = 0;
    }
  }
  if (runLen >= minRun) tables.push({ offset: runStart, count: runLen });
  return tables.sort((a, b) => b.count - a.count).slice(0, limit);
}

/**
 * Busca texturas de 8x8 tiles plausibles (GBA 4bpp): un bloque donde los índices
 * usados son pocos y hay repetición. Se usa como chequeo, no como extractor.
 */
export function findTileRuns(rom, { minTiles = 64, limit = 10 } = {}) {
  const runs = [];
  let start = -1;
  let len = 0;
  for (let off = 0; off + 32 <= rom.length; off += 32) {
    // un tile en cero (todo índice 0) es relleno, no gráfico
    let cero = true;
    for (let i = 0; i < 32; i++) if (rom[off + i] !== 0) { cero = false; break; }
    if (!cero) {
      if (start < 0) { start = off; len = 0; }
      len++;
    } else {
      if (len >= minTiles) runs.push({ offset: start, tiles: len, bytes: len * 32 });
      start = -1;
      len = 0;
    }
  }
  if (len >= minTiles) runs.push({ offset: start, tiles: len, bytes: len * 32 });
  return runs.sort((a, b) => b.tiles - a.tiles).slice(0, limit);
}

/** Puntúa qué tan bien se alinea una paleta con un bitmap de 240x160 indexado. */
export function paletteMatchesBitmap(rom, paletteOffset, bitmapOffset, w = 240, h = 160) {
  if (bitmapOffset + w * h > rom.length) return { score: 0, used: 0 };
  const usados = new Set();
  for (let i = 0; i < w * h; i++) usados.add(rom[bitmapOffset + i]);
  const pal = decodePalette(rom.subarray(paletteOffset, paletteOffset + 512));
  // cuanto menos basura y más contraste, mejor: contamos píxeles cuyo índice
  // mapea a un color no negro en una paleta no negra
  let vivos = 0;
  for (let i = 0; i < w * h; i++) {
    const idx = rom[bitmapOffset + i];
    const p = pal[idx];
    if (p && p[0] + p[1] + p[2] > 30) vivos++;
  }
  return { score: vivos / (w * h), used: usados.size };
}

export function scan(romPath) {
  const rom = fs.readFileSync(romPath);
  const header = readHeader(rom);
  return {
    header,
    size: rom.length,
    palettes: findPalettes(rom),
    pointerTables: findPointerTables(rom),
    tileRuns: findTileRuns(rom),
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const romPath = process.argv[2] ?? 'roms/buusfury.gba';
  if (!fs.existsSync(romPath)) {
    console.error(`no encontré ${romPath}`);
    process.exit(1);
  }
  const res = scan(romPath);
  const hex = (v) => '0x' + v.toString(16).toUpperCase().padStart(8, '0');

  console.log(`rom      ${romPath}  (${res.size} bytes)`);
  console.log(`título   ${JSON.stringify(res.header.title)}   código ${res.header.code}`);
  console.log('\npaletas candidatas (256 entradas):');
  for (const p of res.palettes) {
    console.log(`  ${hex(p.offset)}  score ${p.score.toFixed(2)}  ${p.noNegras}/256 colores  blanco=${p.blanca}`);
  }
  const rom = fs.readFileSync(romPath);
  console.log('\ntablas de punteros largas:');
  for (const t of res.pointerTables) {
    const first = rom.readUInt32LE(t.offset);
    console.log(`  ${hex(t.offset)}  ${t.count} entradas  -> primer destino ${hex(first)}`);
  }
  console.log('\ncorridas de tiles 4bpp:');
  for (const t of res.tileRuns) {
    console.log(`  ${hex(t.offset)}  ${t.tiles} tiles  (${(t.bytes / 1024).toFixed(0)} KiB)`);
  }
}
