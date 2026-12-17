#!/usr/bin/env node
// T4.1 — compilador de guiones de la VM.
//
// El desensamblador (tools/script-vm.mjs) ya escribe y lee los 31 opcodes. Este
// archivo va en la dirección contraria: compila el formato de autoría a
// bytecode y demuestra que compilar→desensamblar es idéntico en los dos bancos
// de 283 entradas. Criterio: round-trip en los 283 x 2 call banks.
const NAME = 'script-compile';
const PHASE = 'T4.1';
const PURPOSE = 'compilar guiones de la VM y validar round-trip en los dos call banks';

export function usage() {
  return [
    'uso: node tools/script-compile.mjs <guion.json> <salida.bin> [--rom=roms/buusfury.gba]',
    '',
    'El guion usa opcodes de tools/script-vm.mjs. No acepta offsets: las',
    'referencias a mensajes y rutinas se resuelven por símbolo.',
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
