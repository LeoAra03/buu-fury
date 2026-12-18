#!/usr/bin/env node
// Deterministic, seedable property checks for binary transforms used by the ROM pipeline.
import assert from 'node:assert/strict';
import { createBPS, applyBPS } from './bps.mjs';
import { indicesToTiles, tilesToIndices } from './tiles.mjs';
import { findMatches } from './romscan.mjs';

function makeRng(seed) {
  let state = seed >>> 0 || 0x9e3779b9;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return state >>> 0;
  };
}

function bytes(random, length) {
  const out = Buffer.alloc(length);
  for (let index = 0; index < length; index += 1) out[index] = random() & 0xff;
  return out;
}

export function runFuzz({ seed = 0x4c4f4734, cases = 128 } = {}) {
  if (!Number.isInteger(cases) || cases < 1 || cases > 10000) throw new RangeError('cases must be 1..10000');
  const random = makeRng(seed);
  let bpsCases = 0;
  let tileCases = 0;
  let searchCases = 0;
  for (let index = 0; index < cases; index += 1) {
    const source = bytes(random, 32 + (random() % 2048));
    const targetLength = 16 + (random() % 2304);
    const target = bytes(random, targetLength);
    if (index % 2 === 0) {
      source.copy(target, 0, 0, Math.min(source.length, target.length));
      const changes = 1 + (random() % 64);
      for (let n = 0; n < changes; n += 1) {
        const at = random() % target.length;
        target[at] ^= (random() & 0xff) || 1;
      }
    }
    const patch = createBPS(source, target, Buffer.from(`fuzz-${seed}-${index}`));
    const applied = applyBPS(source, patch).data;
    assert.ok(applied.equals(target), `BPS round trip failed at case ${index}`);
    bpsCases += 1;

    const bpp = index % 2 === 0 ? 4 : 8;
    const width = index % 3 === 0 ? 16 : 8;
    const height = index % 5 === 0 ? 16 : 8;
    const max = bpp === 4 ? 16 : 256;
    const pixels = new Uint8Array(width * height);
    for (let pixel = 0; pixel < pixels.length; pixel += 1) pixels[pixel] = random() % max;
    const packed = indicesToTiles(pixels, width, height, { bpp, dedupe: index % 2 === 0 });
    const unpacked = tilesToIndices(packed.tiles, packed.tilemap, width / 8, height / 8, bpp);
    assert.deepEqual(unpacked.indices, pixels, `tile round trip failed at case ${index}`);
    tileCases += 1;

    const haystack = bytes(random, 128 + (random() % 512));
    const needleStart = random() % haystack.length;
    const needleLength = 1 + (random() % Math.min(32, haystack.length - needleStart));
    const needle = haystack.subarray(needleStart, needleStart + needleLength);
    assert.ok(findMatches(haystack, needle).includes(needleStart), `byte search missed its seed at case ${index}`);
    searchCases += 1;
  }
  return { seed: seed >>> 0, cases, bpsCases, tileCases, searchCases };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const readOption = (name, fallback) => {
    const value = process.argv.find((arg) => arg.startsWith(`${name}=`))?.slice(name.length + 1);
    return value === undefined ? fallback : Number(value);
  };
  const result = runFuzz({ seed: readOption('--seed', 0x4c4f4734), cases: readOption('--cases', 128) });
  console.log(`fuzz ok — seed=${result.seed} cases=${result.cases} bps=${result.bpsCases} tiles=${result.tileCases} search=${result.searchCases}`);
}
