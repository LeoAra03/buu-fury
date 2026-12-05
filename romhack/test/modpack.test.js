import test from 'node:test';
import assert from 'node:assert/strict';
import { validateManifest, LIMITS, THEMES } from '../tools/modpack.mjs';

const base = {
  id: 'dbgt-buus-fury',
  theme: 'gt',
  title_en: "Dragon Ball GT - Buu's Fury",
  base_sha1: 'e65738e9d67688309f09811a54f495523ec9aada',
  chapters: [
    {
      id: 'ch01-baby-arrives',
      title_en: 'Baby Arrives',
      maps: ['west-city'],
      npcs: [{ id: 'mr-popos', sprite: 12, x: 80, y: 192, dialogue: 'popos-intro' }],
      roster: [{ char_id: 158, level: 80 }],
      dialogue: [{ key: 'popos-intro', text_en: 'Goku! The Saiyans are back... and this time they brought a Baby.' }],
      acceptance: ['El jugador puede hablar con el NPC y recibe confirmación visible.'],
    },
  ],
};

test('un manifiesto completo y coherente pasa', () => {
  const r = validateManifest(base);
  assert.equal(r.ok, true, r.errors.join('; '));
});

test('el tema debe ser uno de los tres permitidos', () => {
  assert.deepEqual(THEMES, ['gt', 'super', 'af']);
  const r = validateManifest({ ...base, theme: 'gtx' });
  assert.equal(r.ok, false);
  assert.match(r.errors.join(), /theme/);
});

test('rechaza un capítulo sin criterio de aceptación', () => {
  const m = structuredClone(base);
  m.chapters[0].acceptance = [];
  const r = validateManifest(m);
  assert.equal(r.ok, false);
  assert.match(r.errors.join(), /acceptance/);
});

test('rechaza un sprite fuera de la tabla real del motor', () => {
  const m = structuredClone(base);
  m.chapters[0].npcs[0].sprite = LIMITS.spriteDefs;
  const r = validateManifest(m);
  assert.equal(r.ok, false);
  assert.match(r.errors.join(), /sprite/);
});

test('rechaza nivel fuera de la tabla de experiencia', () => {
  const m = structuredClone(base);
  m.chapters[0].roster[0].level = LIMITS.maxLevel + 1;
  const r = validateManifest(m);
  assert.equal(r.ok, false);
  assert.match(r.errors.join(), /level/);
});

test('rechaza ids duplicados de capítulo y de diálogo', () => {
  const m = structuredClone(base);
  m.chapters.push(structuredClone(base.chapters[0]));
  const r = validateManifest(m);
  assert.match(r.errors.join(), /duplicado/);
});

test('todo NPC necesita su diálogo declarado', () => {
  const m = structuredClone(base);
  m.chapters[0].npcs[0].dialogue = 'no-existe';
  const r = validateManifest(m);
  assert.equal(r.ok, false);
  assert.match(r.errors.join(), /no está declarado/);
});

test('el texto debe ser ASCII: la fuente del juego no tiene otros glifos', () => {
  const m = structuredClone(base);
  m.chapters[0].dialogue[0].text_en = '¡Hola, Goku!';
  const r = validateManifest(m);
  assert.equal(r.ok, false);
  assert.match(r.errors.join(), /ASCII/);
});

test('avisa por un char_id que no está verificado en el dump', () => {
  const m = structuredClone(base);
  m.chapters[0].roster[0] = { char_id: 199, level: 10 };
  const r = validateManifest(m);
  assert.equal(r.ok, true);
  assert.match(r.warnings.join(), /no está verificado/);
});

test('con ROM, un parche fuera de rango es error', () => {
  const rom = Buffer.alloc(1024);
  const m = structuredClone(base);
  m.patches = [{ offset: 1000, length: 64 }];
  const r = validateManifest(m, rom);
  assert.equal(r.ok, false);
  assert.match(r.errors.join(), /fuera de la ROM/);
});
