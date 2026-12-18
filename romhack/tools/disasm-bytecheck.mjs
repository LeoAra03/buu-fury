#!/usr/bin/env node
// Byte-verification gate for the profile explicitly configured to use the
// disassembly baseline. Other revisions treat the disassembly as reference only.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { getActiveBaseProfile, getGatePlan, REPO_ROOT } from './base.mjs';

function digest(buffer) {
  return crypto.createHash('sha1').update(buffer).digest('hex');
}

export function checkDisassemblyBytes(root = REPO_ROOT) {
  const plan = getGatePlan(root);
  if (plan.route !== 'disassembly-byte-verification') {
    return { ok: true, mode: 'reference-only', message: 'disassembly is reference-only for the configured base' };
  }
  const { base, profile } = getActiveBaseProfile(root);
  const configuredDigest = profile?.verification?.disassembly?.sha1?.toLowerCase();
  if (!configuredDigest || configuredDigest !== base.sha1) {
    return { ok: false, mode: plan.disassemblyMode, problems: ['profile disassembly SHA-1 must equal the configured base SHA-1'] };
  }
  if (!fs.existsSync(base.resolvedPath)) {
    return { ok: false, mode: plan.disassemblyMode, problems: [`missing configured base ROM: ${base.path}`] };
  }
  const rom = fs.readFileSync(base.resolvedPath);
  const romSha1 = digest(rom);
  const problems = [];
  if (romSha1 !== base.sha1) problems.push(`configured base SHA-1 ${romSha1} != ${base.sha1}`);
  if (rom.length !== base.size) problems.push(`configured base size ${rom.length} != ${base.size}`);
  const disasmHashPath = path.join(root, 'work', 'buusfury-disasm', 'baserom.sha1');
  if (!fs.existsSync(disasmHashPath)) {
    problems.push('disassembly baseline has no baserom.sha1 file');
  } else {
    const disasmSha1 = fs.readFileSync(disasmHashPath, 'utf8').trim().toLowerCase();
    if (disasmSha1 !== base.sha1) problems.push(`disassembly baseline SHA-1 ${disasmSha1} != configured base ${base.sha1}`);
  }
  const disasmRom = path.join(root, 'work', 'buusfury-disasm', 'baserom.gba');
  let byteComparison = 'not performed';
  if (!fs.existsSync(disasmRom)) {
    problems.push('byte verification unavailable: disassembly checkout has no baserom.gba; baserom.sha1 metadata alone is not byte evidence');
  } else {
    const reference = fs.readFileSync(disasmRom);
    if (reference.length !== base.size) {
      problems.push(`disassembly baserom.gba size ${reference.length} != configured base size ${base.size}`);
    }
    const referenceSha1 = digest(reference);
    if (referenceSha1 !== base.sha1) {
      problems.push(`disassembly baserom.gba SHA-1 ${referenceSha1} != configured base ${base.sha1}`);
    }
    const identical = rom.equals(reference);
    if (!identical) problems.push('baserom.gba differs byte-for-byte from configured base');
    byteComparison = `byte-for-byte comparison: ${identical ? 'identical' : 'DIFFERENT'} (${rom.length} bytes)`;
  }
  return {
    ok: problems.length === 0,
    mode: 'byte-verification',
    baseSha1: romSha1,
    disassemblySha1: plan.referenceSha1,
    byteComparison,
    problems,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const result = checkDisassemblyBytes();
  console.log(`disassembly ${result.mode}`);
  console.log(result.message ?? result.byteComparison ?? '');
  for (const problem of result.problems ?? []) console.error(`FAIL ${problem}`);
  if (!result.ok) process.exit(1);
  console.log('disassembly byte gate ok');
}
