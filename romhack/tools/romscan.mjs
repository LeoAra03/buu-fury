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
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { decodePalette } from './tiles.mjs';
import { readHeader, sha1, findRom } from './rom.mjs';
import { getConfiguredBase, readBaseProfile, REPO_ROOT } from './base.mjs';

const ROM_BASE = 0x08000000;
const TOOL_DIR = path.dirname(fileURLToPath(import.meta.url));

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

function romTargetOffset(value, romLength) {
  if (value < ROM_BASE || value >= ROM_BASE + romLength) return null;
  return value - ROM_BASE;
}

/** Find self-delimiting 79 x 12-byte asset directories without an address seed. */
export function findAssetDirectoryCandidates(rom, {
  count = 79,
  stride = 12,
  pointerOffset = 0,
  lengthOffset = 8,
  terminalPadding = 2,
} = {}) {
  if (!Buffer.isBuffer(rom)) throw new TypeError('findAssetDirectoryCandidates requires a Buffer');
  const candidates = [];
  const lastStart = rom.length - count * stride;
  for (let start = 0; start <= lastStart; start += 4) {
    const first = romTargetOffset(rom.readUInt32LE(start + pointerOffset), rom.length);
    if (first === null || start + lengthOffset + 2 > rom.length) continue;
    let previous = -1;
    let blockBytes = 0;
    let valid = true;
    for (let index = 0; index < count; index += 1) {
      const record = start + index * stride;
      const target = romTargetOffset(rom.readUInt32LE(record + pointerOffset), rom.length);
      const length = rom.readUInt16LE(record + lengthOffset);
      if (target === null || length === 0 || target <= previous) { valid = false; break; }
      if (index + 1 < count) {
        const next = romTargetOffset(rom.readUInt32LE(record + stride + pointerOffset), rom.length);
        if (next === null || target + length !== next) { valid = false; break; }
      } else if (target + length + terminalPadding !== start) {
        valid = false;
        break;
      }
      previous = target;
      blockBytes += length;
    }
    if (valid) {
      candidates.push({
        offset: start,
        address: `0x${start.toString(16).toUpperCase()}`,
        count,
        stride,
        pointerOffset,
        lengthOffset,
        terminalPadding,
        blockStart: first,
        blockEnd: start - terminalPadding,
        blockBytes,
      });
    }
  }
  return candidates;
}

export function discoverAssetDirectory(rom, options = {}) {
  const candidates = findAssetDirectoryCandidates(rom, options);
  return {
    ok: candidates.length === 1,
    candidates,
    directory: candidates.length === 1 ? candidates[0] : null,
    reason: candidates.length === 0 ? 'asset-directory-not-found' : candidates.length > 1 ? 'asset-directory-ambiguous' : null,
  };
}

function allPointerSites(rom, targetAddress) {
  const sites = [];
  for (let offset = 0; offset + 4 <= rom.length; offset += 4) {
    const value = rom.readUInt32LE(offset);
    if (value === targetAddress || value === (targetAddress | 1)) sites.push(offset);
  }
  return sites;
}

function musicRecordCandidates(rom, instrumentDirectory, {
  count = 53,
  stride = 20,
  instrumentPointerOffset = 8,
  blockPointerOffset = 12,
  payloadPointerOffsets = [0, 4],
  countOffset = 16,
  paddingOffset = 18,
} = {}) {
  const instrumentAddress = ROM_BASE + instrumentDirectory.offset;
  const instrumentEnd = instrumentDirectory.offset + instrumentDirectory.count * instrumentDirectory.stride;
  const lowAddress = ROM_BASE + instrumentEnd;
  const highAddress = ROM_BASE + rom.length;
  const sites = allPointerSites(rom, instrumentAddress);
  const candidates = [];
  for (const fieldOffset of sites) {
    const start = fieldOffset - instrumentPointerOffset;
    if (start < 0 || start % 4 !== 0 || start + count * stride > rom.length) continue;
    let valid = true;
    let minimumCount = 0xffff;
    let maximumCount = 0;
    for (let index = 0; index < count; index += 1) {
      const record = start + index * stride;
      if (rom.readUInt32LE(record + instrumentPointerOffset) !== instrumentAddress
          || rom.readUInt32LE(record + blockPointerOffset) !== ROM_BASE + instrumentEnd
          || rom.readUInt16LE(record + paddingOffset) !== 0) {
        valid = false;
        break;
      }
      const itemCount = rom.readUInt16LE(record + countOffset);
      if (itemCount === 0) { valid = false; break; }
      minimumCount = Math.min(minimumCount, itemCount);
      maximumCount = Math.max(maximumCount, itemCount);
      for (const offset of payloadPointerOffsets) {
        const pointer = rom.readUInt32LE(record + offset);
        if (pointer < lowAddress || pointer >= highAddress) { valid = false; break; }
      }
      if (!valid) break;
    }
    if (valid) {
      candidates.push({
        offset: start,
        address: `0x${start.toString(16).toUpperCase()}`,
        count,
        stride,
        instrumentPointerOffset,
        instrumentAddress,
        blockPointerOffset,
        blockPointerAddress: ROM_BASE + instrumentEnd,
        payloadPointerOffsets,
        minimumCount,
        maximumCount,
        pointerOccurrences: sites.length,
      });
    }
  }
  return { candidates, pointerSites: sites };
}

/**
 * Blindly locate the music directory by first discovering the adjacent,
 * self-delimiting instrument directory, then following its pointer from the
 * fixed field in the 53 records. No old-dump bytes or address seed are used.
 */
export function blindSearchBgm(rom, options = {}) {
  const directoryResult = discoverAssetDirectory(rom, options.instrumentDirectory);
  if (!directoryResult.ok) {
    return {
      ok: false,
      address: null,
      instrumentDirectory: directoryResult,
      candidates: [],
      confirmations: [],
      roundTrip: null,
      reason: directoryResult.reason,
    };
  }
  const instrumentDirectory = directoryResult.directory;
  const records = musicRecordCandidates(rom, instrumentDirectory, options.musicRecords);
  const candidates = records.candidates;
  if (candidates.length !== 1) {
    return {
      ok: false,
      address: null,
      instrumentDirectory: directoryResult,
      candidates,
      pointerSites: records.pointerSites,
      confirmations: [],
      roundTrip: null,
      reason: candidates.length ? 'music-table-ambiguous' : 'music-table-not-found',
    };
  }

  const found = candidates[0];
  const tableBytes = rom.subarray(found.offset, found.offset + found.count * found.stride);
  const signatureSha256 = crypto.createHash('sha256').update(tableBytes).digest('hex');
  const signatureMatches = [];
  let from = 0;
  while (from <= rom.length - tableBytes.length) {
    const hit = rom.indexOf(tableBytes, from);
    if (hit < 0) break;
    signatureMatches.push(hit);
    from = hit + 1;
  }
  const roundTrip = {
    address: found.offset,
    signatureLength: tableBytes.length,
    signatureSha256,
    matches: signatureMatches,
    sameAddress: signatureMatches.length === 1 && signatureMatches[0] === found.offset,
  };

  const instrumentConfirm = {
    id: 'instrument-directory-block-tiling',
    ok: true,
    evidence: `${instrumentDirectory.count} records x ${instrumentDirectory.stride} B; ${instrumentDirectory.blockBytes} B of blocks tile [0x${instrumentDirectory.blockStart.toString(16).toUpperCase()}, 0x${instrumentDirectory.blockEnd.toString(16).toUpperCase()}) with ${instrumentDirectory.terminalPadding} B before the directory`,
  };
  const recordsConfirm = {
    id: 'music-record-schema',
    ok: true,
    evidence: `${found.count} records x ${found.stride} B; +${found.instrumentPointerOffset} points to the discovered instrument directory and +${found.blockPointerOffset} to its end in every record; +0/+4 are in-ROM payload pointers; +18 is zero`,
  };
  const xrefSites = allPointerSites(rom, ROM_BASE + found.offset);
  const referencesConfirm = {
    id: 'incoming-pointer-xrefs',
    ok: xrefSites.length > 0,
    sites: xrefSites,
    evidence: `${xrefSites.length} aligned ROM pointer literal(s) reference the discovered table at ${xrefSites.map((site) => `0x${site.toString(16).toUpperCase()}`).join(', ') || 'none'}`,
  };
  const confirmations = [instrumentConfirm, recordsConfirm, referencesConfirm];
  const ok = confirmations.every((confirmation) => confirmation.ok) && roundTrip.sameAddress;
  return {
    ok,
    address: found.offset,
    addressHex: found.address,
    entryCount: found.count,
    stride: found.stride,
    instrumentTable: instrumentDirectory.offset,
    instrumentTableHex: instrumentDirectory.address,
    instrumentCount: instrumentDirectory.count,
    instrumentStride: instrumentDirectory.stride,
    instrumentDirectory,
    candidates,
    pointerSites: records.pointerSites,
    confirmations,
    roundTrip,
    reason: ok ? null : 'confirmation-or-round-trip-failed',
    method: 'blind structural search: self-delimiting 79x12 asset directory, then 53x20 records linking it at +8',
  };
}

export function validateBgmAddress(rom, expectedAddress, options = {}) {
  const result = blindSearchBgm(rom, options);
  return {
    ...result,
    expectedAddress,
    exactAddress: result.address === expectedAddress,
    ok: result.ok && result.address === expectedAddress,
  };
}

export function disasmRefs(disasmRoot, fileOffset) {
  const busHex = (ROM_BASE + fileOffset).toString(16).toUpperCase().padStart(8, '0');
  const offsetHex = fileOffset.toString(16).toUpperCase();
  const numeric = new RegExp(`(?<![0-9a-f_])(?:0x)?(?:${busHex}|${offsetHex})(?![0-9a-f_])`, 'i');
  const symbol = new RegExp(`\\b(?:loc|sub|arm|unk|data|obj)_0*${busHex}(?![0-9a-f_])`, 'i');
  const labelDefinition = /^\s*\|[^|]+\|\s*$/;
  const assemblyDirective = /^\s*(?:INCBIN|INCLUDE|EXPORT|EQU|CODE(?:16|32)?|ALIGN|AREA|END|THUMB|ARM)\b/i;
  const hits = [];
  const asmRoot = path.join(disasmRoot, 'asm');
  const walk = (dir) => {
    if (!fs.existsSync(dir) || hits.length >= 8) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (hits.length >= 8) break;
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(file);
      } else if (/\.(s|inc)$/i.test(entry.name)) {
        const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
        for (let index = 0; index < lines.length && hits.length < 8; index += 1) {
          const line = lines[index];
          const trimmed = line.trim();
          if (!trimmed || /^[;#]|\/\//.test(trimmed) || labelDefinition.test(line) || assemblyDirective.test(line)) continue;
          if (numeric.test(line) || symbol.test(line)) hits.push(`${path.relative(disasmRoot, file)}:${index + 1}`);
        }
      }
    }
  };
  walk(asmRoot);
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

/** Normalize a file offset or GBA ROM-bus address to a byte offset. */
export function fileOffsetForAddress(address, romLength) {
  const value = typeof address === 'number' ? address : Number(address);
  if (!Number.isSafeInteger(value) || value < 0) throw new TypeError(`invalid ROM address: ${address}`);
  const offset = value >= ROM_BASE && value < ROM_BASE + romLength ? value - ROM_BASE : value;
  if (offset >= romLength) throw new RangeError(`ROM address ${address} is out of range`);
  return offset;
}

/** Full, overlapping byte matches; used by each offset's self-derived round trip. */
export function findMatches(rom, needle) {
  if (!Buffer.isBuffer(rom) || !Buffer.isBuffer(needle)) throw new TypeError('findMatches requires Buffers');
  if (needle.length === 0 || needle.length > rom.length) return [];
  const matches = [];
  let from = 0;
  while (from <= rom.length - needle.length) {
    const at = rom.indexOf(needle, from);
    if (at < 0) break;
    matches.push(at);
    from = at + 1;
  }
  return matches;
}

function rejectedEntry(entry, baseSha1, reason, status = 'BLOCKED') {
  return {
    id: entry.id,
    address: entry.addr ?? null,
    base_sha1: baseSha1,
    status,
    confirmations: [],
    roundTrip: null,
    reason,
    ok: false,
  };
}

/**
 * A3 evidence must come from the configured base itself. The specialized BGM
 * blind search is retained as a separate current-base exploration; BGM is not
 * one of the 13 legacy A3 seed IDs and is never counted in that denominator.
 */
export function confirmEntry(rom, entry, { expectedAddress = null, ...options } = {}) {
  const measuredBaseSha1 = sha1(rom);
  if (entry.base_sha1 && entry.base_sha1.toLowerCase() !== measuredBaseSha1) {
    return rejectedEntry(entry, measuredBaseSha1,
      `entry.base_sha1 ${entry.base_sha1} differs from configured base ${measuredBaseSha1}`);
  }
  if (entry.id !== 'bgm.table' && entry.id !== 'music.table' && entry.kind !== 'musicTable') {
    return rejectedEntry(entry, measuredBaseSha1, `no blind-search strategy registered for ${entry.id}`, 'PENDING');
  }
  const result = blindSearchBgm(rom, options);
  const requestedAddress = expectedAddress ?? entry.addr;
  const expected = requestedAddress == null ? null : fileOffsetForAddress(requestedAddress, rom.length);
  const exactAddress = expected === null || expected === result.address;
  const ok = result.ok && exactAddress;
  return {
    id: entry.id,
    address: entry.addr ?? null,
    derivedAddress: result.addressHex ?? null,
    base_sha1: measuredBaseSha1,
    status: ok ? 'VERIFIED' : 'BLOCKED',
    confirmations: result.confirmations,
    roundTrip: result.roundTrip,
    exactAddress,
    expectedAddress: requestedAddress,
    discovery: {
      method: result.method,
      instrumentTable: result.instrumentTableHex ?? null,
      instrumentCount: result.instrumentCount ?? null,
      instrumentStride: result.instrumentStride ?? null,
      entryCount: result.entryCount ?? null,
      stride: result.stride ?? null,
      candidateCount: result.candidates?.length ?? 0,
    },
    reason: result.reason,
    ok,
  };
}

/**
 * Confirm a profile against its own configured ROM. `sourceRomPath` is
 * intentionally unsupported: byte signatures are never borrowed from an old
 * dump. Each result carries its own base_sha1 and round-trip evidence.
 */
export function confirmAll(targetRomPath, offsetsPath = null, {
  disasmRoot = path.join(REPO_ROOT, 'work', 'buusfury-disasm'),
  expectedAddress = null,
  root = REPO_ROOT,
} = {}) {
  const targetRom = fs.readFileSync(targetRomPath);
  const configuredBase = getConfiguredBase(root);
  const targetSha1 = sha1(targetRom);
  if (targetSha1 !== configuredBase.sha1) {
    throw new Error(`ROM ${targetSha1} does not match configured base ${configuredBase.sha1}`);
  }
  if (targetRom.length !== configuredBase.size) {
    throw new Error(`ROM size ${targetRom.length} does not match configured base size ${configuredBase.size}`);
  }
  const profile = readBaseProfile(configuredBase.sha1, root);
  const sourcePath = offsetsPath ?? path.join(root, 'state', 'offsets.json');
  const catalog = JSON.parse(fs.readFileSync(sourcePath, 'utf8'));
  const profileEntries = new Map((profile?.entries ?? []).map((entry) => [entry.id, entry]));
  const entries = (catalog.entries ?? []).map((entry) => profileEntries.get(entry.id) ?? entry);
  for (const entry of profileEntries.values()) {
    if (!entries.some((candidate) => candidate.id === entry.id)) entries.push(entry);
  }
  const results = entries.map((entry) => confirmEntry(targetRom, entry, {
    expectedAddress: entry.id === 'bgm.table' ? expectedAddress ?? entry.addr : null,
    disasmRoot,
  }));
  return {
    schema: 'log4-a3-confirmations/v2',
    date: new Date().toISOString().slice(0, 10),
    target: {
      path: path.resolve(targetRomPath),
      pathInRegistry: configuredBase.path,
      sha1: targetSha1,
      size: targetRom.length,
      code: readHeader(targetRom).code,
    },
    profile: profile?.profilePath ? path.relative(root, profile.profilePath) : null,
    scope: {
      name: '13 legacy A3 seed offsets',
      bgmDiscovery: 'state/bgm-discovery.json is a separate configured-base exploration and is excluded from this denominator',
    },
    entries: results,
    summary: {
      total: results.length,
      verified: results.filter((result) => result.ok).length,
      blocked: results.filter((result) => result.status === 'BLOCKED').length,
      pending: results.filter((result) => result.status === 'PENDING').length,
    },
  };
}

export function writeBgmReport(romPath, { outPath = path.join(REPO_ROOT, 'state', 'bgm-discovery.json'), expectedAddress = null } = {}) {
  const rom = fs.readFileSync(romPath);
  const configuredBase = getConfiguredBase();
  const measuredSha1 = sha1(rom);
  if (measuredSha1 !== configuredBase.sha1 || rom.length !== configuredBase.size) {
    throw new Error(`BGM discovery requires configured base ${configuredBase.sha1} (${configuredBase.size} bytes), got ${measuredSha1} (${rom.length} bytes)`);
  }
  const result = blindSearchBgm(rom);
  const exactAddress = expectedAddress === null
    ? null
    : result.address === fileOffsetForAddress(expectedAddress, rom.length);
  const structuralPass = result.ok && (exactAddress === null || exactAddress);
  const discovery = {
    id: 'bgm.table',
    address: result.addressHex ?? null,
    base_sha1: measuredSha1,
    status: structuralPass ? 'STRUCTURAL_PASS_NOT_A3' : 'BLOCKED',
    classification: 'exploratory-current-base-discovery',
    countedInA3: false,
    confirmations: result.confirmations,
    roundTrip: result.roundTrip,
    exactAddress,
    expectedAddress,
    discovery: {
      method: result.method,
      instrumentTable: result.instrumentTableHex ?? null,
      instrumentCount: result.instrumentCount ?? null,
      instrumentStride: result.instrumentStride ?? null,
      entryCount: result.entryCount ?? null,
      stride: result.stride ?? null,
      candidateCount: result.candidates?.length ?? 0,
    },
    details: result,
    ok: structuralPass,
  };
  const report = {
    schema: 'log4-bgm-discovery/v1',
    date: new Date().toISOString().slice(0, 10),
    target: {
      path: path.resolve(romPath),
      pathInRegistry: configuredBase.path,
      sha1: measuredSha1,
      size: rom.length,
    },
    scope: {
      classification: 'standalone configured-base discovery',
      a3Denominator: 13,
      countedInA3: false,
      reason: 'The BGM candidate is not one of the 13 legacy A3 seed IDs and does not re-anchor any A3 seed.',
    },
    result: discovery,
    summary: {
      targets: 1,
      structuralPasses: structuralPass ? 1 : 0,
      countedInA3: 0,
    },
  };
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2) + '\n');
  return { report, outPath };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const option = (name) => process.argv.find((arg) => arg.startsWith(`${name}=`))?.slice(name.length + 1);
  if (process.argv[2] === '--blind-bgm') {
    const romPath = process.argv[3] ?? getConfiguredBase().resolvedPath;
    const expectedAddress = option('--expect') ?? null;
    const outPath = option('--out') ?? path.join(REPO_ROOT, 'state', 'bgm-discovery.json');
    const { report, outPath: written } = writeBgmReport(path.resolve(romPath), {
      outPath: path.resolve(outPath),
      expectedAddress,
    });
    const entry = report.result;
    console.log(`${entry.ok ? 'STRUCTURAL PASS (not A3)' : 'BLOCKED'} ${entry.id} @ ${entry.address ?? 'not found'} (base ${entry.base_sha1})`);
    for (const confirmation of entry.confirmations) {
      console.log(`  ${confirmation.ok ? 'PASS' : 'FAIL'} ${confirmation.id}: ${confirmation.evidence}`);
    }
    console.log(`  ${entry.roundTrip?.sameAddress ? 'PASS' : 'FAIL'} round-trip: ${entry.roundTrip?.matches?.map((n) => `0x${n.toString(16).toUpperCase()}`).join(', ') ?? 'not run'}; SHA-256 ${entry.roundTrip?.signatureSha256 ?? '—'}`);
    if (expectedAddress !== null) console.log(`  ${entry.exactAddress ? 'PASS' : 'FAIL'} expected address: ${expectedAddress}`);
    console.log(`report ${written} — A3 remains 0/13; this standalone BGM result is not counted`);
    process.exit(entry.ok ? 0 : 2);
  }
  if (process.argv[2] === '--confirm') {
    if (process.argv.some((arg) => arg.startsWith('--source='))) {
      console.error('legacy --source signatures are not supported; A3 derives from the configured base itself.');
      process.exit(2);
    }
    const targetRomPath = process.argv[3] ?? getConfiguredBase().resolvedPath;
    const offsetsPath = process.argv[4] && !process.argv[4].startsWith('--') ? process.argv[4] : null;
    const disasmRoot = path.resolve(option('--disasm') ?? path.join(REPO_ROOT, 'work', 'buusfury-disasm'));
    const reportPath = path.resolve(option('--out') ?? path.join(REPO_ROOT, 'state', 'a3-confirmations.json'));
    const out = confirmAll(path.resolve(targetRomPath), offsetsPath ? path.resolve(offsetsPath) : null, { disasmRoot });
    fs.mkdirSync(path.dirname(reportPath), { recursive: true });
    fs.writeFileSync(reportPath, JSON.stringify(out, null, 2) + '\n');
    for (const result of out.entries) {
      console.log(`${result.status.padEnd(8)} ${result.id} @ ${result.derivedAddress ?? result.address ?? '—'}`);
      for (const confirmation of result.confirmations ?? []) {
        console.log(`      ${confirmation.ok ? 'PASS' : 'FAIL'} ${confirmation.id} — ${confirmation.evidence}`);
      }
      if (result.reason) console.log(`      BLOCK ${result.reason}`);
    }
    console.log(`report ${reportPath} — ${out.summary.verified}/${out.summary.total} verified; ${out.summary.blocked} blocked`);
    process.exit(out.summary.verified === out.summary.total ? 0 : 2);
  }
  const romPath = process.argv[2] ?? findRom(REPO_ROOT);
  if (!romPath || !fs.existsSync(romPath)) {
    console.error(`no encontré la base configurada (${romPath ?? 'sin ruta'})`);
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
