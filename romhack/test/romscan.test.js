import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  blindSearchBgm, validateBgmAddress, findAssetDirectoryCandidates, writeBgmReport,
} from '../tools/romscan.mjs';
import { getConfiguredBase } from '../tools/base.mjs';

const ROM_BASE = 0x08000000;

function syntheticMusicRom() {
  const rom = Buffer.alloc(0x100000, 0xff);
  const instrumentStart = 0x40140;
  const musicStart = 0x60000;
  let block = 0x40000;
  for (let index = 0; index < 79; index += 1) {
    const row = instrumentStart + index * 12;
    const length = index === 78 ? 6 : 4;
    rom.writeUInt32LE(ROM_BASE + block, row);
    rom.writeUInt32LE(0x00010001, row + 4);
    rom.writeUInt16LE(length, row + 8);
    rom.writeUInt16LE(index % 4 ? 16000 : 11025, row + 10);
    block += length;
  }
  assert.equal(instrumentStart - block, 2);
  const instrumentEnd = instrumentStart + 79 * 12;
  for (let index = 0; index < 53; index += 1) {
    const row = musicStart + index * 20;
    rom.writeUInt32LE(ROM_BASE + instrumentEnd + 0x100 + index * 4, row);
    rom.writeUInt32LE(ROM_BASE + instrumentEnd + 0x200 + index * 4, row + 4);
    rom.writeUInt32LE(ROM_BASE + instrumentStart, row + 8);
    rom.writeUInt32LE(ROM_BASE + instrumentEnd, row + 12);
    rom.writeUInt16LE(0x300 + index, row + 16);
    rom.writeUInt16LE(0, row + 18);
  }
  for (let index = 0; index < 4; index += 1) {
    rom.writeUInt32LE(ROM_BASE + musicStart, 0x100 + index * 4);
  }
  return { rom, instrumentStart, musicStart };
}

test('blind BGM search locates a synthetic table using structure, xrefs and self-round-trip', () => {
  const { rom, instrumentStart, musicStart } = syntheticMusicRom();
  const result = validateBgmAddress(rom, musicStart);
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.address, musicStart);
  assert.equal(result.instrumentTable, instrumentStart);
  assert.equal(result.entryCount, 53);
  assert.equal(result.stride, 20);
  assert.equal(result.confirmations.length, 3);
  assert.ok(result.confirmations.every((item) => item.ok));
  assert.equal(result.roundTrip.sameAddress, true);
  assert.deepEqual(result.roundTrip.matches, [musicStart]);
});

test('blind BGM search rejects malformed instrument block tiling', () => {
  const { rom, instrumentStart } = syntheticMusicRom();
  rom.writeUInt16LE(0x7fff, instrumentStart + 8);
  assert.deepEqual(findAssetDirectoryCandidates(rom), []);
  assert.equal(blindSearchBgm(rom).ok, false);
});

test('configured retail base blind-searches to the documented BGM address exactly', () => {
  const base = getConfiguredBase();
  const rom = fs.readFileSync(base.resolvedPath);
  const result = validateBgmAddress(rom, 0x3bb78c);
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.address, 0x3bb78c);
  assert.equal(result.instrumentTable, 0x36d18c);
  assert.equal(result.entryCount, 53);
  assert.equal(result.stride, 20);
  assert.equal(result.instrumentCount, 79);
  assert.equal(result.instrumentStride, 12);
  assert.deepEqual(result.roundTrip.matches, [0x3bb78c]);
  assert.equal(result.confirmations.length, 3);
  assert.ok(result.confirmations.every((item) => item.ok));
});

test('standalone BGM discovery is not counted as one of the 13 A3 seeds', () => {
  const base = getConfiguredBase();
  const outPath = path.join(os.tmpdir(), `log4-bgm-discovery-${process.pid}.json`);
  try {
    const { report } = writeBgmReport(base.resolvedPath, { outPath, expectedAddress: 0x3bb78c });
    assert.equal(report.schema, 'log4-bgm-discovery/v1');
    assert.equal(report.result.status, 'STRUCTURAL_PASS_NOT_A3');
    assert.equal(report.result.ok, true);
    assert.equal(report.result.countedInA3, false);
    assert.equal(report.summary.countedInA3, 0);
    assert.equal(report.scope.a3Denominator, 13);
  } finally {
    fs.rmSync(outPath, { force: true });
  }
});
