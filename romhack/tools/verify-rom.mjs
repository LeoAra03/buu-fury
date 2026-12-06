// Verificación canónica de una imagen de Buu's Fury, sin descargarla.
//
// Este repositorio no aloja ni distribuye la ROM. Este script solo comprueba
// que el archivo que VOS ponés en romhack/roms/ sea la imagen correcta, y falla
// ruidosamente si no lo es. Los tres hashes son la autoridad, no el nombre del
// archivo.
//
// Uso:
//   node tools/verify-rom.mjs roms/buusfury.gba
//   node tools/verify-rom.mjs --json roms/buusfury.gba

import { readFileSync } from 'node:fs';
import { sha1 as _sha1, crc32 as _crc32 } from './romdiff.mjs';
import { createHash } from 'node:crypto';

export const SHA256_EXPECTED = '940ad5f01db4465b8877dfe739510cbf34f4ea3d390f3df13519808bc36f059e';

// El maestro: el que usa el desensamblado de la comunidad y sobre el que están
// medidos los offsets de §4 de la especificación. Cualquier otro hash es un
// dump secundario y se etiqueta como tal en los reportes.
export const MASTER = {
  sha1: 'f1c4b07554d2a3b1ad2f325307051e775ce68087',
  crc32: '01c1707f',
  sha256: SHA256_EXPECTED,
  size: 8388608,
  code: 'BG3E',
  title: "DRAGON BALL Z - BUU'S FURY",
};

export function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

function readHeader(buf) {
  return {
    title: buf.toString('latin1', 0xa0, 0xac).replace(/\0+$/, '').trim(),
    code: buf.toString('latin1', 0xac, 0xb0),
    maker: buf.toString('latin1', 0xb0, 0xb2),
    version: buf[0xbc],
  };
}

function headerChecksumOk(buf) {
  const stored = buf[0xbd];
  let sum = 0;
  for (let i = 0xa0; i <= 0xbc; i++) sum = (sum - buf[i]) & 0xff;
  return stored === (sum - 0x19) & 0xff;
}

/**
 * Verifica una imagen. Devuelve { ok, hashes, header, checks, problems }.
 * `ok` significa: es el maestro, byte por byte.
 */
export function verifyImage(buf) {
  const h = {
    size: buf.length,
    sha1: _sha1(buf),
    crc32: _crc32(buf),
    sha256: sha256(buf),
  };
  const header = readHeader(buf);

  const checks = [
    { name: 'tamaño', expect: MASTER.size, actual: h.size, ok: h.size === MASTER.size },
    { name: 'sha1', expect: MASTER.sha1, actual: h.sha1, ok: h.sha1 === MASTER.sha1 },
    { name: 'crc32', expect: MASTER.crc32, actual: h.crc32, ok: h.crc32 === MASTER.crc32 },
    { name: 'sha256', expect: MASTER.sha256, actual: h.sha256, ok: h.sha256 === MASTER.sha256 },
    { name: 'código', expect: MASTER.code, actual: header.code, ok: header.code === MASTER.code },
    {
      name: 'checksum de cabecera',
      expect: 'complemento',
      actual: headerChecksumOk(buf) ? 'complemento' : 'no cierra',
      ok: headerChecksumOk(buf),
    },
  ];

  const problems = checks.filter((c) => !c.ok).map((c) => `${c.name}: esperado ${c.expect}, obtenido ${c.actual}`);
  return { ok: problems.length === 0, hashes: h, header, checks, problems };
}

const isCli = process.argv[1] && import.meta.url === `file://${process.argv[1]}`;
if (isCli) {
  const args = process.argv.slice(2);
  const json = args.includes('--json');
  const file = args.find((a) => !a.startsWith('--'));
  if (!file) {
    console.error('uso: node tools/verify-rom.mjs [--json] <rom.gba>');
    process.exit(2);
  }

  let buf;
  try {
    buf = readFileSync(file);
  } catch {
    console.error(`no se pudo leer ${file}`);
    console.error('este repositorio no incluye la ROM: poné tu dump en romhack/roms/buusfury.gba');
    process.exit(2);
  }

  const r = verifyImage(buf);
  if (json) {
    console.log(JSON.stringify({ file, ...r }, null, 2));
  } else {
    console.log(`archivo: ${file}`);
    console.log(`  tamaño  ${r.hashes.size}`);
    console.log(`  crc32   ${r.hashes.crc32.toUpperCase()}`);
    console.log(`  sha1    ${r.hashes.sha1}`);
    console.log(`  sha256  ${r.hashes.sha256}`);
    console.log(`  título  ${JSON.stringify(r.header.title)}  código ${r.header.code}  rev ${r.header.version}`);
    console.log('');
    for (const c of r.checks) {
      console.log(`  ${c.ok ? '✓' : '✗'} ${c.name}`);
    }
    console.log('');
    if (r.ok) {
      console.log('NADA QUE REPORTAR: es el maestro.');
    } else {
      console.log('NO ES EL MAESTRO. Problemas:');
      for (const p of r.problems) console.log(`  · ${p}`);
      console.log('');
      console.log('No se re-derivan offsets sobre esta imagen. Si es un dump secundario');
      console.log('conocido, se etiqueta E657 y no entra a código sin confirmación.');
    }
  }
  process.exit(r.ok ? 0 : 1);
}
