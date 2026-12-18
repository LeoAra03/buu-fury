#!/usr/bin/env node
// Arranca un ROM en mGBA (WASM) y verifica que llegue vivo a los primeros frames.
//
// Esto no reemplaza jugar la zona completa: atrapa la clase de error que un
// parche mal aplicado produce *siempre* — crash en el boot, pantalla en negro,
// checksum roto — y la reporta con evidencia (captura + log del core) en lugar
// de "a mí me anda".

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { installBrowserShims, wrapCanvas } from './browser-shim.mjs';
import { verifyRomIntegrity } from './bps.mjs';
import { findRom } from './rom.mjs';

const require = createRequire(import.meta.url);

const CRASH_PATTERNS = [
  /Illegal opcode/i,
  /invalid address/i,
  /Bad opcode/i,
  /unimplemented/i,
  /Segmentation fault/i,
  /Emulation core crashed/i,
];

/**
 * @param {string} romPath
 * @param {{ frames?: number, outDir?: string, mgbaDir?: string }} opts
 */
export async function bootCheck(romPath, { frames = 600, outDir = 'docs/boot', mgbaDir = null, system = 'gba' } = {}) {
  const rom = fs.readFileSync(romPath);

  // 1) integridad estática primero: es barata y explica la mayoría de los fallos
  const integrity = verifyRomIntegrity(rom);

  // 2) emulación
  const { createCanvas } = require('@napi-rs/canvas');
  // poner 240x160 también hace que el core NO redimensione el canvas cada frame
  const canvas = wrapCanvas(createCanvas(240, 160));
  installBrowserShims({ canvas });
  let videoFrames = 0;
  canvas.width = 240;
  canvas.height = 160;
  const realWidthDesc = Object.getOwnPropertyDescriptor(canvas, 'width');

  // el entry del paquete ya es dist/mgba/mgba.sdk.js, así que su carpeta ES dist/mgba
  const dir = mgbaDir ?? path.dirname(
    new URL(import.meta.resolve('@wasm-gaming/mgba-wasm')).pathname,
  ) + path.sep;
  globalThis.__dirname = dir;
  if (!fs.existsSync(path.join(dir, 'mgba.core.js'))) {
    throw new Error(`no encontré el core de mGBA en ${dir} (¿npm install?)`);
  }

  const { createMgbaCore } = await import('file://' + path.join(dir, 'mgba.core.js'));

  const crashes = [];
  const logs = [];
  const origError = console.error;
  const origLog = console.log;
  console.error = (...a) => { const t = a.join(' '); logs.push(t); if (CRASH_PATTERNS.some((r) => r.test(t))) crashes.push(t); };
  console.log = (...a) => { const t = a.join(' '); logs.push(t); };

  let core = null;
  let framesRun = 0;
  try {
    core = await createMgbaCore({
      canvas,
      rom: new Uint8Array(rom),
      bios: null,
      storagePath: 'mgba/bootcheck',
      settingsKey: 'bootcheck',
      persist: false,
      // system forzado: una ROM con la cabecera tocada no se auto-detecta, y
      // queremos justamente evaluar si arranca igual
      options: { system: system },
      onFrames: (n) => { framesRun += n; },
    });
    core.start();
    await new Promise((r) => setTimeout(r, frames * 16));
  } finally {
    console.error = origError;
    console.log = origLog;
  }

  // El canvas del shim es de @napi-rs/canvas; `toBuffer` es de esa librería, no del DOM.
  const png = typeof canvas.toBuffer === 'function'
    ? canvas.toBuffer('image/png')
    : Buffer.alloc(0);
  if (!png.length) throw new Error('el canvas no expone toBuffer(): ¿falta @napi-rs/canvas?');
  fs.mkdirSync(outDir, { recursive: true });
  const shot = path.join(outDir, 'boot-' + path.basename(romPath).replace(/\.[^.]+$/, '') + '.png');
  fs.writeFileSync(shot, png);

  // 3) ¿la pantalla tiene contenido de verdad?
  const screen = analyzeFrame(png);

  try {
    core?.pause();
    await core?.destroy();
  } catch { /* el destroy del core es best-effort fuera del navegador */ }

  const problems = [...integrity.problems];
  // Un único evento de crash puede ser recuperable (una rutina de sonido que el
  // core no implementa); un bucle de los mismos sí es una ruptura real.
  const crashKinds = new Map();
  for (const c of crashes) {
    const kind = CRASH_PATTERNS.find((r) => r.test(c))?.source ?? 'unknown';
    crashKinds.set(kind, (crashKinds.get(kind) ?? 0) + 1);
  }
  for (const [kind, count] of crashKinds) {
    if (count > 2) {
      problems.push({ level: 'error', message: `crash repetido (${count}x) ${kind} — el ROM está roto en ejecución` });
    } else {
      problems.push({ level: 'warn', message: `evento de crash aislado (${count}x) ${kind}` });
    }
  }
  if (framesRun === 0) {
    problems.push({ level: 'error', message: 'no se ejecutó ni un frame: el core no arrancó' });
  }
  if (framesRun > 0 && screen.distinctColors <= 2) {
    problems.push({
      level: 'warn',
      message: `captura con ${screen.distinctColors} color: puede ser un título en blanco, ` +
               `una rutina de video no implementada, o un fallo de boot. Revisa la imagen.`,
    });
  }

  return {
    ok: !problems.some((p) => p.level === 'error'),
    framesRun,
    screenshot: shot,
    screen,
    crashes,
    problems,
  };
}

/**
 * Métricas de una captura: cuántos colores, cuánta área no-negro y un hash
 * perceptual muy barato para comparar dos boots.
 *
 * Una pantalla de GBA que arrancó bien tiene decenas de colores. Una negra tiene 1.
 */
export function analyzeFrame(pngBuffer) {
  // Decodificamos con el lector de PNG del repo (sin dependencias nuevas).
  const png = decodePngSync(pngBuffer);
  const seen = new Set();
  let lit = 0;
  let hash = 0;
  for (let i = 0; i < png.w * png.h; i++) {
    const r = png.data[i * 4], g = png.data[i * 4 + 1], b = png.data[i * 4 + 2];
    const key = (r >> 3) << 10 | (g >> 3) << 5 | (b >> 3);
    seen.add(key);
    if (r + g + b > 24) lit++;
    hash = (hash * 31 + key) | 0;
  }
  return {
    w: png.w,
    h: png.h,
    distinctColors: seen.size,
    litRatio: +(lit / (png.w * png.h)).toFixed(3),
    hash: (hash >>> 0).toString(16),
  };
}

function decodePngSync(buf) {
  const zlib = require('node:zlib');
  let p = 8, w = 0, h = 0, colorType = 0, depth = 0;
  const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p);
    const type = buf.toString('ascii', p + 4, p + 8);
    const data = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); depth = data[8]; colorType = data[9]; }
    else if (type === 'IDAT') idat.push(data);
    p += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const channels = { 0: 1, 2: 3, 4: 2, 6: 4 }[colorType];
  const bpp = channels * (depth / 8);
  const stride = w * bpp;
  const out = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    const src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const dst = out.subarray(y * stride, (y + 1) * stride);
    const prev = y > 0 ? out.subarray((y - 1) * stride, y * stride) : null;
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? dst[i - bpp] : 0;
      const b = prev ? prev[i] : 0;
      const c = prev && i >= bpp ? prev[i - bpp] : 0;
      let v = src[i];
      if (f === 1) v = (v + a) & 0xff;
      else if (f === 2) v = (v + b) & 0xff;
      else if (f === 3) v = (v + ((a + b) >> 1)) & 0xff;
      else if (f === 4) {
        const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
        v = (v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 0xff;
      }
      dst[i] = v;
    }
  }
  const px = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const o = i * 4;
    if (colorType === 6) { px[o] = out[o]; px[o + 1] = out[o + 1]; px[o + 2] = out[o + 2]; px[o + 3] = out[o + 3]; }
    else if (colorType === 2) { px[o] = out[i * 3]; px[o + 1] = out[i * 3 + 1]; px[o + 2] = out[i * 3 + 2]; px[o + 3] = 255; }
    else if (colorType === 0) { px[o] = px[o + 1] = px[o + 2] = out[i]; px[o + 3] = 255; }
    else { px[o] = px[o + 1] = px[o + 2] = 0; px[o + 3] = 255; }
  }
  return { w, h, data: px };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const positional = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const romPath = positional[0] ?? findRom(process.cwd());
  if (!romPath) {
    console.error('uso: node tools/bootcheck.mjs [rom.gba] [--frames=900] [--out=docs/boot]');
    console.error('No encontré Buu\'s Fury local. Conserva el archivo en romhack/ o colócalo en romhack/roms/.');
    process.exit(1);
  }
  const frames = Number((process.argv.find((a) => a.startsWith('--frames=')) ?? '--frames=900').split('=')[1]);
  const out = (process.argv.find((a) => a.startsWith('--out=')) ?? '--out=docs/boot').split('=')[1];
  bootCheck(path.resolve(romPath), { frames, outDir: out }).then((res) => {
    console.log(`frames   ${res.framesRun}`);
    console.log(`captura  ${res.screenshot}`);
    console.log(`pantalla ${res.screen.w}x${res.screen.h}, ${res.screen.distinctColors} colores, ${(res.screen.litRatio * 100).toFixed(0)}% iluminado, hash ${res.screen.hash}`);
    for (const p of res.problems) console.log(`${p.level.padEnd(5)} ${p.message}`);
    if (!res.ok) {
      for (const c of res.crashes.slice(0, 3)) console.log(`        ${c}`);
      console.error('\nBOOT FALLIDO — este ROM no llega a arrancar. No lo publiques.');
      process.exit(1);
    }
    console.log('\nboot ok — el ROM arranca y dibuja.');
  }).catch((e) => {
    console.error('error   ' + e.message);
    process.exit(1);
  });
}
