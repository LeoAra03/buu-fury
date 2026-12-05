// Contrato de campaña para los mods temáticos de Buu's Fury.
//
// Un "campaign manifest" describe QUÉ contenido nuevo entra en una campaña
// (GT / Super / AF) y contra QUÉ constantes del motor se valida. No describe
// cómo se implementa: eso lo resuelve el pipeline. La idea es que ninguna
// campaña se pueda declarar "terminada" sin pasar por este validador.
//
// Uso:
//   node tools/modpack.mjs mods/gt/manifest.json [roms/buusfury.gba]
//   import { validateManifest } from './modpack.mjs'

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));

// Constantes medidas sobre el dump USA (ver docs/ECOSYSTEM.md y docs/MR_SATAN.md).
export const LIMITS = {
  spriteDefs: 297,        // 0x006B6BDC, 297 definiciones
  tilebanks: 187,         // 0x00179764
  npcRecords: 191,        // registros con la fábrica 0x08017DA3
  maxLevel: 150,          // tabla de XP 0x06B7084, 151 entradas
  charIdMin: 128,
  charIdMax: 200,
  // Firmas que no se pueden inventar: salen del guion de diálogo real.
  messageRoutine: 96,     // callA 96 = mensaje de 3 argumentos
  setLevelRoutine: 243,   // callA 243 = poner nivel a un miembro del party
};

// Personajes con id confirmado en el dump. Cualquier otro hay que agregarlo
// acá recién cuando esté verificado en RAM, no por parecido de nombre.
export const KNOWN_CHARACTERS = {
  158: 'Goku', 130: 'Goten', 131: 'Super Saiyan Goten',
  137: 'Hercule', 138: 'Videl', 139: 'Pikkon', 140: 'Piccolo',
  141: 'Broly', 142: 'Majin Buu', 146: 'Kid Buu', 147: 'Uub',
};

export const THEMES = ['gt', 'super', 'af'];

const ID_RE = /^[a-z][a-z0-9-]{2,39}$/;
const KEY_RE = /^[a-z][a-z0-9_.-]{0,63}$/;

export function loadManifest(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

function isInt(v) {
  return typeof v === 'number' && Number.isInteger(v);
}

/**
 * Valida un manifiesto. Devuelve { ok, errors, warnings }.
 * `rom` es opcional: si se pasa (Buffer), además comprueba que los offsets
 * declarados caigan dentro del archivo.
 */
export function validateManifest(m, rom = null) {
  const errors = [];
  const warnings = [];
  const err = (p, msg) => errors.push(`${p}: ${msg}`);
  const warn = (p, msg) => warnings.push(`${p}: ${msg}`);

  if (!m || typeof m !== 'object' || Array.isArray(m)) {
    return { ok: false, errors: ['manifiesto: debe ser un objeto JSON'], warnings };
  }

  if (typeof m.id !== 'string' || !ID_RE.test(m.id)) {
    err('id', 'minúsculas, empieza con letra, 3 a 40 caracteres de [a-z0-9-]');
  }
  if (!THEMES.includes(m.theme)) {
    err('theme', `debe ser uno de ${THEMES.join(', ')}`);
  }
  if (typeof m.title_en !== 'string' || m.title_en.trim().length < 3) {
    err('title_en', 'título en inglés, mínimo 3 caracteres');
  }
  if (typeof m.base_sha1 !== 'string' || !/^[0-9a-f]{40}$/.test(m.base_sha1)) {
    err('base_sha1', 'SHA-1 de la ROM base, 40 hex en minúsculas');
  }
  if (!Array.isArray(m.chapters) || m.chapters.length === 0) {
    err('chapters', 'al menos un capítulo');
    return { ok: false, errors, warnings };
  }

  const chapterIds = new Set();
  const dialogueKeys = new Set();
  const characterIds = new Set();
  const levels = new Set();

  m.chapters.forEach((ch, i) => {
    const p = `chapters[${i}]`;
    if (!ch || typeof ch !== 'object') return err(p, 'debe ser un objeto');

    if (typeof ch.id !== 'string' || !ID_RE.test(ch.id)) {
      err(`${p}.id`, 'id inválido');
    } else if (chapterIds.has(ch.id)) {
      err(`${p}.id`, `id duplicado "${ch.id}"`);
    } else {
      chapterIds.add(ch.id);
    }

    if (typeof ch.title_en !== 'string' || ch.title_en.trim().length < 3) {
      err(`${p}.title_en`, 'título en inglés, mínimo 3 caracteres');
    }

    // Un capítulo sin criterio de aceptación no se puede dar por terminado.
    if (!Array.isArray(ch.acceptance) || ch.acceptance.length === 0) {
      err(`${p}.acceptance`, 'al menos un criterio verificable');
    } else {
      ch.acceptance.forEach((a, j) => {
        if (typeof a !== 'string' || a.trim().length < 10) {
          err(`${p}.acceptance[${j}]`, 'criterio demasiado corto para ser verificable');
        }
      });
    }

    if (ch.maps !== undefined) {
      if (!Array.isArray(ch.maps)) err(`${p}.maps`, 'debe ser un arreglo');
      else {
        ch.maps.forEach((map, j) => {
          if (typeof map !== 'string' || !KEY_RE.test(map)) {
            err(`${p}.maps[${j}]`, 'clave de mapa inválida');
          }
        });
      }
    }

    if (ch.npcs !== undefined) {
      if (!Array.isArray(ch.npcs)) err(`${p}.npcs`, 'debe ser un arreglo');
      else {
        ch.npcs.forEach((npc, j) => {
          const np = `${p}.npcs[${j}]`;
          if (!npc || typeof npc !== 'object') return err(np, 'debe ser un objeto');
          if (typeof npc.id !== 'string' || !KEY_RE.test(npc.id)) err(`${np}.id`, 'id inválido');
          if (!isInt(npc.sprite) || npc.sprite < 0 || npc.sprite >= LIMITS.spriteDefs) {
            err(`${np}.sprite`, `entero 0..${LIMITS.spriteDefs - 1} (definiciones de sprite del motor)`);
          }
          if (!isInt(npc.x) || npc.x < 0 || npc.x > 512) err(`${np}.x`, 'entero 0..512');
          if (!isInt(npc.y) || npc.y < 0 || npc.y > 512) err(`${np}.y`, 'entero 0..512');
          if (typeof npc.dialogue !== 'string' || !KEY_RE.test(npc.dialogue)) {
            err(`${np}.dialogue`, 'clave de diálogo inválida');
          }
        });
      }
    }

    if (ch.roster !== undefined) {
      if (!Array.isArray(ch.roster)) err(`${p}.roster`, 'debe ser un arreglo');
      else {
        ch.roster.forEach((c, j) => {
          const cp = `${p}.roster[${j}]`;
          if (!c || typeof c !== 'object') return err(cp, 'debe ser un objeto');
          if (!isInt(c.char_id) || c.char_id < LIMITS.charIdMin || c.char_id > LIMITS.charIdMax) {
            err(`${cp}.char_id`, `entero ${LIMITS.charIdMin}..${LIMITS.charIdMax}`);
          } else {
            characterIds.add(c.char_id);
            if (!KNOWN_CHARACTERS[c.char_id]) {
              warn(`${cp}.char_id`, `${c.char_id} no está verificado en el dump; hay que confirmarlo en RAM antes de usarlo`);
            }
          }
          if (c.level !== undefined && (!isInt(c.level) || c.level < 1 || c.level > LIMITS.maxLevel)) {
            err(`${cp}.level`, `entero 1..${LIMITS.maxLevel}`);
          } else if (c.level !== undefined) {
            levels.add(c.level);
          }
        });
      }
    }

    if (ch.dialogue !== undefined) {
      if (!Array.isArray(ch.dialogue)) err(`${p}.dialogue`, 'debe ser un arreglo');
      else {
        ch.dialogue.forEach((d, j) => {
          const dp = `${p}.dialogue[${j}]`;
          if (!d || typeof d !== 'object') return err(dp, 'debe ser un objeto');
          if (typeof d.key !== 'string' || !KEY_RE.test(d.key)) {
            err(`${dp}.key`, 'clave inválida');
          } else if (dialogueKeys.has(d.key)) {
            err(`${dp}.key`, `clave duplicada "${d.key}"`);
          } else {
            dialogueKeys.add(d.key);
          }
          if (typeof d.text_en !== 'string' || d.text_en.trim().length === 0) {
            err(`${dp}.text_en`, 'texto en inglés obligatorio');
          } else {
            // La caja del juego es de 160x64 px con fuente de paso 14:
            // pasarse no rompe, pero corta texto en pantalla.
            const pages = Math.ceil(d.text_en.length / 180);
            if (pages > 6) warn(`${dp}.text_en`, `${d.text_en.length} caracteres ≈ ${pages} páginas; revisar que entre en la caja`);
            if (/[^\x20-\x7E\n]/.test(d.text_en)) {
              err(`${dp}.text_en`, 'solo ASCII imprimible: la fuente del juego no tiene otros glifos');
            }
          }
        });
      }
    }
  });

  // Todo NPC debe tener su diálogo declarado en el mismo capítulo.
  m.chapters.forEach((ch, i) => {
    (ch.npcs || []).forEach((npc, j) => {
      const declared = new Set((ch.dialogue || []).map((d) => d.key));
      if (!declared.has(npc.dialogue)) {
        err(`chapters[${i}].npcs[${j}].dialogue`, `"${npc.dialogue}" no está declarado en chapters[${i}].dialogue`);
      }
    });
  });

  if (rom) {
    const size = rom.length;
    (m.patches || []).forEach((patch, i) => {
      const p = `patches[${i}]`;
      if (!isInt(patch.offset) || !isInt(patch.length)) {
        return err(p, 'offset y length enteros obligatorios');
      }
      if (patch.offset < 0 || patch.offset + patch.length > size) {
        err(p, `fuera de la ROM (${size} B)`);
      }
      if (patch.offset < 0x1000000 && !patch.overwrites_original) {
        warn(p, 'escribe sobre datos del juego original sin declararlo');
      }
    });
  }

  return { ok: errors.length === 0, errors, warnings };
}

export function formatReport(report) {
  const out = [];
  for (const e of report.errors) out.push(`  ✗ ${e}`);
  for (const w of report.warnings) out.push(`  ! ${w}`);
  if (report.ok) out.push(`  ✓ manifiesto válido (${report.warnings.length} advertencias)`);
  return out.join('\n');
}

const isCli = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isCli) {
  const [, , manifestPath, romPath] = process.argv;
  if (!manifestPath) {
    console.error('uso: node tools/modpack.mjs <manifest.json> [rom.gba]');
    process.exit(2);
  }
  const manifest = loadManifest(manifestPath);
  const rom = romPath ? readFileSync(romPath) : null;
  const report = validateManifest(manifest, rom);
  console.log(`${manifestPath}${romPath ? ` + ${romPath}` : ''}`);
  console.log(formatReport(report));
  process.exit(report.ok ? 0 : 1);
}
