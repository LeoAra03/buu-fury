import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getConfiguredBase, getActiveBaseProfile, getGatePlan, listBaseProfiles, readBaseProfile } from '../tools/base.mjs';

test('active configured profile selects disassembly byte verification explicitly', () => {
  const plan = getGatePlan();
  assert.equal(plan.route, 'disassembly-byte-verification');
  assert.equal(plan.disassemblyMode, 'byte-verification');
  assert.ok(plan.gates.includes('disassembly:byte-verification'));
  assert.ok(plan.gates.includes('bootcheck:900'));
});

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'log4-base-profile-'));
  fs.mkdirSync(path.join(root, 'state'), { recursive: true });
  fs.mkdirSync(path.join(root, 'bases'), { recursive: true });
  const shaA = 'a'.repeat(40);
  const shaB = 'b'.repeat(40);
  const registry = {
    base: { id: 'test', path: 'romhack/roms/base.gba', sha1: shaA, size: 1024, code: 'TEST' },
    trackedBinaryExceptions: ['romhack/roms/base.gba'],
  };
  fs.writeFileSync(path.join(root, 'state', 'roms.json'), JSON.stringify(registry));
  for (const [sha, addr] of [[shaA, '0x00000100'], [shaB, '0x00000200']]) {
    fs.writeFileSync(path.join(root, 'bases', `${sha}.json`), JSON.stringify({
      schema: 'log4-base-profile/v1',
      base: { id: 'test', path: 'romhack/roms/base.gba', sha1: sha, size: 1024, code: 'TEST' },
      entries: [{ id: 'table.test', addr, kind: 'table' }],
      banks: [],
    }));
  }
  return { root, shaA, shaB };
}

test('state/roms.json configura una base relativa y una excepción binaria explícita', () => {
  const { root } = fixture();
  try {
    const base = getConfiguredBase(root);
    assert.equal(base.path, 'romhack/roms/base.gba');
    assert.equal(base.resolvedPath, path.join(root, 'romhack/roms/base.gba'));
    assert.deepEqual(base.trackedBinaryExceptions, ['romhack/roms/base.gba']);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('el selector carga solo el perfil que coincide con la base configurada', () => {
  const { root, shaA, shaB } = fixture();
  try {
    const active = getActiveBaseProfile(root);
    assert.equal(active.base.sha1, shaA);
    assert.equal(active.profile.entries[0].addr, '0x00000100');
    assert.equal(readBaseProfile(shaB, root).entries[0].addr, '0x00000200');
    assert.deepEqual(listBaseProfiles(root).map((profile) => profile.base.sha1), [shaA, shaB]);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('elige runtime gates por defecto si el perfil no declara la ruta de disassembly', () => {
  const { root } = fixture();
  try {
    const plan = getGatePlan(root);
    assert.equal(plan.route, 'runtime-verification');
    assert.equal(plan.disassemblyMode, 'reference-only');
    assert.ok(plan.gates.includes('bootcheck:900'));
    assert.ok(plan.gates.includes('playthrough'));
    assert.ok(plan.gates.includes('fuzz'));
    assert.ok(plan.gates.includes('art:check'));
    assert.ok(!plan.gates.includes('disassembly:byte-verification'));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('rechaza path de base fuera del repositorio', () => {
  const { root } = fixture();
  try {
    const registry = JSON.parse(fs.readFileSync(path.join(root, 'state', 'roms.json'), 'utf8'));
    registry.base.path = '../../rom.gba';
    fs.writeFileSync(path.join(root, 'state', 'roms.json'), JSON.stringify(registry));
    assert.throws(() => getConfiguredBase(root), /sale de la raíz/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
