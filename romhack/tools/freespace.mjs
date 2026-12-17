#!/usr/bin/env node
// T3.1 — mapa de espacio libre.
//
// Reporta corridas de bytes no usados (≥ 4 KiB) con referencias cercanas para
// que decidir dónde escribir sin pisar datos vivos. La regla del repo: nada se
// escribe hasta tener el reporte; el mapa no decide, solo informa.
const NAME = 'freespace';
const PHASE = 'T3.1';
const PURPOSE = 'reportar corridas de espacio libre ≥ 4 KiB y sus referencias antes de escribir contenido';

export function usage() {
  return [
    'uso: node tools/freespace.mjs <rom.gba> [--min=4096]',
    '',
    'Imprime cada corrida con su offset, tamaño y punteros que caen cerca.',
    'No modifica la ROM.',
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
