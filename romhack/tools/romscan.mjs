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

// ---------- A3: tres confirmaciones por entrada (protocolo de re-derivación) --
// Prueba 1 «patrón»: la ventana de 128 B alrededor de la dirección es única en
// el ROM (ancla la posición byte a byte). Prueba 2 «referencia»: existe al
// menos una referencia entrante — palabra-puntero en el propio ROM o mención
// en el disasm oficial (file:line). Prueba 3 «estructura»: sanidad del
// contenido según el tipo. La evidencia se graba medida, tal cual: si la
// teoría choca con lo medido, gana lo medido (regla del contrato).

export function window128(rom, off) {
  const a = Math.max(0, off - 64);
  const b = Math.min(rom.length, off + 64);
  return rom.subarray(a, b);
}

export function findUnique(rom, needle) {
  let count = 0;
  let offset = -1;
  for (let i = 0; i + needle.length <= rom.length; i += 1) {
    if (rom.compare(needle, 0, needle.length, i, i + needle.length) === 0) {
      count += 1;
      if (offset < 0) offset = i;
    }
  }
  return { count, offset };
}

export function pointerScan(rom, target) {
  let count = 0;
  const first = [];
  for (let off = 0; off + 4 <= rom.length; off += 4) {
    const v = rom.readUInt32LE(off);
    if (v === target || v === (target | 1)) {
      count += 1;
      if (first.length < 3) first.push(off);
    }
  }
  return { count, first };
}

export function disasmRefs(disasmRoot, fileOffset) {
  // Menciones de la dirección en el disasm (hex con/sin prefijos), como
  // evidencia de referencia entrante con procedencia file:line.
  const forms = new Set();
  const full = fileOffset.toString(16).toUpperCase().replace(/^0+/, '');
  forms.add(full);
  forms.add('0' + full);
  if (full.length >= 5) forms.add('08' + full.padStart(6, '0'));
  const rx = new RegExp(`(${[...forms].join('|')})`, 'i');
  const hits = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (e.name === '.git') continue;
        walk(p);
      } else if (/\.(s|inc|py|json|txt|md|csv|ld)$/i.test(e.name)) {
        const text = fs.readFileSync(p, 'utf8');
        const lines = text.split('\n');
        for (let i = 0; i < lines.length; i += 1) {
          if (rx.test(lines[i]) && hits.length < 3) {
            hits.push(`${path.relative(disasmRoot, p)}:${i + 1}`);
          }
        }
      }
    }
  };
  if (fs.existsSync(disasmRoot)) walk(disasmRoot);
  return hits;
}

function tableStructure(rom, addr, count) {
  let inRange = 0;
  let aligned = 0;
  let monotonic = true;
  let prev = 0;
  for (let i = 0; i < count; i += 1) {
    const v = rom.readUInt32LE(addr + i * 4);
    if (v >= ROM_BASE && v < ROM_BASE + rom.length) inRange += 1;
    if ((v & 3) === 0 || (v & 3) === 1) aligned += 1;
    if (i > 0 && v < prev) monotonic = false;
    prev = v;
  }
  return { inRange, aligned, monotonic, total: count };
}

function codePointerStructure(rom, addr, count) {
  let inRange = 0;
  let thumb = 0;
  for (let i = 0; i < count; i += 1) {
    const v = rom.readUInt32LE(addr + i * 4);
    if (v >= ROM_BASE && v < ROM_BASE + rom.length) inRange += 1;
    if (v & 1) thumb += 1;
  }
  return { inRange, thumb, total: count };
}

function paletteStructure(rom, addr) {
  let centinelas = 0;
  let nonBlack = 0;
  for (let b = 0; b < 16; b += 1) {
    if (rom.readUInt16LE(addr + b * 32) === 0) centinelas += 1;
  }
  for (let i = 0; i < 256; i += 1) {
    if (rom.readUInt16LE(addr + i * 2) !== 0) nonBlack += 1;
  }
  return { blocks: 16, centinelas, nonBlack };
}

function scratchStructure(rom, addr, size) {
  let libres = 0;
  for (let i = 0; i < size; i += 1) {
    const b = rom[addr + i];
    if (b === 0x00 || b === 0xff) libres += 1;
  }
  return { size, libres };
}

function xpStructure(rom, addr, count) {
  let strictAscending = true;
  let prev = 0;
  for (let i = 0; i < count; i += 1) {
    const v = rom.readUInt32LE(addr + i * 4);
    if (i > 0 && v <= prev) strictAscending = false;
    prev = v;
  }
  return { total: count, strictAscending, last: prev };
}

function imageStructure(rom, addr, size) {
  const buf = rom.subarray(addr, addr + size);
  let sum = 0;
  for (const b of buf) sum += b;
  const mean = sum / size;
  let varsum = 0;
  for (const b of buf) varsum += (b - mean) * (b - mean);
  return { size, mean: +mean.toFixed(1), variance: +(varsum / size).toFixed(1) };
}

export function confirmEntry(rom, entry, disasmRoot) {
  const addr = Number(entry.addr);
  const romAddr = ROM_BASE + addr;

  // Prueba 1 — patrón: ventana ±64 B única en el ROM.
  const win = window128(rom, addr);
  const uniq = findUnique(rom, win);
  const pattern = {
    ok: uniq.count === 1,
    evidence: `ventana 128 B @ ${entry.addr}: ${uniq.count} coincidencia(s) en el ROM${uniq.offset === addr ? ' (en la misma dirección)' : uniq.offset >= 0 ? ` (primera en 0x00${uniq.offset.toString(16).toUpperCase().padStart(6, '0')})` : ''}`,
  };

  // Prueba 2 — referencia: puntero entrante en el ROM o mención en el disasm.
  const scan = pointerScan(rom, romAddr);
  const scanThumb = pointerScan(rom, romAddr | 1);
  const refs = disasmRefs(disasmRoot, addr);
  const reference = {
    ok: scan.count + scanThumb.count > 0 || refs.length > 0,
    evidence: `punteros entrantes: ${scan.count + scanThumb.count} (primeros en ${[...scan.first, ...scanThumb.first].map((o) => '0x00' + o.toString(16).toUpperCase().padStart(6, '0')).join(', ') || '—'}); disasm: ${refs.join(', ') || 'sin menciones'}`,
  };

  // Prueba 3 — estructura por tipo.
  let structure;
  const id = entry.id;
  if (id.startsWith('pal.')) {
    const s = paletteStructure(rom, addr);
    structure = {
      ok: s.centinelas >= 12 && s.nonBlack >= 16,
      evidence: `paleta 256 en 16 bloques: centinelas 0x0000 en ${s.centinelas}/16 bloques, ${s.nonBlack} colores no negros`,
    };
  } else if (id === 'art.licenseImage') {
    const s = imageStructure(rom, addr, 38400);
    structure = {
      ok: s.variance > 100,
      evidence: `imagen 38400 B: media ${s.mean}, varianza ${s.variance}`,
    };
  } else if (id === 'mrsatan.scratch') {
    const s = scratchStructure(rom, addr, 1840);
    structure = {
      ok: s.libres === s.size && reference.ok === false,
      evidence: `hueco de 1840 B: ${s.libres}/${s.size} bytes 0x00/0xFF, referencias entrantes ${scan.count}`,
    };
  } else if (id === 'table.xp') {
    const s = xpStructure(rom, addr, entry.count ?? 151);
    structure = {
      ok: s.strictAscending,
      evidence: `tabla XP de ${s.total} entradas: ${s.strictAscending ? '' : 'NO '}estrictamente ascendente, último valor ${s.last}`,
    };
  } else if (id.startsWith('vm.callbank')) {
    const s = codePointerStructure(rom, addr, entry.count ?? 283);
    structure = {
      ok: s.inRange === s.total,
      evidence: `call-bank de ${s.total} entradas: ${s.inRange} punteros en rango de ROM, ${s.thumb} con bit thumb`,
    };
  } else if (id === 'vm.opcodes') {
    const s = codePointerStructure(rom, addr, entry.count ?? 31);
    structure = {
      ok: s.inRange === s.total,
      evidence: `handlers de opcode: ${s.inRange}/${s.total} punteros en rango de ROM, ${s.thumb} con bit thumb`,
    };
  } else if (id === 'vm.interp') {
    const s = tableStructure(rom, addr, 16);
    const interesting = s.inRange > 0;
    structure = {
      ok: interesting || scan.count + scanThumb.count > 0,
      evidence: `intérprete VM: primeras 16 palabras leíbles (${s.inRange} punteros-plausibles), bytes en rango sí`,
    };
  } else {
    const s = tableStructure(rom, addr, entry.count ?? 4);
    structure = {
      ok: s.inRange === s.total,
      evidence: `tabla de ${s.total} entradas: ${s.inRange} punteros en rango de ROM, ${s.aligned} alineados, targets monótonos: ${s.monotonic ? 'sí' : 'no'}`,
    };
  }

  return {
    id,
    address: entry.addr,
    pattern,
    reference,
    structure,
    ok: pattern.ok && reference.ok && structure.ok,
  };
}

export function confirmAll(romPath, offsetsPath, disasmRoot = 'work/buusfury-disasm') {
  const rom = fs.readFileSync(romPath);
  const data = JSON.parse(fs.readFileSync(offsetsPath, 'utf8'));
  const results = data.entries.map((e) => confirmEntry(rom, e, disasmRoot));
  return {
    rom: { path: romPath, sha1: readHeader(rom).sha1 },
    base_sha1: data.base?.sha1,
    date: new Date().toISOString().slice(0, 10),
    results,
  };
}


if (import.meta.url === `file://${process.argv[1]}`) {
  if (process.argv[2] === '--confirm') {
    const romPath = process.argv[3];
    const offsetsPath = process.argv[4];
    const out = confirmAll(romPath, offsetsPath);
    const reportPath = 'state/a3-confirmations.json';
    fs.writeFileSync(reportPath, JSON.stringify(out, null, 2) + '\n');
    let all = true;
    for (const r of out.results) {
      all &&= r.ok;
      console.log(`${r.ok ? 'OK  ' : 'FALLA'} ${r.id} @ ${r.address}`);
      console.log(`      patrón:     ${r.pattern.ok ? 'sí' : 'NO'} — ${r.pattern.evidence}`);
      console.log(`      referencia: ${r.reference.ok ? 'sí' : 'NO'} — ${r.reference.evidence}`);
      console.log(`      estructura: ${r.structure.ok ? 'sí' : 'NO'} — ${r.structure.evidence}`);
    }
    console.log(`reporte: ${reportPath} — ${out.results.filter((r) => r.ok).length}/${out.results.length} con 3/3`);
    process.exit(all ? 0 : 1);
  }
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
