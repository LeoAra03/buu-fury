#!/usr/bin/env node
// T4.2 — inserción de texto.
//
// Reemplaza cadenas UTF-16LE en la ROM sin desbordar su hueco. Usa la tabla
// de anchos real del font del juego (no una estimación por carácter) y falla
// si el texto no cabe, en vez de recortarlo en silencio.
const NAME = 'text-insert';
const PHASE = 'T4.2';
const PURPOSE = 'insertar texto UTF-16LE con anchos reales y fallar si no cabe en el hueco';

export function usage() {
  return [
    'uso: node tools/text-insert.mjs <rom.gba> <texto.json> --at=0x... --out=rom.gba',
    '',
    'texto.json describe las cadenas, su offset simbólico y el ancho máximo.',
    'No escribe un texto que quede cortado: el error es mejor que el bug.',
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
