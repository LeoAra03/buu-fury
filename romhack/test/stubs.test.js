// Tests del contrato de los stubs. Un stub no está "hecho": está declarado.
// Estos tests verifican que el contrato sea explícito (--help) y que el resto
// de las invocaciones falle con NOT_IMPLEMENTED y exit 2, en vez de fingir.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const STUBS = [
  { name: 'expand', path: 'tools/expand.mjs' },
  { name: 'canary', path: 'tools/canary.mjs' },
  { name: 'freespace', path: 'tools/freespace.mjs' },
  { name: 'webfoot-pack', path: 'tools/webfoot-pack.mjs' },
  { name: 'sprite-insert', path: 'tools/sprite-insert.mjs' },
  { name: 'script-compile', path: 'tools/script-compile.mjs' },
  { name: 'text-insert', path: 'tools/text-insert.mjs' },
];

function run(toolPath, args = []) {
  try {
    const stdout = execFileSync(process.execPath, [path.join(ROOT, toolPath), ...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { status: 0, stdout, stderr: '' };
  } catch (error) {
    return { status: error.status ?? 1, stdout: error.stdout ?? '', stderr: error.stderr ?? '' };
  }
}

for (const { name, path: toolPath } of STUBS) {
  test(`${name}: --help documenta el contrato`, () => {
    const res = run(toolPath, ['--help']);
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stdout, /uso:/i);
    assert.doesNotMatch(res.stderr, /NOT_IMPLEMENTED/i);
  });

  test(`${name}: sin implementar devuelve NOT_IMPLEMENTED y exit 2`, () => {
    const res = run(toolPath);
    assert.equal(res.status, 2, `exit ${res.status}: ${res.stderr}`);
    assert.match(res.stderr, /NOT_IMPLEMENTED/);
    assert.match(res.stderr, /T[0-9]/);
  });
}

test('la lista stubs cubre las siete herramientas de fase pendiente', () => {
  assert.equal(STUBS.length, 7);
});