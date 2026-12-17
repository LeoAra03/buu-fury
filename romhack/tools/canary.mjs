#!/usr/bin/env node
// T1.2 — canario de banco.
//
// Antes de escribir contenido por encima de 0x08FFFFFF se prueba que el motor
// lee esa zona. El canario escribe 4 bytes mágicos + un puntero en el offset
// pedido, arranca 900 frames y comprueba que el valor sobrevive y que el juego
// no cae. Un banco que falla se registra como `confidence: "broken"` en
// state/offsets.json y se excluye del allocator.
const NAME = 'canary';
const PHASE = 'T1.2';
const PURPOSE = 'escribir 4 bytes mágicos + puntero, arrancar 900 frames y verificar que el banco es legible';

export function usage() {
  return [
    'uso: node tools/canary.mjs <rom.gba> --at=0x09000000 [--frames=900] [--out=build/canary.gba]',
    '',
    'Puntos de prueba recomendados: 0x09000000, 0x09800000 y 0x09F00000.',
    'El resultado se registra en state/offsets.json con evidencia (captura + log).',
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
