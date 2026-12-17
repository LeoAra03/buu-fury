#!/usr/bin/env node
// T2.2 — insertador de sprites.
//
// Consume un contenedor log4-sprite/v1, reserva tiles en el banco elegido,
// escribe las piezas OAM y comprueba los límites de hardware: 128 entradas OAM
// en total y 32 por scanline. Criterio: un sprite insertado arranca 900 frames
// y aparece visible en el spawn, con captura en docs/boot/.
const NAME = 'sprite-insert';
const PHASE = 'T2.2';
const PURPOSE = 'reservar tiles, escribir piezas OAM y validar OAM total/por scanline';

export function usage() {
  return [
    'uso: node tools/sprite-insert.mjs <rom.gba> <sprite.json> --at=0x006B6BD8 --out=rom.gba',
    '',
    '--at apunta a la tabla de definiciones de sprite (sprite.defs).',
    'El insertador no aproxima paleta: el contenedor debe venir reindexado a 0x05652E.',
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
