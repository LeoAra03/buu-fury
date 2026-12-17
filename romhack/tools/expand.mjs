#!/usr/bin/env node
// T1.1 — expansión a 32 MiB.
//
// El byte 0x0A0 del header GBA es un log2 de KiB: solo existen potencias de
// dos. Para alojar 24 MiB de contenido se declara 32 MiB (0x0F) y se rellena
// el archivo hasta 32 MiB exactos. Después hay que reparar el complement
// check (0x0BD) y el checksum global.
//
// Este archivo es la entrada del pipeline; la implementación se apoya en
// tools/rom.mjs y en los canarios de tools/canary.mjs.
const NAME = 'expand';
const PHASE = 'T1.1';
const PURPOSE = 'rellenar la ROM a 32 MiB, fijar 0x0F y reparar complement check + checksum';

export function usage() {
  return [
    'uso: node tools/expand.mjs <rom-base.gba> <rom-expandida.gba> [--to=0x2000000]',
    '',
    'Rellena el archivo hasta 32 MiB exactos, fija el byte 0x0A0 a 0x0F y repara',
    'el complement check (0x0BD) y el checksum global. No sobrescribe la base.',
    '',
    'La expansión no se valida sola: después corren los tres canarios de',
    'tools/canary.mjs en 0x09000000, 0x09800000 y 0x09F00000.',
  ].join('\n');
}

export function main(argv = process.argv.slice(2)) {
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(usage());
    return 0;
  }
  console.error(`NOT_IMPLEMENTED: ${NAME} (${PHASE}) — ${PURPOSE}.`);
  return 2;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  process.exit(main());
}
