// Minimal RGBA PNG encoder + pixel surface primitives. No dependencies.
import zlib from 'node:zlib';

const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])));
  return Buffer.concat([len, t, data, crc]);
}

/** @param {{w:number,h:number,data:Uint8Array}} s */
export function encodePNG(s) {
  const raw = Buffer.alloc((s.w * 4 + 1) * s.h);
  for (let y = 0; y < s.h; y++) {
    raw[y * (s.w * 4 + 1)] = 0; // filter: none
    Buffer.from(s.data.buffer, s.data.byteOffset + y * s.w * 4, s.w * 4)
      .copy(raw, y * (s.w * 4 + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(s.w, 0);
  ihdr.writeUInt32BE(s.h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** @param {number} w @param {number} h */
export function surface(w, h) {
  const data = new Uint8Array(w * h * 4);
  const s = {
    w, h, data,
    /** @param {number} x @param {number} y @param {number[]} c */
    px(x, y, c) {
      x = Math.round(x); y = Math.round(y);
      if (x < 0 || y < 0 || x >= w || y >= h) return;
      const i = (y * w + x) * 4;
      const a = c.length > 3 ? c[3] : 255;
      if (a === 0) return;
      if (a === 255) { data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2]; data[i + 3] = 255; return; }
      const k = a / 255;
      data[i] = Math.round(data[i] * (1 - k) + c[0] * k);
      data[i + 1] = Math.round(data[i + 1] * (1 - k) + c[1] * k);
      data[i + 2] = Math.round(data[i + 2] * (1 - k) + c[2] * k);
      data[i + 3] = Math.max(data[i + 3], a);
    },
    /** @param {number} x @param {number} y @param {number} ww @param {number} hh @param {number[]} c */
    rect(x, y, ww, hh, c) {
      for (let j = 0; j < hh; j++) for (let i = 0; i < ww; i++) s.px(x + i, y + j, c);
    },
    /** Filled ellipse. @param {number[]} c */
    ellipse(cx, cy, rx, ry, c) {
      if (rx <= 0 || ry <= 0) return;
      for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
        const dy = (y + 0.5 - cy) / ry;
        if (Math.abs(dy) > 1) continue;
        const dx = rx * Math.sqrt(1 - dy * dy);
        for (let x = Math.floor(cx - dx); x <= Math.ceil(cx + dx); x++) {
          const ddx = (x + 0.5 - cx) / rx;
          if (ddx * ddx + dy * dy <= 1) s.px(x, y, c);
        }
      }
    },
    /** Filled capsule (thick line). @param {number[]} c */
    capsule(x0, y0, x1, y1, r, c) {
      const minx = Math.floor(Math.min(x0, x1) - r - 1), maxx = Math.ceil(Math.max(x0, x1) + r + 1);
      const miny = Math.floor(Math.min(y0, y1) - r - 1), maxy = Math.ceil(Math.max(y0, y1) + r + 1);
      const dx = x1 - x0, dy = y1 - y0;
      const len2 = dx * dx + dy * dy || 1;
      for (let y = miny; y <= maxy; y++) {
        for (let x = minx; x <= maxx; x++) {
          const pxx = x + 0.5 - x0, pyy = y + 0.5 - y0;
          let t = (pxx * dx + pyy * dy) / len2;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          const ex = pxx - dx * t, ey = pyy - dy * t;
          if (ex * ex + ey * ey <= r * r) s.px(x, y, c);
        }
      }
    },
  };
  return s;
}

/** A surface view whose origin is shifted by (ox, oy). Same API as surface(). */
export function subSurface(s, ox, oy) {
  return {
    w: s.w - ox, h: s.h - oy, data: s.data,
    px: (x, y, c) => s.px(x + ox, y + oy, c),
    rect: (x, y, w, h, c) => s.rect(x + ox, y + oy, w, h, c),
    ellipse: (cx, cy, rx, ry, c) => s.ellipse(cx + ox, cy + oy, rx, ry, c),
    capsule: (x0, y0, x1, y1, r, c) => s.capsule(x0 + ox, y0 + oy, x1 + ox, y1 + oy, r, c),
  };
}


/**
 * Stamp a 1px dark outline around the union silhouette inside a cell.
 * This is how GBA-era sprites read cleanly: one outline around the whole body,
 * not one per limb.
 *  - mask   = pixels with alpha >= threshold (solid body, not glow/aura)
 *  - outline = transparent pixels (alpha 0) touching the mask
 */
export function outlineCell(s, ox, oy, w, h, color, threshold = 150) {
  const solid = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const px = ox + x, py = oy + y;
      if (px < 0 || py < 0 || px >= s.w || py >= s.h) continue;
      if (s.data[(py * s.w + px) * 4 + 3] >= threshold) solid[y * w + x] = 1;
    }
  }
  const write = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (solid[y * w + x]) continue;
      const px = ox + x, py = oy + y;
      if (px < 0 || py < 0 || px >= s.w || py >= s.h) continue;
      if (s.data[(py * s.w + px) * 4 + 3] !== 0) continue; // leave glow alone
      let touch = false;
      for (let dy = -1; dy <= 1 && !touch; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          if (solid[ny * w + nx]) { touch = true; break; }
        }
      }
      if (touch) write.push(px, py);
    }
  }
  for (let i = 0; i < write.length; i += 2) {
    const j = (write[i + 1] * s.w + write[i]) * 4;
    s.data[j] = color[0]; s.data[j + 1] = color[1]; s.data[j + 2] = color[2]; s.data[j + 3] = 255;
  }
}


/** Mirror a cell horizontally, in place. */
export function mirrorCell(s, ox, oy, w, h) {
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < Math.floor(w / 2); x++) {
      const ax = ox + x, bx = ox + w - 1 - x, py = oy + y;
      const ia = (py * s.w + ax) * 4, ib = (py * s.w + bx) * 4;
      for (let k = 0; k < 4; k++) {
        const t = s.data[ia + k];
        s.data[ia + k] = s.data[ib + k];
        s.data[ib + k] = t;
      }
    }
  }
}
