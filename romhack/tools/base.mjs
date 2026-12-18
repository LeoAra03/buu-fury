#!/usr/bin/env node
// Configuración y perfiles de ROM base. Ninguna herramienta fija una revisión:
// state/roms.json elige la base activa y bases/<sha1>.json aporta sus offsets.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, '..', '..');
const SHA1_RE = /^[0-9a-f]{40}$/i;

export function readRomsRegistry(root = REPO_ROOT) {
  const file = path.join(root, 'state', 'roms.json');
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

export function getConfiguredBase(root = REPO_ROOT) {
  const registry = readRomsRegistry(root);
  const base = registry.base;
  if (!base || !SHA1_RE.test(base.sha1 ?? '')) {
    throw new Error('state/roms.json debe declarar base.sha1 válido');
  }
  if (typeof base.path !== 'string' || !base.path || path.isAbsolute(base.path)) {
    throw new Error('state/roms.json debe declarar base.path relativa a la raíz');
  }
  const resolvedPath = path.resolve(root, base.path);
  const relative = path.relative(path.resolve(root), resolvedPath);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error(`base.path sale de la raíz del repositorio: ${base.path}`);
  }
  if (!Number.isInteger(base.size) || base.size <= 0) {
    throw new Error('state/roms.json debe declarar base.size positivo');
  }
  if (typeof base.code !== 'string' || !base.code) {
    throw new Error('state/roms.json debe declarar base.code');
  }
  return {
    ...base,
    sha1: base.sha1.toLowerCase(),
    resolvedPath,
    profilePath: path.join(root, 'bases', `${base.sha1.toLowerCase()}.json`),
    trackedBinaryExceptions: registry.trackedBinaryExceptions ?? [],
  };
}

export function readBaseProfile(sha1, root = REPO_ROOT) {
  if (!SHA1_RE.test(sha1 ?? '')) throw new TypeError('readBaseProfile requiere SHA-1 válido');
  const normalized = sha1.toLowerCase();
  const profilePath = path.join(root, 'bases', `${normalized}.json`);
  if (!fs.existsSync(profilePath)) return null;
  const profile = JSON.parse(fs.readFileSync(profilePath, 'utf8'));
  const profileSha1 = profile.base?.sha1 ?? profile.sha1;
  if (profile.schema !== 'log4-base-profile/v1' || profileSha1?.toLowerCase() !== normalized) {
    throw new Error(`perfil inválido o SHA-1 no coincide: ${path.relative(root, profilePath)}`);
  }
  if (!Array.isArray(profile.entries)) {
    throw new Error(`perfil sin entries: ${path.relative(root, profilePath)}`);
  }
  return { ...profile, profilePath };
}

export function getActiveBaseProfile(root = REPO_ROOT) {
  const base = getConfiguredBase(root);
  const profile = readBaseProfile(base.sha1, root);
  if (profile && profile.base?.path && profile.base.path !== base.path) {
    throw new Error(`el perfil de ${base.sha1} declara path ${profile.base.path}, no ${base.path}`);
  }
  return { base, profile };
}

export function listBaseProfiles(root = REPO_ROOT) {
  const dir = path.join(root, 'bases');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((name) => /^[0-9a-f]{40}\.json$/i.test(name))
    .sort()
    .map((name) => readBaseProfile(name.slice(0, -5), root));
}

/** Pick revision gates from the active profile; unknown revisions default to runtime gates. */
export function getGatePlan(root = REPO_ROOT) {
  const { base, profile } = getActiveBaseProfile(root);
  const verification = profile?.verification ?? {};
  const disassembly = verification.disassembly ?? {};
  const isDisassemblyGate = verification.route === 'disassembly-byte-verification';
  const route = isDisassemblyGate ? 'disassembly-byte-verification' : 'runtime-verification';
  const common = [
    'roms:check',
    'assert',
    'test',
    'art:check',
    'offsets:check',
    'state:check',
    'bootcheck:900',
  ];
  const gates = isDisassemblyGate
    ? [...common, 'disassembly:byte-verification']
    : [...common, 'playthrough', 'fuzz'];
  const disasmHashPath = path.join(root, 'work', 'buusfury-disasm', 'baserom.sha1');
  const referenceSha1 = fs.existsSync(disasmHashPath)
    ? fs.readFileSync(disasmHashPath, 'utf8').trim().toLowerCase()
    : null;
  return {
    base: { path: base.path, sha1: base.sha1 },
    route,
    disassemblyMode: isDisassemblyGate ? 'byte-verification' : 'reference-only',
    disassemblySha1: disassembly.sha1 ?? null,
    referenceSha1,
    gates,
  };
}
