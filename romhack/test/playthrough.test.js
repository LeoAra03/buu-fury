// playthrough.mjs requiere mGBA y una ROM; aquí solo se prueba la superficie
// del módulo y el contrato de uso de la CLI, sin arrancar emulación.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { playToWorld } from '../tools/playthrough.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

test('playToWorld queda exportado', () => {
  assert.equal(typeof playToWorld, 'function');
});

test('la CLI sin ROM sale con uso y exit 2', () => {
  try {
    execFileSync(process.execPath, [path.join(ROOT, 'tools', 'playthrough.mjs')], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    assert.fail('debió salir con error');
  } catch (error) {
    assert.equal(error.status, 2);
    assert.match(error.stderr, /uso:/i);
  }
});
