#!/usr/bin/env node
// Descompresión de gráficos del motor Webfoot (contenedores `webfoot_lz`).
//
// Envoltorio del decodificador de la comunidad (`vendor/webfoot_lz.py`, MPL-2.0,
// de siruiusamory-cmyk/buusfury-disasm), no una reimplementación. Reimplementar
// un formato comprimido a ciegas es cómo se producen "funciona en 9 de cada 10
// archivos" — y los gráficos rotos en el décimo.
//
// Uso:
//   node tools/decompress.mjs scan                 lista contenedores válidos
//   node tools/decompress.mjs unpack <offset>      vuelca uno a build/
//   node tools/decompress.mjs image <offset> <pal> renderiza 240x160 con paleta

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolve } from './offsets.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const VENDOR = path.join(HERE, '..', 'vendor');
const PY = process.env.PYTHON ?? 'python3';

/** Python helper: como no hay binding de Python a Node, se ejecuta el módulo. */
function py(script, args = []) {
  const code = `import sys, json; sys.path.insert(0, ${JSON.stringify(VENDOR)})\n${script}`;
  const out = execFileSync(PY, ['-c', code, ...args], { encoding: 'utf8', maxBuffer: 64 << 20 });
  return JSON.parse(out);
}

/**
 * Escanea la ROM buscando contenedores válidos.
 *
 * Un contenedor es { kind: 0|1|2, declared } seguido de un stream. No se puede
 * "confiar" en que todo header lo sea: se intenta decodificar y sobrevive lo que
 * realmente decodifica. Eso es lo que hace la comunidad y es lo que hacemos acá.
 */
export function scanContainers(romPath, { minSize = 1, maxSize = 65536 } = {}) {
  return py(`
import struct
from webfoot_lz import unpack, ContainerError
rom = open(${JSON.stringify(path.resolve(romPath))}, 'rb').read()
found = []
for off in range(0, len(rom) - 8, 4):
    kind, declared = struct.unpack_from('<II', rom, off)
    if kind not in (0, 1, 2) or not (${minSize} <= declared <= ${maxSize}):
        continue
    try:
        c = unpack(rom, off)
    except (ContainerError, ValueError, struct.error):
        continue
    found.append({'offset': off, 'kind': c.kind, 'size': c.declared_size, 'packed': c.packed_size})
print(json.dumps(found))
`);
}

/** Descomprime un contenedor y devuelve los bytes crudos. */
export function unpackContainer(romPath, offset, { write = null } = {}) {
  const res = py(`
from webfoot_lz import unpack, ContainerError
rom = open(${JSON.stringify(path.resolve(romPath))}, 'rb').read()
try:
    c = unpack(rom, ${offset})
except ContainerError as e:
    print(json.dumps({'error': str(e)}))
    raise SystemExit(0)
import base64
print(json.dumps({'kind': c.kind, 'size': c.declared_size, 'packed': c.packed_size,
                  'data': base64.b64encode(c.data).decode()}))
`);
  if (res.error) throw new Error(res.error);
  const data = Buffer.from(res.data, 'base64');
  if (write) {
    fs.mkdirSync(path.dirname(write), { recursive: true });
    fs.writeFileSync(write, data);
  }
  return { ...res, data };
}

/**
 * ¿El contenedor en `offset` es una imagen indexada de 240x160 con una paleta
 * plausible? Se usa para elegir candidatos sin renderizar todo.
 */
export function scoreAsImage(romPath, offset, paletteOffset) {
  return py(`
from webfoot_lz import unpack, ContainerError
import struct
rom = open(${JSON.stringify(path.resolve(romPath))}, 'rb').read()
try:
    c = unpack(rom, ${offset})
except ContainerError as e:
    print(json.dumps({'error': str(e)})); raise SystemExit(0)
if c.declared_size != 240 * 160:
    print(json.dumps({'ok': False, 'why': 'size ' + str(c.declared_size)})); raise SystemExit(0)
pal = struct.unpack_from('<256H', rom, ${paletteOffset})
used = sorted(set(c.data))
vivos = sum(1 for b in c.data if (pal[b] & 0x7fff) != 0)
print(json.dumps({'ok': True, 'used': len(used), 'maxIndex': max(used), 'litRatio': vivos / (240*160)}))
`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [cmd, ...rest] = process.argv.slice(2);
  const rom = rest[0] ?? 'roms/buusfury.gba';
  if (cmd === 'scan') {
    const found = scanContainers(rom);
    const bySize = new Map();
    for (const c of found) bySize.set(c.size, (bySize.get(c.size) ?? 0) + 1);
    console.log(`contenedores válidos: ${found.length}`);
    console.log('tamaños más comunes:');
    for (const [size, n] of [...bySize.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8)) {
      console.log(`  ${String(size).padStart(7)} bytes  x${n}`);
    }
  } else if (cmd === 'unpack') {
    const off = rest[1] === undefined ? resolve('art.licenseImage') : Number(rest[1]);
    const res = unpackContainer(rom, off, { write: `build/container-${off.toString(16)}.bin` });
    console.log(`offset  0x${off.toString(16)}  kind ${res.kind}  ${res.size} bytes (${res.packed} comprimidos)`);
    console.log(`escrito build/container-${off.toString(16)}.bin`);
  } else if (cmd === 'image') {
    const off = rest[1] === undefined ? resolve('art.licenseImage') : Number(rest[1]);
    const palOff = rest[2] === undefined ? resolve('pal.sprite') : Number(rest[2]);
    const res = unpackContainer(rom, off);
    if (res.size !== 240 * 160) {
      console.error(`no es una imagen de 240x160 (declara ${res.size} bytes)`);
      process.exit(1);
    }
    const { decodePalette } = await import('./tiles.mjs');
    const { createCanvas } = await import('@napi-rs/canvas');
    const romBuf = fs.readFileSync(rom);
    const pal = decodePalette(romBuf.subarray(palOff, palOff + 512));
    const c = createCanvas(240, 160);
    const g = c.getContext('2d');
    const img = g.createImageData(240, 160);
    for (let i = 0; i < 240 * 160; i++) {
      const [r, gg, b] = pal[res.data[i]] ?? [255, 0, 255];
      img.data[i * 4] = r; img.data[i * 4 + 1] = gg; img.data[i * 4 + 2] = b; img.data[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    const out = `docs/boot/decompressed-${off.toString(16)}.png`;
    fs.mkdirSync('docs/boot', { recursive: true });
    fs.writeFileSync(out, c.toBuffer('image/png'));
    console.log(`ok  ${out}  (paleta 0x${palOff.toString(16)})`);
  } else {
    console.log('uso: node tools/decompress.mjs scan|unpack|image [rom] [offset] [paletteOffset]');
    process.exit(cmd ? 1 : 0);
  }
}
