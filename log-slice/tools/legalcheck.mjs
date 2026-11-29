// Pre-commit style guard: refuse to ship bytes that belong to the original game.
// It cannot prove a negative, but it catches the realistic accidents: a stray ROM,
// an extracted .gsf, a dumped sprite sheet named like the original.
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const SKIP = new Set(['node_modules', 'dist', '.git', '.probe', '.cache']);

const BANNED_EXT = new Set([
  '.gba', '.gbc', '.gb', '.sav', '.srm', '.gsf', '.sappy', '.minigsf',
  '.smc', '.sfc', '.ips', '.ups', '.bps', '.xdelta',
]);
const BANNED_NAME = [
  /legacy\s*of\s*goku.*\.(gba|sav)$/i,
  /^(log2?|buus?fury|buu's fury).*\.(gba|sav|gsf)$/i,
];
const MAGIC = [
  { name: 'GBA ROM header', bytes: [0x2e, 0x00, 0x00, 0xea], at: 0 },
  { name: 'GBC ROM entry point', bytes: [0x00, 0xc3], at: 0x100 },
];

const findings = [];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) { walk(full); continue; }
    const ext = path.extname(entry.name).toLowerCase();
    const rel = path.relative(ROOT, full);

    if (BANNED_EXT.has(ext)) {
      findings.push(`${rel}: forbidden extension ${ext} (game data or patches do not belong in the repo)`);
      continue;
    }
    if (BANNED_NAME.some((re) => re.test(entry.name))) {
      findings.push(`${rel}: name looks like a dumped original file`);
      continue;
    }
    if (fs.statSync(full).size > 1024 * 1024) {
      findings.push(`${rel}: ${(fs.statSync(full).size / 1048576).toFixed(1)} MB — vendored blobs need review`);
      continue;
    }
    const head = Buffer.alloc(0x200);
    const fd = fs.openSync(full, 'r');
    fs.readSync(fd, head, 0, head.length, 0);
    fs.closeSync(fd);
    for (const m of MAGIC) {
      const ok = m.bytes.every((b, i) => head[m.at + i] === b);
      if (ok) findings.push(`${rel}: matches ${m.name}`);
    }
  }
}

walk(ROOT);

if (findings.length) {
  console.error('LEGAL GATE FAILED');
  for (const f of findings) console.error('  ' + f);
  process.exit(1);
}
console.log('legal gate ok — no ROMs, saves, rips or patch blobs in the tree');
