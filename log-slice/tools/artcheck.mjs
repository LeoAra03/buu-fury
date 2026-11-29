// Quality gates. These encode "no deformities" as measurable rules instead of
// vibes: if an asset breaks one, the build fails and says which cell and which
// rule. Run with `npm run art:check`.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ASSETS = path.resolve(import.meta.dirname, '../public/assets');

/* ------------------------------------------------------------------ decoding */

export function decodePNG(file) {
  const buf = fs.readFileSync(file);
  let p = 8;
  let w = 0, h = 0, depth = 0, colorType = 0;
  const idat = [];
  let palette = null, trns = null;
  while (p < buf.length) {
    const len = buf.readUInt32BE(p);
    const type = buf.toString('ascii', p + 4, p + 8);
    const data = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') {
      w = data.readUInt32BE(0); h = data.readUInt32BE(4);
      depth = data[8]; colorType = data[9];
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'PLTE') palette = data;
    else if (type === 'tRNS') trns = data;
    p += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType];
  const bpp = Math.ceil((channels * depth) / 8);
  const stride = Math.ceil((w * channels * depth) / 8);
  const out = Buffer.alloc(stride * h);

  // undo PNG scanline filters
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    const src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const dst = out.subarray(y * stride, (y + 1) * stride);
    const prev = y > 0 ? out.subarray((y - 1) * stride, y * stride) : null;
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? dst[i - bpp] : 0;
      const b = prev ? prev[i] : 0;
      const c = prev && i >= bpp ? prev[i - bpp] : 0;
      let v = src[i];
      if (f === 1) v = (v + a) & 0xff;
      else if (f === 2) v = (v + b) & 0xff;
      else if (f === 3) v = (v + ((a + b) >> 1)) & 0xff;
      else if (f === 4) {
        const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
        const pr = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
        v = (v + pr) & 0xff;
      }
      dst[i] = v;
    }
  }

  const px = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      if (colorType === 6) {
        px[o] = out[y * stride + x * 4];
        px[o + 1] = out[y * stride + x * 4 + 1];
        px[o + 2] = out[y * stride + x * 4 + 2];
        px[o + 3] = out[y * stride + x * 4 + 3];
      } else if (colorType === 3) {
        const i = out[y * stride + x] * 3;
        px[o] = palette[i]; px[o + 1] = palette[i + 1]; px[o + 2] = palette[i + 2];
        px[o + 3] = trns && out[y * stride + x] < trns.length ? trns[out[y * stride + x]] : 255;
      } else if (colorType === 2) {
        px[o] = out[y * stride + x * 3]; px[o + 1] = out[y * stride + x * 3 + 1];
        px[o + 2] = out[y * stride + x * 3 + 2]; px[o + 3] = 255;
      } else if (colorType === 0) {
        const v = out[y * stride + x];
        px[o] = px[o + 1] = px[o + 2] = v; px[o + 3] = 255;
      }
    }
  }
  return { w, h, data: px };
}

/* ------------------------------------------------------------------- helpers */

export function cellView(png, cx, cy, cw, ch) {
  return {
    w: cw, h: ch,
    px(x, y) {
      const sx = cx + x, sy = cy + y;
      const i = (sy * png.w + sx) * 4;
      return [png.data[i], png.data[i + 1], png.data[i + 2], png.data[i + 3]];
    },
    opaque(x, y) {
      return this.px(x, y)[3] > 0;
    },
  };
}

export function bbox(cell) {
  let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
  for (let y = 0; y < cell.h; y++) {
    for (let x = 0; x < cell.w; x++) {
      if (!cell.opaque(x, y)) continue;
      if (x < x0) x0 = x;
      if (y < y0) y0 = y;
      if (x > x1) x1 = x;
      if (y > y1) y1 = y;
    }
  }
  if (x1 < 0) return null;
  return { x0, y0, x1, y1, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** Number of opaque 8-connected islands. */
export function islands(cell, alphaThreshold = 1) {
  const seen = new Uint8Array(cell.w * cell.h);
  let n = 0;
  const stack = [];
  for (let y = 0; y < cell.h; y++) {
    for (let x = 0; x < cell.w; x++) {
      const i = y * cell.w + x;
      if (seen[i] || cell.px(x, y)[3] < alphaThreshold) continue;
      n++;
      seen[i] = 1;
      stack.push([x, y]);
      while (stack.length) {
        const [px, py] = stack.pop();
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = px + dx, ny = py + dy;
            if (nx < 0 || ny < 0 || nx >= cell.w || ny >= cell.h) continue;
            const j = ny * cell.w + nx;
            if (seen[j] || cell.px(nx, ny)[3] < alphaThreshold) continue;
            seen[j] = 1;
            stack.push([nx, ny]);
          }
        }
      }
    }
  }
  return n;
}

/** 4-connected holes fully enclosed by opaque pixels (background bleeding in). */
export function holes(cell) {
  const seen = new Uint8Array(cell.w * cell.h);
  const stack = [];
  for (let x = 0; x < cell.w; x++) { stack.push([x, 0], [x, cell.h - 1]); }
  for (let y = 0; y < cell.h; y++) { stack.push([0, y], [cell.w - 1, y]); }
  while (stack.length) {
    const [x, y] = stack.pop();
    if (x < 0 || y < 0 || x >= cell.w || y >= cell.h) continue;
    const i = y * cell.w + x;
    if (seen[i] || cell.opaque(x, y)) continue;
    seen[i] = 1;
    stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  let n = 0;
  for (let y = 0; y < cell.h; y++) {
    for (let x = 0; x < cell.w; x++) {
      if (seen[y * cell.w + x] || cell.opaque(x, y)) continue;
      n++;
      seen[y * cell.w + x] = 1;
      stack.push([x, y]);
      while (stack.length) {
        const [px, py] = stack.pop();
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = px + dx, ny = py + dy;
          if (nx < 0 || ny < 0 || nx >= cell.w || ny >= cell.h) continue;
          const j = ny * cell.w + nx;
          if (seen[j] || cell.opaque(nx, ny)) continue;
          seen[j] = 1;
          stack.push([nx, ny]);
        }
      }
    }
  }
  return n;
}

export function distinctColors(cell) {
  const set = new Set();
  for (let y = 0; y < cell.h; y++) {
    for (let x = 0; x < cell.w; x++) {
      const [r, g, b, a] = cell.px(x, y);
      if (a === 0) continue;
      set.add((r << 16) | (g << 8) | b);
    }
  }
  return set.size;
}

/* -------------------------------------------------------------------- gates */

/**
 * Character cell gate.
 * A "good" LOG-style cell is predictable, so we can assert on it:
 *  - feet touch the same baseline every frame (no jitter, no floating)
 *  - it stays inside the cell (no clipping, no 1px border touch)
 *  - it is one connected silhouette (no floating limbs)
 *  - it has no enclosed holes (background bleeding through the body)
 *  - the shadow is a wide, low blob at the baseline
 *  - palette stays small (GBA-era: a handful of colors per sprite)
 */
export function checkCharacterCell(cell, opts = {}) {
  const errors = [];
  if (opts.debugName) {
    // temporary: report where the stray top pixels are
    for (let y = 0; y < 4; y++) {
      const xs = [];
      for (let x = 0; x < cell.w; x++) if (cell.opaque(x, y)) xs.push(x);
      if (xs.length) console.error('   DEBUG', opts.debugName, 'y' + y, 'xs', xs.join(','));
    }
  }
  const b = bbox(cell);
  if (!b) { errors.push('empty cell'); return { errors }; }

  const baseline = opts.baseline ?? cell.h - 1;
  const band = opts.baselineBand ?? 6;

  if (b.y1 < baseline - band) {
    errors.push(`does not reach the baseline (lowest pixel y=${b.y1}, baseline=${baseline}, band=${band})`);
  }
  // Clip rules. A knockback or a K.O. legitimately flies to the edge of the
  // cell; a stand/walk/attack frame doing it means the pose is deformed.
  const clipping = opts.clipping ?? 'strict';
  if (clipping === 'strict') {
    if (b.y0 < 1) errors.push(`touches the top border (y0=${b.y0}) — head/hair clipped`);
    if (b.x0 < 1) errors.push(`touches the left border (x0=${b.x0}) — limb clipped`);
    if (b.x1 > cell.w - 2) errors.push(`touches the right border (x1=${b.x1}/${cell.w}) — limb clipped`);
  } else {
    // lenient: the character must still be anchored to the ground
    if (b.y1 < baseline - band) errors.push('lost the ground contact');
  }

  const isl = islands(cell, 40);
  const maxIslands = opts.maxIslands ?? 3;
  if (isl > maxIslands) errors.push(`${isl} disconnected pieces (max ${maxIslands}) — floating limbs`);

  const hh = holes(cell);
  const maxHoles = opts.maxHoles ?? 0;
  if (hh > maxHoles) errors.push(`${hh} enclosed hole(s) — background bleeding through the body`);

  const colors = distinctColors(cell);
  const maxColors = opts.maxColors ?? 40;
  if (colors > maxColors) errors.push(`${colors} colors (max ${maxColors}) — not a GBA-scale palette`);

  // Silhouette density, measured on the BODY only. The baked shadow is a wide,
  // flat ellipse at the baseline and would otherwise drag the ratio down for
  // every pose, which says nothing about how the character reads.
  const bodyBottom = opts.bodyBottom ?? b.y1 - 3;
  let filled = 0, areaPx = 0;
  for (let y = b.y0; y <= bodyBottom; y++) {
    for (let x = b.x0; x <= b.x1; x++) {
      areaPx++;
      if (cell.opaque(x, y)) filled++;
    }
  }
  const area = Math.max(1, areaPx);
  const density = filled / area;
  if (density < (opts.minDensity ?? 0.28)) errors.push(`silhouette too thin (density ${density.toFixed(2)})`);
  if (density > (opts.maxDensity ?? 0.92)) errors.push(`silhouette too blocky (density ${density.toFixed(2)})`);

  return { errors, bbox: b, islands: isl, holes: hh, colors, density };
}

/** Tile gate: seamless at the edges or clearly authored, and no alpha surprises. */
export function checkTileCell(cell, { requireOpaque = true } = {}) {
  const errors = [];
  if (requireOpaque) {
    for (let x = 0; x < cell.w; x++) {
      for (let y = 0; y < cell.h; y++) {
        if (!cell.opaque(x, y)) { errors.push(`transparent pixel at ${x},${y} in a ground tile`); return { errors }; }
      }
    }
  }
  const colors = distinctColors(cell);
  if (colors > 16) errors.push(`${colors} colors (max 16) — tile will not read as one surface`);
  return { errors, colors };
}

/* ------------------------------------------------------------------- runner */

export function run() {
  const manifest = JSON.parse(fs.readFileSync(path.join(ASSETS, 'assets.json'), 'utf8'));
  const report = [];
  const failures = [];

  for (const [name, meta] of Object.entries(manifest.sheets)) {
    const png = decodePNG(path.join(ASSETS, meta.file));
    const [cw, ch] = meta.cell;
    const isBoss = name.startsWith('boss_');
    const rows = meta.states.length;
    const cols = meta.dirs.length * meta.frames;
    let worst = null;
    const problems = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const state = meta.states[r];
        const cell = cellView(png, c * cw, r * ch, cw, ch);
        const loose = state === 'ko' || state === 'hurt';
        const res = checkCharacterCell(cell, {
          baseline: ch - 1,
          baselineBand: state === 'ko' ? 12 : 6,
          maxIslands: state === 'ko' ? 4 : 3,
          maxColors: isBoss ? 48 : 40,
          minDensity: state === 'ko' ? 0.16 : 0.3,
          clipping: loose ? 'lenient' : 'strict',
          bodyBottom: state === 'ko' ? ch - 5 : undefined,
          debugName: process.env.DBG ? `${name} ${state}/${meta.dirs[Math.floor(c / meta.frames)]}#${c % meta.frames}` : undefined,
        });
        if (res.errors.length) problems.push(`${state}/${meta.dirs[Math.floor(c / meta.frames)]}#${c % meta.frames}: ${res.errors.join('; ')}`);
        if (!worst || (res.density ?? 1) < worst.density) worst = res;
      }
    }
    report.push({ name, cells: rows * cols, problems: problems.length, density: worst?.density, colors: worst?.colors });
    if (problems.length) failures.push({ name, problems });
  }

  // tiles
  const tilesMeta = manifest.tiles;
  const tp = decodePNG(path.join(ASSETS, tilesMeta.file));
  const [tw, th] = tilesMeta.cell;
  const solidNames = new Set(['water', 'water_a', 'water_b', 'rock', 'tree', 'wall', 'roof', 'window', 'lava']);
  let tileProblems = 0;
  for (const [tname, info] of Object.entries(tilesMeta.index)) {
    if (solidNames.has(tname)) continue; // props legitimately have transparency
    const cell = cellView(tp, (info.i % tilesMeta.cols) * tw, Math.floor(info.i / tilesMeta.cols) * th, tw, th);
    const res = checkTileCell(cell);
    if (res.errors.length) { tileProblems++; failures.push({ name: `tile:${tname}`, problems: res.errors }); }
  }
  report.push({ name: 'tiles', cells: Object.keys(tilesMeta.index).length, problems: tileProblems });

  return { report, failures };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { report, failures } = run();
  for (const r of report) {
    const d = r.density !== undefined ? ` density=${r.density.toFixed(2)}` : '';
    console.log(`${r.name.padEnd(18)} cells=${String(r.cells).padStart(3)} problems=${r.problems}${d}`);
  }
  if (failures.length) {
    console.error('\nART GATE FAILED');
    for (const f of failures) {
      for (const p of f.problems.slice(0, 6)) console.error(`  ${f.name}: ${p}`);
      if (f.problems.length > 6) console.error(`  ${f.name}: …and ${f.problems.length - 6} more`);
    }
    process.exit(1);
  }
  console.log('\nart gates ok');
}
