#!/usr/bin/env node
// T2.1 — recompresor Webfoot LZ.
//
// El decodificador está vendorizado (vendor/webfoot_lz.py). Este archivo es
// la mitad que falta para escribir gráficos: empaquetar contenedores que el
// motor acepte. Criterio de aceptación: round-trip byte-exacto de 200
// contenedores reales (SHA-256 del payload idéntico) y arranque en mGBA.
const NAME = 'webfoot-pack';
const PHASE = 'T2.1';
const PURPOSE = 'recomprimir contenedores Webfoot LZ con round-trip byte-exacto';

export function usage() {
  return [
    'uso: node tools/webfoot-pack.mjs <payload.bin> <salida.bin> [--kind=0|1|2]',
    '',
    'El contenedor resultante debe descomprimirse byte a byte con',
    'vendor/webfoot_lz.py. El test de round-trip usa contenedores reales del ROM.',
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
