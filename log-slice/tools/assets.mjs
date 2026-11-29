// Procedural pixel-art generator for the vertical slice.
//
// Everything here is ORIGINAL art produced from code in this repo. Nothing is
// derived from Toei/Webfoot assets: the Discord archive's sprite rips are LFS
// pointers and cannot be read without the LFS endpoint anyway (see CREDITS.md).
//
// Convention we DO borrow, because it is documented by the community:
//   * character cells are 32x64 with the shadow baked into the sprite, the
//     LOG2 convention (fan-game-chat: "LOG2 Sprites had shadows. Buus Fury
//     Shadow Seperate element" and "Just keep the 32x64 rect for each frame").
//
// Run: node tools/assets.mjs   ->  public/assets/*.png + assets manifest

import fs from 'node:fs';
import path from 'node:path';
import { surface, subSurface, outlineCell, mirrorCell, fillEnclosedHoles, encodePNG } from './png.mjs';
import { GLYPHS } from './fontdata.mjs';

const OUT = path.resolve(import.meta.dirname, '../public/assets');
fs.mkdirSync(OUT, { recursive: true });

const OUTLINE = [26, 22, 38, 255];
// outlineCell() only paints into fully transparent pixels, so it must skip the
// background glow's colour. Solid sprites use alpha 255 for everything; glows
// stay well under this threshold.
const SOLID_ALPHA = 250;

/* ------------------------------------------------------------------ palettes */

const HERO = {
  goku: {
    skin: [247, 200, 154], skinDark: [214, 156, 112],
    hair: [24, 20, 40], hairHi: [70, 62, 110],
    gi: [240, 132, 48], giDark: [190, 95, 30], giHi: [255, 178, 96],
    under: [46, 92, 190], underDark: [32, 62, 138],
    boot: [176, 62, 48], belt: [242, 226, 184],
    eye: [26, 22, 38], aura: [140, 220, 255],
  },
  piccolo: {
    skin: [150, 196, 120], skinDark: [104, 148, 84],
    hair: [40, 34, 58], hairHi: [72, 62, 96],
    gi: [128, 62, 176], giDark: [86, 38, 122], giHi: [168, 100, 210],
    under: [232, 226, 240], underDark: [186, 178, 198],
    boot: [96, 62, 40], belt: [222, 200, 120],
    eye: [26, 22, 38], aura: [190, 255, 170],
  },
};

const FOE = {
  grunt: {
    skin: [124, 196, 108], skinDark: [82, 146, 74],
    hair: [30, 46, 30], hairHi: [56, 82, 50],
    gi: [86, 106, 150], giDark: [58, 74, 112], giHi: [120, 142, 188],
    under: [46, 46, 62], underDark: [30, 30, 44],
    boot: [58, 44, 40], belt: [176, 160, 96],
    eye: [230, 80, 60], aura: [200, 120, 255],
  },
  rusher: {
    skin: [214, 148, 122], skinDark: [166, 104, 84],
    hair: [58, 34, 26], hairHi: [92, 58, 44],
    gi: [186, 58, 74], giDark: [136, 36, 54], giHi: [226, 92, 108],
    under: [52, 44, 52], underDark: [34, 30, 36],
    boot: [52, 42, 38], belt: [220, 196, 120],
    eye: [255, 214, 90], aura: [255, 150, 90],
  },
  brute: {
    skin: [120, 128, 208], skinDark: [82, 88, 158],
    hair: [22, 24, 44], hairHi: [48, 52, 88],
    gi: [72, 72, 84], giDark: [48, 48, 60], giHi: [104, 104, 120],
    under: [150, 44, 44], underDark: [110, 30, 30],
    boot: [44, 40, 38], belt: [200, 180, 110],
    eye: [255, 120, 120], aura: [190, 120, 255],
  },
  boss: {
    skin: [226, 196, 236], skinDark: [178, 144, 196],
    hair: [46, 20, 66], hairHi: [96, 46, 128],
    gi: [38, 24, 58], giDark: [24, 14, 40], giHi: [74, 46, 104],
    under: [198, 40, 96], underDark: [148, 24, 70],
    boot: [30, 22, 34], belt: [246, 208, 96],
    eye: [255, 90, 150], aura: [255, 90, 190],
  },
};

/* ------------------------------------------------------------------ geometry */

const dir = (a) => (a * Math.PI) / 180;

function joint(x, y, ang, len) {
  // ang: 0 = straight down, 90 = to the right, -90 = to the left
  return [x + Math.sin(dir(ang)) * len, y + Math.cos(dir(ang)) * len];
}

function outlinedCapsule(s, x0, y0, x1, y1, r, col) {
  s.capsule(x0, y0, x1, y1, r + 1, OUTLINE);
  s.capsule(x0, y0, x1, y1, r, col);
}

function outlinedEllipse(s, cx, cy, rx, ry, col) {
  s.ellipse(cx, cy, rx + 1, ry + 1, OUTLINE);
  s.ellipse(cx, cy, rx, ry, col);
}

/* --------------------------------------------------------------- the fighter */

/**
 * Draws one 32x64 (or larger) fighter cell.
 * pose: {kind, dir, bob, lean, armF, armB, legF, legB, aura, lying, hurtTilt}
 */
// Local skeleton, in pixels measured from the top of the head downward.
// A LOG fighter is ~34 px tall inside the 32x64 cell, with the shadow baked in.
const SK = {
  headTop: 0, headR: 6.2,
  neck: 12,
  chest: 13, shoulder: 15,
  hip: 23,
  knee: 28.5,
  foot: 34,
};

export function drawFighter(s, ox, oy, cellW, cellH, pal, pose, opts = {}) {
  const sc = opts.scale ?? 1;
  const bulk = opts.bulk ?? 1;
  // draw everything facing right; `opts.faceLeft` mirrors the finished cell.
  const facing = pose.dir === 'side' ? 1 : 0;
  const baseX = ox + Math.round(cellW / 2) + facing * 2 + (opts.cxShift ?? 0);
  const groundY = oy + cellH - 4;
  const bob = pose.bob ?? 0;
  const lean = pose.lean ?? 0;
  const L = (v) => v * sc;

  // 2px of headroom: hair spikes must never clip the cell border, whatever the pose.
  const hyp = groundY - L(SK.foot) + 2;
  const P = (x, y) => [baseX + L(x), hyp + L(y)];
  const headCX = facing ? 1.2 : 0;
  const headCY = SK.headTop + SK.headR;

  const line = (x0, y0, x1, y1, r, col, ol) => {
    const a = P(x0, y0), b = P(x1, y1);
    if (ol) s.capsule(a[0], a[1], b[0], b[1], L(r) + 0.9, OUTLINE);
    s.capsule(a[0], a[1], b[0], b[1], L(r), col);
  };
  const blob = (x, y, rx, ry, col) => {
    const a = P(x, y);
    s.ellipse(a[0], a[1], L(rx), L(ry), col);
  };
  const box = (x, y, w, h, col) => {
    const a = P(x, y);
    s.rect(a[0], a[1], L(w), L(h), col);
  };

  if (pose.lying) {
    const y = SK.foot - 6;
    line(-9, y, 6, y, 4.5, pal.gi);
    line(-10, y + 1, -14, y + 2, 3, pal.boot);
    blob(12, y - 1, 4.6, 4.4, pal.skin);
    blob(11, y - 3, 5.2, 3, pal.hair);
    box(13, y - 1.5, 2, 1.5, pal.eye);
    const g = P(-1, SK.foot);
    s.ellipse(g[0], g[1], L(11), 2.2, [18, 14, 24, 95]);
    return;
  }

  const lx = Math.sin(dir(lean)) * 4;        // horizontal lean offset at the chest
  const headLX = Math.sin(dir(lean)) * 5;

  if (pose.aura > 0) {
    const a = pose.aura;
    for (let i = 0; i < 12; i++) {
      const rr = 8 + 3 * Math.sin(i * 2.3 + a * 6);
      const c = P(Math.sin(i * 1.7) * 4, 16 + Math.cos(i * 2.1) * 15);
      s.ellipse(c[0], c[1], L(rr * 0.4), L(rr * 0.8), [...pal.aura, Math.round(44 * a)]);
    }
  }

  // shadow baked into the cell
  {
    const c = P(0, SK.foot + 0.5);
    s.ellipse(c[0], c[1], L(8.5), L(2), [18, 14, 24, 100]);
  }

  const limbTo = (x, y, ang, len) => [x + Math.sin(dir(ang)) * len, y + Math.cos(dir(ang)) * len];

  // ---- back leg
  const legB = pose.legB ?? [7, 2];
  const kneeB = limbTo(-2, SK.hip, legB[0], 6.5);
  const footB = limbTo(kneeB[0], kneeB[1], legB[1], 6.5);
  line(-3, SK.hip, kneeB[0], kneeB[1], 2.3, pal.giDark, 1);
  line(kneeB[0], kneeB[1], footB[0], footB[1], 2.0, pal.boot, 1);
  box(footB[0] - 1.4, footB[1] - 0.5, 2.9, 1.7, pal.boot);

  // ---- back arm
  const armB = pose.armB ?? [-22, -14];
  {
    const s0 = [-5.0, SK.shoulder + 1];
    const e = limbTo(s0[0], s0[1], armB[0] + lean, 5.5);
    const h = limbTo(e[0], e[1], armB[1] + lean, 5);
    line(s0[0], s0[1], e[0], e[1], 2.2, pal.giDark, 1);
    line(e[0], e[1], h[0], h[1], 2.0, pal.skinDark, 1);
  }

  // ---- torso
  line(0, SK.hip - 0.5, lx * 0.5, SK.chest + 6, 3.6 * bulk, pal.gi);
  line(lx * 0.5, SK.chest + 6, lx * 0.85, SK.chest + 1.5, 4.4 * bulk, pal.gi);
  line(lx * 0.85, SK.chest + 2, lx, SK.chest, 5.2 * bulk, pal.gi);
  // shoulders
  blob(lx - 4.8, SK.shoulder, 3.0, 2.8, pal.gi);
  blob(lx + 4.8, SK.shoulder, 3.0, 2.8, pal.gi);
  // gi opening / undershirt
  line(lx + 1.1, SK.chest + 0.5, 1.0, SK.chest + 5.5, 1.4, pal.under);
  // shading strip
  line(lx + 3.0, SK.chest + 1, 3.0, SK.hip - 3, 1.1, pal.giHi);
  // sash
  box(-4.2, SK.hip - 3.2, 8.4, 2.0, pal.belt);
  box(-4.2, SK.hip - 3.2, 8.4, 0.7, [255, 255, 255, 50]);

  // ---- front leg
  const legF = pose.legF ?? [-7, -2];
  const kneeF = limbTo(2, SK.hip, legF[0], 6.5);
  const footF = limbTo(kneeF[0], kneeF[1], legF[1], 6.5);
  line(3.6, SK.hip, kneeF[0], kneeF[1], 2.4, pal.gi, 1);
  line(kneeF[0], kneeF[1], footF[0], footF[1], 2.1, pal.boot, 1);
  line(0.4, SK.hip + 1, 0.2, SK.foot - 1.5, 0.5, OUTLINE);
  box(footF[0] - 1.6, footF[1] - 0.6, 3.2, 1.9, pal.boot);
  box(footF[0] - 1.4, footF[1] - 0.5, 2.1, 0.6, pal.belt);

  // ---- head
  const hx = headCX + headLX;
  blob(hx, headCY, SK.headR, SK.headR * 1.0, pal.skin);
  blob(hx - 1.4, headCY + 2.2, 3.6, 2.2, pal.skinDark);

  if (pose.dir === 'back') {
    blob(hx - 0.5, headCY - 0.4, 5.2, 5, pal.hair);
    blob(hx - 1, headCY - 2.6, 3.2, 1.7, pal.hairHi);
    for (let i = 0; i < 5; i++) {
      const t = limbTo(hx, headCY - 2, -155 + i * 32, 7.5);
      line(hx + (i - 2) * 0.9, headCY - 2.5, t[0], t[1], 1.5, pal.hair);
    }
  } else {
    // hair: flat cap over the brow, short spikes fanning up and back
    blob(hx - 0.6, headCY - 3.6, 5.7, 2.6, pal.hair);
    blob(hx - 0.8, headCY - 5.0, 4.6, 1.4, pal.hair);
    const angs = facing ? [-148, -118, -88, -58] : [-156, -126, -96, -66, -36];
    for (let i = 0; i < angs.length; i++) {
      const a = angs[i];
      const bx = hx - 0.6 + Math.cos(dir(a)) * 4.0;
      const by = headCY - 4.0 + Math.sin(dir(a)) * 2.2;
      const t = limbTo(bx, by, a, 3.6 + 2.4 * (0.5 + 0.5 * Math.sin(i * 1.9)));
      line(bx, by, t[0], t[1], 1.35, pal.hair);
    }
    blob(hx - 1.8, headCY - 4.8, 2.6, 0.9, pal.hairHi);

    // face
    const ex = hx + (facing ? 2.9 : 2.2);
    const ey = headCY - 1.2;
    // Side view: one dark eye. Front view: two. No big white sclera — at 32px wide
    // it turns the face into a pair of goggles.
    // A single 2x2 pixel eye reads at this scale; anything bigger looks like
    // sunglasses. The brow above it is 1px, not 3.
    const eye = (x) => {
      box(x, ey, 1.8, 1.8, pal.eye);
      box(x, ey, 0.7, 0.7, [250, 250, 255, 190]);
    };
    eye(ex);
    box(ex - 0.9, ey - 1.1, 2.2, 0.7, pal.hair);
    if (!facing) {
      eye(hx - 3.2);
      box(hx - 4.1, ey - 1.1, 2.2, 0.7, pal.hair);
    }
    box(hx + 4.3, ey + 1.4, 0.8, 1.0, pal.skinDark); // ear
    box(ex - 0.4, ey + 3.2, 1.2, 0.5, [122, 60, 58, 190]); // mouth
  }

  // ---- front arm (on top)
  const armF = pose.armF ?? [26, 16];
  const s0 = [5.4 + lx * 0.6, SK.shoulder + 1];
  const e = limbTo(s0[0], s0[1], armF[0] + lean, 5.5);
  const h = limbTo(e[0], e[1], armF[1] + lean, 5);
  line(s0[0], s0[1], e[0], e[1], 2.5, pal.gi, 1);
  line(e[0], e[1], h[0], h[1], 2.2, pal.skin, 1);
  blob(h[0], h[1], 2.2, 1.9, pal.skin);

  return { hand: P(h[0], h[1]), head: P(hx, headCY), hip: P(0, SK.hip) };
}


/**
 * Draw a fighter so it is guaranteed to fit its cell.
 *
 * Hand-tuning scale/bulk per species is how sprites end up with a hand poking
 * into the next frame. Instead each pose is drawn into a padded scratch surface,
 * measured, and then either shifted back inside the cell or — if it is simply
 * too big — redrawn at a slightly smaller scale. The cell is never cropped.
 */
function drawFitted(cell, cellW, cellH, pal, pose, opts = {}, margin = 2) {
  // margin 2, not 1: the 1px outline is painted OUTSIDE the silhouette and eats
  // one pixel of whatever space is left.
  const pad = Math.ceil(cellW * 0.6) + 16;
  const sw = cellW + pad * 2, sh = cellH + pad * 2;
  let scale = opts.scale ?? 1;
  for (let attempt = 0; attempt < 24; attempt++) {
    const scratch = surface(sw, sh);
    drawFighter(scratch, pad, pad, cellW, cellH, pal, pose, { ...opts, scale });
    const b = alphaBBox(scratch);
    if (!b) return false; // nothing drawn: caller decides
    const fits = b.w <= cellW - margin * 2 && b.h <= cellH - margin * 2;
    if (fits) {
      // centre horizontally on the rig's base column, keep the baseline
      const dx = Math.round(pad + cellW / 2 - (b.x0 + b.w / 2) + (opts.baseShift ?? 0));
      const dy = Math.round(pad + cellH - margin - b.y1);
      // scratch coordinates are already sheet-absolute because drawFighter
      // honours ox/oy; convert back with the same pad we passed in.
      for (let y = 0; y < cellH; y++) {
        for (let x = 0; x < cellW; x++) {
          const sx = x + pad - dx, sy = y + pad - dy;
          if (sx < 0 || sy < 0 || sx >= sw || sy >= sh) continue;
          const i = (sy * sw + sx) * 4;
          if (scratch.data[i + 3] === 0) continue;
          cell.px(x, y, [scratch.data[i], scratch.data[i + 1], scratch.data[i + 2], scratch.data[i + 3]]);
        }
      }
      return true;
    }
    scale *= 0.9;
  }
  return false;
}

function alphaBBox(s) {
  let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
  for (let y = 0; y < s.h; y++) {
    for (let x = 0; x < s.w; x++) {
      if (s.data[(y * s.w + x) * 4 + 3] === 0) continue;
      if (x < x0) x0 = x;
      if (y < y0) y0 = y;
      if (x > x1) x1 = x;
      if (y > y1) y1 = y;
    }
  }
  return x1 < 0 ? null : { x0, y0, x1, y1, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/* --------------------------------------------------------------------- poses */

// Small pose language. Angles: 0 = down, 90 = forward.
const POSES = {
  stand: [
    { bob: 0, lean: 0, armF: [-6, 6], armB: [6, -6], legF: [-5, -1], legB: [5, 1] },
    { bob: 0.6, lean: 0, armF: [-7, 7], armB: [7, -7], legF: [-5, -1], legB: [5, 1] },
    { bob: 1, lean: 0, armF: [-8, 8], armB: [8, -8], legF: [-4, -1], legB: [4, 1] },
    { bob: 0.5, lean: 0, armF: [-7, 7], armB: [7, -7], legF: [-5, -1], legB: [5, 1] },
  ],
  walk: [0, 1, 2, 3].map((i) => {
    const k = [0, 1, 0, -1][i];
    return {
      bob: [0.5, 0, 0.5, 0][i],
      lean: 2,
      // angles: 0 = straight down, 90 = forward. Arms swing ~±20 deg max so the
      // hand never leaves the 32px cell, and legs stay inside a 13 deg cone so
      // the stride never pushes the head into the top border.
      armF: [-k * 20 - 6, -k * 14],
      armB: [k * 20 + 4, k * 12],
      legF: [-k * 13 - 3, k * 4],
      legB: [k * 13 + 3, -k * 4],
    };
  }),
  fly: [0, 1, 2, 3].map((i) => ({
    bob: [0, -1.5, 0, 1.5][i],
    lean: 2,
    armF: [-26, -16 + i],
    armB: [26, 16 - i],
    legF: [-10, 6 + i],
    legB: [10, -6 + i],
  })),
  dash: [
    { bob: 1, lean: 16, armF: [40, 20], armB: [-30, -20], legF: [-34, 10], legB: [26, -14] },
    { bob: 0, lean: 18, armF: [46, 26], armB: [-36, -24], legF: [-40, 12], legB: [30, -16] },
    { bob: 1, lean: 16, armF: [40, 20], armB: [-30, -20], legF: [-34, 10], legB: [26, -14] },
    { bob: 0, lean: 18, armF: [46, 26], armB: [-36, -24], legF: [-40, 12], legB: [30, -16] },
  ],
  attack1: [
    { bob: 1, lean: 6, armF: [-20, 40], armB: [30, 20], legF: [-10, 0], legB: [12, 2] },
    { bob: 0, lean: 12, armF: [78, 88], armB: [20, -30], legF: [-16, 2], legB: [18, 0] },
    { bob: 0, lean: 14, armF: [84, 92], armB: [16, -34], legF: [-18, 2], legB: [20, 0] },
    { bob: 1, lean: 8, armF: [40, 60], armB: [24, -6], legF: [-12, 0], legB: [14, 2] },
  ],
  attack2: [
    { bob: 1, lean: -4, armF: [20, -20], armB: [70, 80], legF: [-8, 0], legB: [10, 2] },
    { bob: 0, lean: 16, armF: [30, 10], armB: [88, 96], legF: [-20, 4], legB: [22, -2] },
    { bob: 0, lean: 18, armF: [26, 4], armB: [92, 100], legF: [-24, 4], legB: [24, -2] },
    { bob: 1, lean: 10, armF: [10, 0], armB: [50, 60], legF: [-14, 2], legB: [16, 0] },
  ],
  attack3: [
    { bob: -2, lean: -10, armF: [-4, -170], armB: [-8, 174], legF: [-6, 0], legB: [8, 0] },
    { bob: -1, lean: 4, armF: [60, 172], armB: [56, -172], legF: [-12, 0], legB: [14, 0] },
    { bob: 2, lean: 20, armF: [86, 176], armB: [82, -176], legF: [-24, 6], legB: [26, 0] },
    { bob: 2, lean: 22, armF: [90, 178], armB: [86, -178], legF: [-26, 6], legB: [28, 0] },
  ],
  hurt: [
    { bob: 1, lean: -18, armF: [-40, -60], armB: [-46, -66], legF: [-14, 6], legB: [14, -6] },
    { bob: -1, lean: -24, armF: [-50, -76], armB: [-56, -80], legF: [-18, 8], legB: [18, -8] },
    { bob: 0, lean: -20, armF: [-44, -68], armB: [-50, -72], legF: [-16, 7], legB: [16, -7] },
    { bob: 1, lean: -12, armF: [-30, -44], armB: [-36, -50], legF: [-12, 4], legB: [12, -4] },
  ],
  charge: [0, 1, 2, 3].map((i) => ({
    bob: [1, 2, 1, 0][i],
    lean: -4,
    armF: [-40 - i * 3, -26 - i * 4],
    armB: [40 + i * 3, 26 + i * 4],
    legF: [-14, 4],
    legB: [16, -4],
    aura: 0.5 + 0.15 * i,
  })),
  ko: [0, 1, 2, 3].map((i) => ({ lying: true, bob: 0, lean: 0, glow: i })),
};

export const HERO_STATES = ['stand', 'walk', 'fly', 'dash', 'attack1', 'attack2', 'attack3', 'hurt', 'charge', 'ko'];
export const HERO_DIRS = ['side', 'front', 'back'];
const FOE_STATES = ['stand', 'walk', 'attack1', 'hurt', 'ko'];
// Foes are generated facing left so the renderer can pick side vs. mirror with
// a plain `flip = facing.x < 0` for every state.
const FOE_DIRS = ['side', 'front'];

function poseFor(state, dirName, frame) {
  const p = POSES[state][frame % 4] ?? POSES.stand[0];
  return { ...p, state, dir: dirName };
}

/* ---------------------------------------------------------------- sheet build */

function renderSheet(file, cols, rows, cellW, cellH, fn) {
  const s = surface(cols * cellW, rows * cellH);
  let cell = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cellSurface = subSurface(s, c * cellW, r * cellH, cellW, cellH);
      const mirrored = fn(cellSurface, 0, 0, cell++, c, r) === 'mirror';
      if (mirrored) mirrorCell(s, c * cellW, r * cellH, cellW, cellH, s.w);
      outlineCell(s, c * cellW, r * cellH, cellW, cellH, OUTLINE, SOLID_ALPHA);
      fillEnclosedHoles(s, c * cellW, r * cellH, cellW, cellH, OUTLINE, SOLID_ALPHA);
    }
  }
  fs.writeFileSync(path.join(OUT, file), encodePNG(s));
  console.log(`  ${file}  ${cols * cellW}x${rows * cellH}`);
}

const manifest = { spriteSize: [32, 64], sheets: {} };

// --- hero
{
  const CW = 32, CH = 64;
  const cols = HERO_DIRS.length * 4;
  const rows = HERO_STATES.length;
  for (const [name, pal] of Object.entries(HERO)) {
    renderSheet(`hero_${name}.png`, cols, rows, CW, CH, (s, ox, oy, cell, c, r) => {
      const dirName = HERO_DIRS[Math.floor(c / 4)];
      const frame = c % 4;
      const state = HERO_STATES[r];
      drawFitted(s, CW, CH, pal, poseFor(state, dirName, frame));
    });
    manifest.sheets[`hero_${name}`] = {
      file: `hero_${name}.png`, cell: [CW, CH], cols, rows,
      states: HERO_STATES, dirs: HERO_DIRS, frames: 4,
    };
  }
}

// --- enemies
{
  const CW = 32, CH = 64;
  const cols = FOE_DIRS.length * 4;
  const rows = FOE_STATES.length;
  for (const [name, pal] of Object.entries(FOE)) {
    if (name === 'boss') continue;
    const bulk = name === 'brute' ? 1.3 : 1;
    const sc = name === 'brute' ? 1.08 : 1;
    renderSheet(`foe_${name}.png`, cols, rows, CW, CH, (s, ox, oy, cell, c, r) => {
      const dirName = FOE_DIRS[Math.floor(c / 4)];
      const frame = c % 4;
      const pose = poseFor(FOE_STATES[r], dirName, frame);
      drawFitted(s, CW, CH, pal, pose, { bulk, scale: sc });
      return dirName === 'side' ? 'mirror' : null;
    });
    manifest.sheets[`foe_${name}`] = {
      file: `foe_${name}.png`, cell: [CW, CH], cols, rows,
      states: FOE_STATES, dirs: FOE_DIRS, frames: 4,
    };
  }
}

// --- boss (larger cell so the silhouette reads bigger on screen)
{
  const CW = 48, CH = 80;
  const cols = FOE_DIRS.length * 4;
  const rows = FOE_STATES.length;
  renderSheet('boss_frostreign.png', cols, rows, CW, CH, (s, ox, oy, cell, c, r) => {
    const dirName = FOE_DIRS[Math.floor(c / 4)];
    const frame = c % 4;
    const pose = poseFor(FOE_STATES[r], dirName, frame);
    drawFitted(s, CW, CH, FOE.boss, pose, { bulk: 1.15, scale: 1.32 });
    return dirName === 'side' ? 'mirror' : null;
  });
  manifest.sheets.boss_frostreign = {
    file: 'boss_frostreign.png', cell: [CW, CH], cols, rows,
    states: FOE_STATES, dirs: FOE_DIRS, frames: 4,
  };
}

/* ---------------------------------------------------------------------- tiles */

const TILE = 16;
const tiles = [];
function tile(name, solid, draw) { tiles.push({ name, solid, draw }); }

const T = {
  grass: [86, 152, 78], grassDark: [64, 122, 62], grassHi: [116, 182, 96],
  dirt: [150, 116, 78], dirtDark: [118, 90, 60],
  sand: [226, 204, 148], sandDark: [198, 174, 120],
  stone: [122, 122, 134], stoneDark: [88, 88, 100], stoneHi: [154, 154, 166],
  water: [62, 118, 190], waterHi: [110, 168, 228],
  tree: [46, 100, 54], treeHi: [70, 132, 66], trunk: [92, 64, 42],
  roof: [186, 74, 62], roofDark: [148, 52, 44],
  wall: [206, 190, 158], wallDark: [172, 154, 124],
  window: [86, 148, 196],
  rock: [96, 92, 106],
  lava: [226, 86, 40],
  pad: [120, 220, 220],
};

const rng = (seed) => { let s = seed; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };

tile('grass', false, (s, x, y, seed) => {
  s.rect(x, y, TILE, TILE, T.grass);
  const r = rng(seed);
  for (let i = 0; i < 14; i++) {
    const px = x + Math.floor(r() * TILE), py = y + Math.floor(r() * TILE);
    s.px(px, py, r() > 0.6 ? T.grassHi : T.grassDark);
  }
});
tile('grass_tall', false, (s, x, y, seed) => {
  s.rect(x, y, TILE, TILE, T.grassDark);
  const r = rng(seed);
  for (let i = 0; i < 26; i++) {
    const px = x + Math.floor(r() * TILE), py = y + Math.floor(r() * TILE);
    s.px(px, py, r() > 0.5 ? T.grassHi : T.grass);
  }
});
tile('path', false, (s, x, y, seed) => {
  s.rect(x, y, TILE, TILE, T.dirt);
  const r = rng(seed);
  for (let i = 0; i < 16; i++) s.px(x + Math.floor(r() * TILE), y + Math.floor(r() * TILE), T.dirtDark);
});
tile('sand', false, (s, x, y, seed) => {
  s.rect(x, y, TILE, TILE, T.sand);
  const r = rng(seed);
  for (let i = 0; i < 12; i++) s.px(x + Math.floor(r() * TILE), y + Math.floor(r() * TILE), T.sandDark);
});
tile('stone', false, (s, x, y) => {
  s.rect(x, y, TILE, TILE, T.stone);
  s.rect(x, y, TILE, 1, T.stoneHi);
  s.rect(x, y + 7, TILE, 1, T.stoneDark);
  s.rect(x + 7, y, 1, 7, T.stoneDark);
  s.rect(x + 3, y + 8, 1, 8, T.stoneDark);
  s.rect(x + 12, y + 8, 1, 8, T.stoneDark);
});
tile('water', true, (s, x, y, seed) => {
  s.rect(x, y, TILE, TILE, T.water);
  const r = rng(seed);
  for (let i = 0; i < 5; i++) {
    const py = y + Math.floor(r() * TILE);
    s.rect(x + Math.floor(r() * 10), py, 5, 1, T.waterHi);
  }
});
['water_a', 'water_b'].forEach((n, k) => {
  tile(n, true, (s, x, y, seed) => {
    s.rect(x, y, TILE, TILE, T.water);
    const r = rng(seed + k * 7);
    for (let i = 0; i < 6; i++) {
      const py = y + Math.floor(r() * TILE);
      s.rect(x + Math.floor(r() * 8) + k * 3, py, 6, 1, T.waterHi);
    }
  });
});
tile('rock', true, (s, x, y) => {
  s.rect(x, y, TILE, TILE, T.grass);
  s.ellipse(x + 8, y + 9, 7, 7, T.rock);
  s.ellipse(x + 6, y + 6, 3, 3, [132, 128, 142]);
  s.ellipse(x + 8, y + 12, 7, 3, [70, 66, 80, 120]);
});
tile('tree', true, (s, x, y) => {
  s.rect(x, y, TILE, TILE, T.grass);
  s.rect(x + 6, y + 9, 4, 7, T.trunk);
  s.ellipse(x + 8, y + 8, 8, 7, T.tree);
  s.ellipse(x + 6, y + 5, 5, 4, T.treeHi);
});
tile('wall', true, (s, x, y) => {
  s.rect(x, y, TILE, TILE, T.wall);
  for (let r = 0; r < 4; r++) {
    s.rect(x, y + r * 4 + 3, TILE, 1, T.wallDark);
    s.rect(x + (r % 2 ? 3 : 11), y + r * 4, 1, 3, T.wallDark);
  }
});
tile('roof', true, (s, x, y) => {
  s.rect(x, y, TILE, TILE, T.roof);
  for (let r = 0; r < 4; r++) s.rect(x, y + r * 4 + 3, TILE, 1, T.roofDark);
  s.rect(x, y, TILE, 1, [214, 108, 92]);
});
tile('window', true, (s, x, y) => {
  s.rect(x, y, TILE, TILE, T.wall);
  s.rect(x + 3, y + 3, 10, 9, [40, 40, 56]);
  s.rect(x + 4, y + 4, 8, 7, T.window);
  s.rect(x + 7, y + 4, 1, 7, [40, 40, 56]);
  s.rect(x + 4, y + 7, 8, 1, [40, 40, 56]);
});
tile('flower', false, (s, x, y) => {
  s.rect(x, y, TILE, TILE, T.grass);
  s.rect(x + 5, y + 8, 1, 4, T.grassDark);
  s.rect(x + 4, y + 6, 3, 3, [240, 220, 120]);
  s.rect(x + 11, y + 10, 1, 3, T.grassDark);
  s.rect(x + 10, y + 8, 3, 3, [236, 140, 170]);
});
tile('pad', false, (s, x, y) => {
  s.rect(x, y, TILE, TILE, T.stone);
  s.ellipse(x + 8, y + 8, 6, 6, [40, 56, 72]);
  s.ellipse(x + 8, y + 8, 4, 4, T.pad);
  s.ellipse(x + 8, y + 8, 2, 2, [220, 255, 255]);
});
tile('lava', true, (s, x, y, seed) => {
  s.rect(x, y, TILE, TILE, T.lava);
  const r = rng(seed);
  for (let i = 0; i < 8; i++) s.px(x + Math.floor(r() * TILE), y + Math.floor(r() * TILE), [255, 190, 90]);
});

{
  const COLS = 8;
  const rows = Math.ceil(tiles.length / COLS);
  renderSheet('tiles.png', COLS, rows, TILE, TILE, (s, ox, oy, idx) => {
    const t = tiles[idx];
    if (t) t.draw(s, ox, oy, 1000 + idx * 977);
  });
  manifest.tiles = { file: 'tiles.png', cell: [TILE, TILE], cols: COLS, rows,
    index: Object.fromEntries(tiles.map((t, i) => [t.name, { i, solid: t.solid }])) };
}

/* ------------------------------------------------------------------------- fx */

const fx = [];
const addFx = (name, w, h, frames, draw) => fx.push({ name, w, h, frames, draw });

addFx('kiblast', 16, 16, 4, (s, f) => {
  const c = [255, 232, 150], c2 = [255, 168, 60], c3 = [255, 250, 220];
  const r = 3 + f * 0.6;
  s.ellipse(8, 8, r + 2, r + 2, [...c2, 160]);
  s.ellipse(8, 8, r, r * 0.9, c);
  s.ellipse(7, 7, r * 0.55, r * 0.5, c3);
  s.rect(0, 7, 4 + f, 2, [...c2, 90]);
});

addFx('explosion', 32, 32, 6, (s, f) => {
  const t = f / 5;
  const r = 4 + t * 12;
  const a = Math.round(230 * (1 - t * 0.55));
  s.ellipse(16, 16, r * 1.05, r, [...[255, 128, 50], a]);
  s.ellipse(16, 16, r * 0.62, r * 0.6, [...[255, 218, 120], a]);
  s.ellipse(16, 16, r * 0.3, r * 0.28, [...[255, 255, 230], a]);
  for (let i = 0; i < 8; i++) {
    const ang = i * 45 + f * 8;
    const d = r * (0.9 + (i % 3) * 0.18);
    s.ellipse(16 + Math.cos(dir(ang)) * d, 16 + Math.sin(dir(ang)) * d,
      2.4 * (1 - t * 0.4), 2.4 * (1 - t * 0.4), [...[255, 180, 90], Math.round(a * 0.7)]);
  }
});

addFx('hitspark', 16, 16, 4, (s, f) => {
  const r = 6 - f * 0.8;
  s.ellipse(8, 8, r, r * 0.7, [...[255, 255, 230], 220 - f * 40]);
  for (let i = 0; i < 6; i++) {
    const ang = i * 60 + f * 12;
    const len = 7 - f;
    s.capsule(8, 8, 8 + Math.cos(dir(ang)) * len, 8 + Math.sin(dir(ang)) * len * 0.7,
      1.4, [...[255, 226, 140], Math.max(0, 200 - f * 45)]);
  }
});

addFx('aura', 32, 64, 4, (s, f) => {
  const pal = [150, 226, 255];
  for (let i = 0; i < 16; i++) {
    const t = i / 16;
    const px = 16 + Math.sin(i * 2.1 + f * 1.6) * (7 + (i % 3));
    const py = 58 - t * 50;
    const a = 120 + 60 * Math.sin(i + f);
    s.capsule(px, py, px + Math.sin(i * 3 + f) * 3, py - 8, 2.2, [...pal, Math.max(0, Math.round(a))]);
  }
});

addFx('dust', 16, 16, 4, (s, f) => {
  for (let i = 0; i < 5; i++) {
    const px = 8 + (i - 2) * (2 + f);
    s.ellipse(px, 12 - f * 1.2, 2 + f * 0.7, 1.6 + f * 0.5,
      [...[220, 210, 190], Math.max(0, 180 - f * 45)]);
  }
});

addFx('heal', 32, 32, 6, (s, f) => {
  for (let i = 0; i < 8; i++) {
    const ang = i * 45 + f * 20;
    const d = 4 + f * 2.2;
    s.capsule(16 + Math.cos(dir(ang)) * d, 16 + Math.sin(dir(ang)) * d,
      16 + Math.cos(dir(ang)) * (d + 3), 16 + Math.sin(dir(ang)) * (d + 3), 1.3,
      [...[150, 255, 200], Math.max(0, 220 - f * 30)]);
  }
});

{
  // fx live on one row-band grid: pack each fx into its own horizontal strip of
  // the same height band so lookups stay simple.
  const band = 64;
  const total = fx.reduce((a, f) => a + f.frames * f.w + 8, 0);
  const s = surface(total, band);
  const idx = {};
  let x = 0;
  for (const f of fx) {
    idx[f.name] = { x, y: 0, w: f.w, h: f.h, frames: f.frames };
    for (let i = 0; i < f.frames; i++) {
      f.draw({ ...s, px: (px, py, c) => s.px(px + x + i * f.w, py, c),
        rect: (px, py, w, h, c) => s.rect(px + x + i * f.w, py, w, h, c),
        ellipse: (cx, cy, rx, ry, c) => s.ellipse(cx + x + i * f.w, cy, rx, ry, c),
        capsule: (x0, y0, x1, y1, r, c) => s.capsule(x0 + x + i * f.w, y0, x1 + x + i * f.w, y1, r, c),
      }, i);
    }
    x += f.frames * f.w + 8;
  }
  fs.writeFileSync(path.join(OUT, 'fx.png'), encodePNG(s));
  console.log(`  fx.png  ${total}x${band}`);
  manifest.fx = { file: 'fx.png', index: idx };
}

/* ------------------------------------------------------------------------- ui */

{
  const W = 384, H = 128;
  const s = surface(W, H);
  const BODY = [26, 44, 84, 255], BODY_HI = [48, 74, 124, 255], EDGE = [214, 232, 255, 255];
  const EDGE2 = [96, 140, 200, 255], INK = [10, 14, 30, 255];

  // 16x16 nine-slice: 6px corners, 4px stretchable middle band
  function nineSlice(x, y, body, hi, border, ink) {
    const N = 16, r = 6;
    s.rect(x + 2, y, N - 4, N, ink);
    s.rect(x, y + 2, N, N - 4, ink);
    s.rect(x + r, y + 1, N - r * 2, N - 2, border);
    s.rect(x + 1, y + r, N - 2, N - r * 2, border);
    s.rect(x + 4, y + 2, N - 8, N - 4, ink);
    s.rect(x + 2, y + 4, N - 4, N - 8, ink);
    s.rect(x + r, y + 3, N - r * 2, N - 6, hi);
    s.rect(x + 3, y + r, N - 6, N - r * 2, hi);
    s.rect(x + r, y + 4, N - r * 2, N - 8, body);
    s.rect(x + 4, y + r, N - 8, N - r * 2, body);
    s.rect(x + 4, y + 2, N - 8, 1, [hi[0], hi[1], hi[2], 90]);
  }

  nineSlice(0, 0, BODY, BODY_HI, EDGE, INK);
  nineSlice(20, 0, [14, 20, 38, 255], [28, 40, 70, 255], EDGE2, [4, 6, 14, 255]);
  nineSlice(40, 0, [236, 244, 255, 255], [255, 255, 255, 255], [120, 170, 220, 255], [30, 44, 70, 255]);
  nineSlice(60, 0, [214, 50, 62, 255], [246, 96, 104, 255], [255, 214, 214, 255], [60, 10, 18, 255]);

  const bar = (x, y, bg, fill) => {
    s.rect(x, y, 64, 10, [6, 9, 18, 255]);
    s.rect(x + 1, y + 1, 62, 8, bg);
    s.rect(x + 1, y + 2, 62, 6, fill);
    s.rect(x + 1, y + 2, 62, 2, [255, 255, 255, 80]);
    s.rect(x + 1, y + 6, 62, 2, [0, 0, 0, 70]);
  };
  bar(0, 24, [58, 18, 24, 255], [226, 66, 80, 255]);
  bar(0, 38, [16, 38, 60, 255], [92, 186, 246, 255]);
  bar(0, 52, [50, 44, 18, 255], [240, 200, 76, 255]);
  bar(0, 66, [38, 38, 46, 255], [184, 184, 200, 255]);

  for (let i = 0; i < 5; i++) s.rect(72 + i, 24 + i, 1, 10 - i * 2, [255, 255, 255, 255]);

  s.rect(84, 24, 40, 40, [10, 14, 30, 255]);
  s.rect(85, 25, 38, 38, [64, 96, 148, 255]);
  s.rect(86, 26, 36, 36, [18, 26, 46, 255]);
  for (const c of [[84, 24], [121, 24], [84, 61], [121, 61]]) s.rect(c[0], c[1], 3, 3, EDGE);

  s.rect(128, 24, 6, 3, [255, 255, 255, 255]);
  s.rect(129, 27, 4, 2, [255, 255, 255, 255]);
  s.rect(130, 29, 2, 1, [255, 255, 255, 255]);

  const ix = (i) => 4 + i * 18;
  const icon = (i, draw) => draw(ix(i), 84);
  icon(0, (x, y) => {
    s.ellipse(x + 5, y + 5, 5, 5, [228, 72, 86]); s.ellipse(x + 10, y + 5, 5, 5, [228, 72, 86]);
    for (let i = 0; i < 6; i++) s.rect(x + 1 + i, y + 9 + i, 12 - i * 2, 1, [228, 72, 86]);
    s.ellipse(x + 5, y + 4, 2, 2, [255, 158, 168]);
  });
  icon(1, (x, y) => {
    s.ellipse(x + 7, y + 8, 5, 6, [92, 186, 246]); s.rect(x + 5, y + 1, 3, 5, [92, 186, 246]);
    s.ellipse(x + 6, y + 6, 2, 2.6, [190, 232, 255]);
  });
  icon(2, (x, y) => {
    s.rect(x + 2, y + 4, 9, 8, [242, 194, 122]); s.rect(x + 2, y + 4, 9, 2, [255, 226, 176]);
    s.rect(x + 1, y + 6, 2, 5, [212, 156, 96]); s.rect(x + 5, y + 12, 5, 2, [212, 156, 96]);
  });
  icon(3, (x, y) => {
    s.rect(x + 2, y + 1, 10, 9, [148, 158, 200]); s.rect(x + 5, y + 10, 4, 4, [148, 158, 200]);
    s.rect(x + 4, y + 2, 6, 6, [196, 208, 240]);
  });
  icon(4, (x, y) => {
    s.rect(x + 2, y + 2, 4, 8, [184, 124, 82]); s.rect(x + 2, y + 9, 10, 4, [184, 124, 82]);
    s.rect(x + 3, y + 3, 2, 5, [230, 174, 122]);
  });
  icon(5, (x, y) => {
    s.ellipse(x + 7, y + 7, 5, 6, [110, 196, 110]); s.ellipse(x + 6, y + 5, 2.4, 2.4, [184, 240, 168]);
    s.capsule(x + 7, y + 1, x + 8, y, 1, [80, 60, 40]);
  });

  fs.writeFileSync(path.join(OUT, 'ui.png'), encodePNG(s));
  console.log('  ui.png  ' + W + 'x' + H);

  manifest.ui = {
    file: 'ui.png',
    panels: {
      panel: [0, 0, 16, 16], dim: [20, 0, 16, 16],
      light: [40, 0, 16, 16], danger: [60, 0, 16, 16],
    },
    corner: 6,
    bars: { hp: [0, 24], ki: [0, 38], xp: [0, 52], neutral: [0, 66], size: [64, 10] },
    arrow: [72, 24, 6, 10],
    portrait: [84, 24, 40, 40],
    caret: [128, 24, 6, 7],
    icons: {
      hp: [4, 84, 14, 14], ki: [22, 84, 14, 14], atk: [40, 84, 14, 14],
      def: [58, 84, 14, 14], spd: [76, 84, 14, 14], senzu: [94, 84, 14, 14],
    },
  };
}

/* ----------------------------------------------------------------------- font */

{
  // 16 cols x 6 rows of 8x8 cells, ASCII 32..127, white ink so it can be
  // tinted at load time with a single source-in pass.
  const CW = 8, CH = 8, COLS = 16;
  const CHARS = Array.from({ length: 96 }, (_, i) => String.fromCharCode(32 + i));
  const rows = Math.ceil(CHARS.length / COLS);
  const s = surface(COLS * CW, rows * CH);
  CHARS.forEach((ch, i) => {
    const g = GLYPHS[ch] || (ch === ch.toLowerCase() ? GLYPHS[ch.toUpperCase()] : null);
    if (!g) return;
    const ox = (i % COLS) * CW, oy = Math.floor(i / COLS) * CH;
    g.split('|').forEach((row, ry) => {
      for (let rx = 0; rx < 5; rx++) if (row[rx] === '1') s.px(ox + 1 + rx, oy + 0.5 + ry, [255, 255, 255, 255]);
    });
  });
  fs.writeFileSync(path.join(OUT, 'font.png'), encodePNG(s));
  console.log(`  font.png  ${COLS * CW}x${rows * CH}`);
  manifest.font = {
    file: 'font.png', charW: CW, charH: CH, cols: COLS, first: 32, count: CHARS.length,
    glyph: [5, 7], advance: 6, lineHeight: 9,
  };
}

fs.writeFileSync(path.join(OUT, 'assets.json'), JSON.stringify(manifest, null, 2));
console.log('  assets.json');
console.log('assets written to', OUT);
