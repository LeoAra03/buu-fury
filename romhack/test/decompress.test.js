// Tests de descompresión. Los que requieren la ROM se saltan solos si no está:
// el repo no puede asumir que el usuario ya bajó su copia.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanContainers, unpackContainer } from '../tools/decompress.mjs';
import { findRom } from '../tools/rom.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const ROM = findRom(ROOT) ?? path.join(ROOT, 'roms/buusfury.gba');
const hasRom = fs.existsSync(ROM);
const maybe = hasRom ? test : test.skip;

maybe('el decodificador encuentra miles de contenedores válidos', () => {
  const found = scanContainers(ROM);
  assert.ok(found.length > 10000, `solo ${found.length} contenedores`);
  // todos los kinds que produce el formato
  const kinds = new Set(found.map((c) => c.kind));
  assert.ok([...kinds].every((k) => [0, 1, 2].includes(k)));
});

maybe('la imagen de licencia se descomprime a 240x160 con pocos índices', () => {
  const res = unpackContainer(ROM, 0x55620);
  assert.equal(res.size, 240 * 160);
  assert.equal(res.data.length, 38400);
  const used = new Set(res.data);
  assert.ok(used.size < 32, `la imagen usa ${used.size} índices: debería ser una imagen de texto`);
  assert.ok(Math.max(...used) < 256);
});

maybe('un contenedor corrompido se rechaza en vez de devolver basura', () => {
  // offset sin header válido
  assert.throws(() => unpackContainer(ROM, 0x123456), /kind|container|declares/i);
});

maybe('el modo estricto (marcador de fin) acepta un contenedor completo', () => {
  // Esta es la prueba fuerte: no basta con "produjo N bytes", tiene que terminar
  // con el marcador de fin que el formato exige. Si esto pasa, entendemos el formato.
  const out = execPy(`
from webfoot_lz import validate_retail_termination, ContainerError
rom = open(r"${ROM}", "rb").read()
res = []
for off in range(0, len(rom) - 8, 4):
    try:
        c = validate_retail_termination(rom, off)
    except (ContainerError, ValueError):
        continue
    res.append(off)
print(json.dumps(res))
`);
  assert.ok(out.length > 100, `solo ${out.length} contenedores con marcador de fin`);
  // y la imagen de licencia tiene que estar entre ellos
  assert.ok(out.includes(0x55620), 'la imagen de licencia no valida en modo estricto');
});

import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

function execPy(code) {
  const { execFileSync } = require('node:child_process');
  const vendor = path.join(ROOT, 'vendor');
  const full = `import sys, json; sys.path.insert(0, r"${vendor}")\n${code}`;
  return JSON.parse(execFileSync(process.env.PYTHON ?? 'python3', ['-c', full], { encoding: 'utf8', maxBuffer: 64 << 20 }));
}
