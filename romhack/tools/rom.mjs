#!/usr/bin/env node
// Valida la ROM activa configurada en state/roms.json y selecciona su perfil.
// El SHA-1 y la ruta no se fijan en el código: viven en configuración/perfil.

import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { getConfiguredBase, listBaseProfiles, readBaseProfile, REPO_ROOT } from './base.mjs';
const ACTIVE_BASE = getConfiguredBase();
const ACTIVE_PROFILE = readBaseProfile(ACTIVE_BASE.sha1);

export const EXPECTED = {
  sha1: ACTIVE_BASE.sha1,
  size: ACTIVE_BASE.size,
  code: ACTIVE_BASE.code,
  title: ACTIVE_BASE.title ?? ACTIVE_PROFILE?.base?.title ?? '',
  crc32: ACTIVE_BASE.crc32 ?? ACTIVE_PROFILE?.base?.crc32 ?? '',
  vendor: ACTIVE_BASE.vendor ?? 'Infogrames',
};

export const ACCEPTED_REVISIONS = listBaseProfiles()
  .filter((profile) => profile.base.sha1 !== ACTIVE_BASE.sha1)
  .map((profile) => ({
    sha1: profile.base.sha1,
    label: profile.base.label ?? profile.base.id ?? profile.base.sha1,
    notes: profile.base.notes ?? `Perfil registrado en ${path.relative(REPO_ROOT, profile.profilePath)}.`,
  }));

export function readHeader(buf) {
  const title = buf.toString('latin1', 0xa0, 0xac).replace(/\0+$/, '').trim();
  return {
    entry: buf.readUInt32LE(0),
    title,
    code: buf.toString('latin1', 0xac, 0xb0),
    maker: buf.toString('latin1', 0xb0, 0xb2),
    version: buf[0xbc],
    headerChecksum: buf[0xbd],
    computedChecksum: headerChecksum(buf),
    size: buf.length,
  };
}

/** El byte 0xBD del header GBA. */
export function headerChecksum(buf) {
  let sum = 0;
  for (let i = 0xa0; i <= 0xbc; i++) sum = (sum - buf[i]) & 0xff;
  return (sum - 0x19) & 0xff;
}

/** Repara el checksum de cabecera en sitio. */
export function fixHeaderChecksum(buf) {
  const before = buf[0xbd];
  buf[0xbd] = headerChecksum(buf);
  return { before, after: buf[0xbd], changed: before !== buf[0xbd] };
}

export function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return ((c ^ -1) >>> 0).toString(16).padStart(8, '0');
}

export function sha1(buf) {
  return crypto.createHash('sha1').update(buf).digest('hex');
}

/** Devuelve { ok, errors, warnings, info }; las revisiones vienen de bases/<sha1>.json. */
export function validateRom(buf) {
  const errors = [];
  const warnings = [];
  const header = readHeader(buf);
  const measuredSha1 = sha1(buf);
  const profile = readBaseProfile(measuredSha1);
  const registeredRevision = ACCEPTED_REVISIONS.find((item) => item.sha1 === measuredSha1) ?? null;
  const revision = profile?.base ?? (registeredRevision ? { ...ACTIVE_BASE, ...registeredRevision } : ACTIVE_BASE);
  const isActiveBase = measuredSha1 === ACTIVE_BASE.sha1;

  if (buf.length !== revision.size) {
    errors.push(`tamaño ${buf.length} bytes, el perfil ${revision.sha1} declara ${revision.size}`);
  }
  if (!isActiveBase && !profile && !registeredRevision) {
    errors.push(`SHA-1 ${measuredSha1} no coincide con la base configurada ni con un perfil en bases/<sha1>.json`);
  } else if (!isActiveBase) {
    warnings.push(`revisión registrada pero no canónica/activa: ${revision.label ?? revision.id ?? measuredSha1}`);
  }
  if (header.code !== revision.code) {
    errors.push(`código de juego "${header.code}", el perfil ${revision.sha1} espera "${revision.code}"`);
  }
  if (revision.title && header.title.toUpperCase() !== revision.title.toUpperCase()) {
    warnings.push(`título "${header.title}" distinto del perfil ("${revision.title}")`);
  }
  if (revision.crc32) {
    const measuredCrc = crc32(buf);
    if (measuredCrc !== revision.crc32.toLowerCase()) {
      warnings.push(`CRC32 ${measuredCrc} distinto del perfil (${revision.crc32})`);
    }
  }
  if (header.headerChecksum !== header.computedChecksum) {
    warnings.push(
      `checksum de header 0x${header.headerChecksum.toString(16)} != 0x${header.computedChecksum.toString(16)} ` +
      '(la ROM ya fue editada, o es un dump parcheado)',
    );
  }
  if (buf.length > revision.size) {
    const tail = buf.subarray(revision.size);
    if (tail.every((b) => b === 0x00) || tail.every((b) => b === 0xff)) {
      warnings.push('bytes extra al final: parece un dump sobredumpeado');
    }
  }
  return {
    ok: errors.length === 0,
    errors,
    warnings,
    info: { ...header, sha1: measuredSha1, crc32: crc32(buf), activeBase: isActiveBase, profile: profile?.profilePath ?? null },
  };
}

function findRegistryRoot(start) {
  let directory = path.resolve(start);
  while (true) {
    if (fs.existsSync(path.join(directory, 'state', 'roms.json'))) return directory;
    const parent = path.dirname(directory);
    if (parent === directory) return null;
    directory = parent;
  }
}

export function findRom(start = REPO_ROOT) {
  const registryRoot = findRegistryRoot(start);
  if (!registryRoot) return null;
  const base = getConfiguredBase(registryRoot);
  return fs.existsSync(base.resolvedPath) ? base.resolvedPath : null;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const root = process.cwd();
  const arg = process.argv[2];
  const romPath = arg ? path.resolve(arg) : findRom(root);
  if (!romPath || !fs.existsSync(romPath)) {
    console.error('No encontré la base configurada.');
    console.error('Declara base.path y base.sha1 en state/roms.json o pasa una ruta explícita.');
    process.exit(1);
  }
  const buf = fs.readFileSync(romPath);
  const res = validateRom(buf);
  console.log(`rom     ${path.relative(root, romPath)}`);
  console.log(`tamaño  ${res.info.size} bytes (${(res.info.size / 1048576).toFixed(1)} MiB)`);
  console.log(`sha1    ${res.info.sha1}`);
  console.log(`crc32   ${res.info.crc32}`);
  console.log(`título  ${res.info.title}`);
  console.log(`código  ${res.info.code}  versión ${res.info.version}`);
  console.log(`perfil  ${res.info.profile ? path.relative(REPO_ROOT, res.info.profile) : 'base activa'}`);
  for (const warning of res.warnings) console.log(`aviso   ${warning}`);
  if (!res.ok) {
    for (const error of res.errors) console.error(`error   ${error}`);
    console.error('\nROM inválida para el perfil seleccionado.');
    process.exit(1);
  }
  console.log('\nROM válida según state/roms.json y su perfil.');
}
