#!/usr/bin/env node
// Revision-aware verification entrypoint. The active base profile selects the
// disassembly byte gate or the runtime/playthrough/fuzz route.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { getConfiguredBase, getGatePlan, REPO_ROOT } from './base.mjs';

const ROMHACK = path.join(REPO_ROOT, 'romhack');

export function commandsForPlan(plan, basePath, root = REPO_ROOT) {
  const testFiles = fs.readdirSync(path.join(root, 'romhack', 'test'))
    .filter((name) => name.endsWith('.test.js'))
    .sort()
    .map((name) => path.join(root, 'romhack', 'test', name));
  const commands = {
    'roms:check': [process.execPath, ['tools/assert-invariants.mjs', '--roms']],
    assert: [process.execPath, ['tools/assert-invariants.mjs']],
    test: [process.execPath, ['--test', ...testFiles]],
    'art:check': [process.execPath, ['tools/artcheck.mjs']],
    'offsets:check': [process.execPath, ['tools/offsets.mjs', '--check']],
    'state:check': [process.execPath, ['tools/state.mjs', '--check', '--strict']],
    'bootcheck:900': [process.execPath, ['tools/bootcheck.mjs', basePath, '--frames=900']],
    playthrough: [process.execPath, ['tools/playthrough.mjs', basePath, path.join(root, 'build', 'verify-playthrough')]],
    fuzz: [process.execPath, ['tools/fuzz.mjs', '--seed=1279602484', '--cases=128']],
    'disassembly:byte-verification': [process.execPath, ['tools/disasm-bytecheck.mjs']],
  };
  return plan.gates.map((name) => ({ name, command: commands[name] }));
}

export function runVerification({ root = REPO_ROOT, spawn = spawnSync, log = console.log } = {}) {
  const plan = getGatePlan(root);
  const base = getConfiguredBase(root);
  const steps = commandsForPlan(plan, base.resolvedPath, root);
  const failed = [];
  log(`verify route: ${plan.route}`);
  log(`base: ${plan.base.path} (${plan.base.sha1})`);
  log(`disassembly mode: ${plan.disassemblyMode}${plan.referenceSha1 ? ` (${plan.referenceSha1})` : ''}`);
  log(`gates: ${plan.gates.join(' → ')}`);
  for (const step of steps) {
    if (!step.command) {
      failed.push({ gate: step.name, status: 'unconfigured' });
      log(`FAIL ${step.name}: no command registered`);
      continue;
    }
    log(`\n== ${step.name} ==`);
    const [command, args] = step.command;
    const result = spawn(command, args, { cwd: path.join(root, 'romhack'), stdio: 'inherit' });
    if (result.error || result.status !== 0) {
      failed.push({ gate: step.name, status: result.status, error: result.error?.message ?? null });
      log(`FAIL ${step.name}${result.error ? `: ${result.error.message}` : ` (exit ${result.status})`}`);
      break;
    }
    log(`PASS ${step.name}`);
  }
  return { ok: failed.length === 0, plan, failed };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const result = runVerification();
  if (!result.ok) {
    console.error(`\nverify failed at ${result.failed[0]?.gate ?? 'unknown gate'}`);
    process.exit(1);
  }
  console.log('\nverify ok');
}
