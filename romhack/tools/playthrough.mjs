#!/usr/bin/env node
// Juega el ROM headless: arranca mGBA (WASM), acepta las pantallas de arranque,
// salta el prólogo y deja el juego en la zona jugable, guardando capturas.
//
// Esto es lo que convierte "el parche debería andar" en "el parche arranca".
// Se usa para verificar cualquier cambio del ROM antes de publicar un .bps.

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { installBrowserShims, wrapCanvas } from './browser-shim.mjs';
import { enableKeyboard } from './keyboard-shim.mjs';

const require = createRequire(import.meta.url);

/**
 * @param {string} romPath
 * @param {{ outDir?: string, wait?: (ms: number) => Promise<void>, untilFramesInGame?: number }} opts
 */
export async function playToWorld(romPath, opts = {}) {
  const { outDir = 'docs/boot', taps = 520 } = opts;
  const wait = opts.wait ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  const rom = fs.readFileSync(romPath);

  const { createCanvas } = require('@napi-rs/canvas');
  const canvas = wrapCanvas(createCanvas(240, 160));
  installBrowserShims({ canvas });
  enableKeyboard();
  canvas.width = 240;
  canvas.height = 160;

  const dir = path.dirname(new URL(import.meta.resolve('@wasm-gaming/mgba-wasm')).pathname) + path.sep;
  globalThis.__dirname = dir;
  const { createMgbaCore } = await import('file://' + path.join(dir, 'mgba.core.js'));

  const core = await createMgbaCore({
    canvas,
    rom: new Uint8Array(rom),
    bios: null,
    storagePath: 'mgba/playthrough',
    settingsKey: 'playthrough',
    persist: false,
    options: { system: 'gba' },
  });

  const shot = (name) => {
    const file = path.join(outDir, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, canvas.toBuffer('image/png'));
    return file;
  };

  core.start();
  await wait(7000);
  shot('ingame-00-boot.png');

  // title -> menú -> nueva partida (las pantallas de licencia/logo ya pasaron)
  for (let i = 0; i < 5; i += 1) {
    await globalThis.__tap('KeyX', 150);
    await wait(1200);
  }
  await wait(2500);

  // El prólogo es largo y se salta con A/Start. Se alternan porque cada pantalla
  // de diálogo avanza con A y las de "presiona Start" no.
  for (let i = 0; i < taps; i += 1) {
    await globalThis.__tap(i % 4 === 0 ? 'Enter' : 'KeyX', 90);
    await wait(300);
    if (i % 100 === 99) shot(`ingame-${String(i + 1).padStart(3, '0')}.png`);
  }
  await wait(1500);

  const final = shot('ingame-final.png');
  const state = core.saveState();
  try { core.pause(); await core.destroy(); } catch { /* best-effort fuera del navegador */ }
  return { final, state, frames: taps };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [, , romPath, outDir] = process.argv;
  if (!romPath) {
    console.error('uso: node tools/playthrough.mjs <rom.gba> [dir-de-capturas]');
    process.exit(2);
  }
  const r = await playToWorld(romPath, { outDir: outDir ?? 'docs/boot' });
  console.log('captura final:', r.final);
  console.log('estado de 397 KB guardado en memoria:', r.state.length, 'bytes');
}
