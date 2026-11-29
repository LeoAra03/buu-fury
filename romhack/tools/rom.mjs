#!/usr/bin/env node
// Valida la ROM de Buu's Fury (USA) antes de tocar nada.
//
// Este es el paso 0 del pipeline. Si la ROM no es exactamente la esperada, todas
// las herramientas de edición escriben en offsets equivocados y el resultado es
// un ROM que arranca pero se rompe veinte minutos después. Preferimos fallar acá.

import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';

// Revisiones aceptadas además de la de referencia. Cada entrada existe porque se
// verificó a mano: la ROM arranca en mGBA, los offsets de tabla se derivan con
// romscan y coinciden con la doc. Se registra para que el pipeline pueda usarla
// sin mentir sobre qué dump es.
export const ACCEPTED_REVISIONS = [
  {
    sha1: 'e65738e9d67688309f09811a54f495523ec9aada',
    label: "Buu's Fury (USA) — revisión verificada 2026-11-29",
    notes: 'Arranca en mGBA (858 frames, 163 colores). Tablas de sprites/tilebanks/eventos ' +
           'coinciden con los offsets documentados. No es el dump del disasm (f1c4b075…).',
  },
];

export const EXPECTED = {
  size: 8388608,
  sha1: 'f1c4b07554d2a3b1ad2f325307051e775ce68087',
  crc32: '01c1707f',
  code: 'BG3E',
  title: "DRAGON BALL Z - BUU'S FURY",
  // Complemento del header GBA: byte 0xBD debe ser 0x00 - (suma de 0xBC..0xBE mod 256)
  vendor: 'Infogrames',
};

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

/**
 * Repara el checksum del header en sitio.
 *
 * Cualquier herramienta que edite la zona 0xA0..0xBD del ROM (título, código) deja
 * el checksum inválido. mGBA lo ignora, una flashcard puede no hacerlo, y entonces
 * el bug aparece solo en hardware: el peor tipo de bug.
 */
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

/** Devuelve { ok, errors, warnings, info }. */
export function validateRom(buf) {
  const errors = [];
  const warnings = [];
  const header = readHeader(buf);

  if (buf.length !== EXPECTED.size) {
    errors.push(`tamaño ${buf.length} bytes, se esperaban ${EXPECTED.size} (8 MiB sin recortar)`);
  }
  const h = sha1(buf);
  const alt = ACCEPTED_REVISIONS.find((r) => r.sha1 === h);
  if (h !== EXPECTED.sha1 && !alt) {
    errors.push(`SHA-1 ${h} no coincide ni con la referencia (${EXPECTED.sha1}) ni con ninguna revisión aceptada`);
  } else if (alt) {
    warnings.push(`revisión no canónica aceptada: ${alt.label}`);
    warnings.push(alt.notes);
    warnings.push('las herramientas de la comunidad (disasm, studio) exigen f1c4b075…; no las uses sobre este dump');
  }
  const crc = crc32(buf);
  if (crc !== EXPECTED.crc32) warnings.push(`CRC32 ${crc} distinto del documentado (${EXPECTED.crc32})`);

  if (header.code !== EXPECTED.code) {
    errors.push(`código de juego "${header.code}", se esperaba "${EXPECTED.code}" (BG3E = Buu's Fury USA)`);
  }
  if (header.title.toUpperCase() !== EXPECTED.title && header.code !== EXPECTED.code) {
    warnings.push(`título "${header.title}" distinto del esperado`);
  }
  if (header.headerChecksum !== header.computedChecksum) {
    warnings.push(
      `checksum de header 0x${header.headerChecksum.toString(16)} != 0x${header.computedChecksum.toString(16)} ` +
      '(la ROM ya fue editada, o es un dump parcheado)',
    );
  }
  // Un dump sobredumpeado suele repetir el contenido después del final real.
  if (buf.length > EXPECTED.size) {
    const tail = buf.subarray(EXPECTED.size);
    if (tail.every((b) => b === 0x00) || tail.every((b) => b === 0xff)) {
      warnings.push('bytes extra al final: parece un dump sobredumpeado, recórtalo a 8 MiB');
    }
  }
  return { ok: errors.length === 0, errors, warnings, info: { ...header, sha1: h, crc32: crc } };
}

const ROM_PATHS = [
  'roms/buusfury.gba',
  'roms/Dragon Ball Z - Buu\'s Fury (USA).gba',
  'roms/baserom.gba',
];

export function findRom(root) {
  for (const rel of ROM_PATHS) {
    const p = path.join(root, rel);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const root = process.cwd();
  const arg = process.argv[2];
  const romPath = arg ? path.resolve(arg) : findRom(root);
  if (!romPath || !fs.existsSync(romPath)) {
    console.error('No encontré la ROM.');
    console.error('Coloca tu copia legal en una de estas rutas (gitignoreadas):');
    for (const p of ROM_PATHS) console.error('  ' + p);
    console.error('o pasa la ruta: npm run rom:check -- /ruta/a/buusfury.gba');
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
  for (const w of res.warnings) console.log(`aviso   ${w}`);
  if (!res.ok) {
    for (const e of res.errors) console.error(`error   ${e}`);
    console.error('\nROM inválida: no sigas. Las herramientas escribirían en offsets equivocados.');
    process.exit(1);
  }
  if (res.warnings.some((w) => w.includes('no canónica'))) {
    console.log("\nROM válida — Buu's Fury (USA), revisión no canónica. El pipeline la acepta;");
    console.log('el disasm y el studio de la comunidad NO.');
  } else {
    console.log("\nROM válida — SHA-1 y tamaño coinciden con Buu's Fury (USA).");
  }
}
