// Conversión PNG indexado -> tiles 4bpp/8bpp en formato GBA, y de vuelta.
//
// Buu's Fury no guarda "una imagen por sprite": guarda *piezas OAM* de 8bpp que el
// motor ensambla en 0x086B6BDC con la paleta de 0x05652C. Por eso no sirve exportar
// un PNG y meterlo tal cual: hay que respetar el índice de paleta, el tamaño de la
// pieza y el orden en que el motor la lee.
//
// Este módulo implementa el formato, no el juego: lee y escribe tiles, no extrae arte.

import zlib from 'node:zlib';

/* --------------------------------------------------------------- PNG indexed */

/**
 * Decodifica un PNG de 8 bits indexado (color type 3) o RGBA (type 6).
 * Devuelve { w, h, indices, palette, alpha }.
 *
 * `indices` es lo que importa para GBA: el índice de paleta, no el color. Si el
 * PNG es RGBA, se mapea cada color a un índice de la paleta dada (o se construye
 * una si no se pasa ninguna) y se avisa de colores que no estaban.
 */
export function decodePNG(buf) {
  let p = 8;
  let w = 0, h = 0, depth = 0, colorType = 0, interlace = 0;
  const idat = [];
  let plte = null, trns = null;
  while (p < buf.length) {
    const len = buf.readUInt32BE(p);
    const type = buf.toString('ascii', p + 4, p + 8);
    const data = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') {
      w = data.readUInt32BE(0); h = data.readUInt32BE(4);
      depth = data[8]; colorType = data[9]; interlace = data[12];
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'PLTE') plte = data;
    else if (type === 'tRNS') trns = data;
    p += 12 + len;
  }
  if (depth !== 8) throw new Error(`solo se admite 8 bits por canal (el PNG tiene ${depth})`);
  if (interlace) throw new Error('PNG entrelazado: expórtalo sin interlazado');

  const raw = zlib.inflateSync(Buffer.concat(idat));
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType];
  if (!channels) throw new Error(`tipo de color PNG ${colorType} no soportado`);
  const bpp = channels;
  const stride = w * channels;
  const out = Buffer.alloc(stride * h);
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

  if (colorType === 3) {
    if (!plte) throw new Error('PNG indexado sin paleta PLTE');
    const palette = [];
    for (let i = 0; i < plte.length / 3; i++) {
      palette.push([plte[i * 3], plte[i * 3 + 1], plte[i * 3 + 2], trns?.[i] ?? 255]);
    }
    const indices = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) indices[i] = out[i];
    return { w, h, indices, palette, alpha: true };
  }

  // RGBA / RGB / gris: reconstruir índice + paleta
  const colors = new Map();
  const indices = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const o = i * channels;
    const r = out[o], g = channels >= 3 ? out[o + 1] : out[o], bch = channels >= 3 ? out[o + 2] : out[o];
    const a = channels === 4 ? out[o + 3] : channels === 2 ? out[o + 1] : 255;
    const key = (r << 24) | (g << 16) | (bch << 8) | a;
    let idx = colors.get(key);
    if (idx === undefined) { idx = colors.size; colors.set(key, idx); }
    indices[i] = idx;
  }
  if (colors.size > 256) throw new Error(`${colors.size} colores: GBA admite 256 índices, reduce la paleta`);
  const palette = [...colors.keys()].map((k) => [(k >>> 24) & 255, (k >>> 16) & 255, (k >>> 8) & 255, k & 255]);
  return { w, h, indices, palette, alpha: true };
}

/* ------------------------------------------------------------- GBA 15-bit */

export const rgb888To555 = (r, g, b) => ((b >> 3) << 10) | ((g >> 3) << 5) | (r >> 3);
export const rgb555To888 = (v) => [
  ((v & 0x1f) << 3) | ((v & 0x1f) >> 2),
  (((v >> 5) & 0x1f) << 3) | (((v >> 5) & 0x1f) >> 2),
  (((v >> 10) & 0x1f) << 3) | (((v >> 10) & 0x1f) >> 2),
];

/**
 * Decodifica una paleta GBA de 256 entradas (512 bytes, BGR555 little endian).
 * El índice 0 se trata como transparente cuando `indexZeroIsTransparent`.
 */
export function decodePalette(bytes, indexZeroIsTransparent = true) {
  const out = [];
  for (let i = 0; i < bytes.length / 2; i++) {
    const v = bytes.readUInt16LE(i * 2);
    const [r, g, b] = rgb555To888(v);
    out.push([r, g, b, i === 0 && indexZeroIsTransparent ? 0 : 255]);
  }
  return out;
}

/**
 * Mapea una paleta RGB a los índices disponibles en la paleta del ROM.
 * Devuelve { map: Map<rgbKey, index>, missing: [...] }.
 *
 * Lo que NO hace: inventar colores. Si un color no está en la paleta del juego,
 * aparece en `missing` y el llamador decide (fallar, o avisar). Meter colores
 * nuevos es exactamente lo que produce "graphical errors" según la doc del
 * Sprite Swapper, y no lo vamos a hacer en silencio.
 */
/** Distancia Manhattan entre dos colores RGB. */
const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);

/**
 * Mapea una paleta a la del ROM por cercanía, con un umbral EXPLÍCITO.
 *
 * Igualdad exacta es lo ideal, pero un sprite dibujado a mano casi nunca cae justo
 * en los 15 bits del cartucho. Aceptar el color más cercano sin decirlo es cómo
 * aparecen los sprites "casi bien"; aceptarlo con un umbral y un reporte de la
 * distancia real es una decisión que se puede revisar.
 */
export function mapPaletteToRomNearest(srcPalette, romPalette, maxDistance = 40) {
  const map = new Map();
  const missing = [];
  const used = [];
  for (const [r, g, b, a] of srcPalette) {
    if (a === 0) { map.set('transparent', 0); continue; }
    let best = { d: Infinity, i: 0, c: null };
    romPalette.forEach((c, i) => {
      if (i === 0) return; // el índice 0 es transparente en GBA
      const d = dist(c, [r, g, b]);
      if (d < best.d) best = { d, i, c };
    });
    if (best.d > maxDistance) {
      missing.push({ color: [r, g, b], nearest: best.c?.slice(0, 3), distance: best.d });
      continue;
    }
    map.set((r << 16) | (g << 8) | b, best.i);
    used.push({ from: [r, g, b], to: best.i, color: best.c.slice(0, 3), distance: best.d });
  }
  return { map, missing, used };
}

export function mapPaletteToRom(srcPalette, romPalette) {
  const lookup = new Map();
  romPalette.forEach(([r, g, b], i) => {
    const k = (r << 16) | (g << 8) | b;
    if (!lookup.has(k)) lookup.set(k, i);
  });
  const map = new Map();
  const missing = [];
  for (const [r, g, b, a] of srcPalette) {
    if (a === 0) { map.set('transparent', 0); continue; }
    const k = (r << 16) | (g << 8) | b;
    const hit = lookup.get(k);
    if (hit === undefined) missing.push([r, g, b]);
    else map.set(k, hit);
  }
  return { map, missing };
}

/* ------------------------------------------------------------------- tiles */

/**
 * Convierte índices a tiles GBA de 8x8, en orden de fila (izq→der, arriba→abajo),
 * que es lo que espera el hardware dentro de cada tile.
 *
 * 4bpp: 32 bytes por tile, 2 píxeles por byte (el de la izquierda en el nibble bajo).
 * 8bpp: 64 bytes por tile, 1 píxel por byte.
 *
 * `dedupe` elimina tiles repetidos y devuelve un `tilemap` de índices, que es como
 * se empaqueta de verdad en un cartucho de GBA.
 */
export function indicesToTiles(indices, w, h, { bpp = 8, dedupe = true } = {}) {
  if (w % 8 || h % 8) throw new Error(`las dimensiones deben ser múltiplos de 8 (son ${w}x${h})`);
  const bytesPerTile = bpp === 4 ? 32 : 64;
  const tiles = [];
  const tilemap = [];
  const seen = new Map();

  for (let ty = 0; ty < h / 8; ty++) {
    for (let tx = 0; tx < w / 8; tx++) {
      const buf = Buffer.alloc(bytesPerTile);
      for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 8; x++) {
          const idx = indices[(ty * 8 + y) * w + (tx * 8 + x)];
          if (bpp === 4) {
            if (idx > 15) throw new Error(`índice ${idx} no cabe en 4bpp (máx 15)`);
            const byteIdx = y * 4 + (x >> 1);
            if (x % 2 === 0) buf[byteIdx] = (buf[byteIdx] & 0xf0) | idx;
            else buf[byteIdx] = (buf[byteIdx] & 0x0f) | (idx << 4);
          } else {
            buf[y * 8 + x] = idx;
          }
        }
      }
      const key = buf.toString('hex');
      if (dedupe && seen.has(key)) {
        tilemap.push(seen.get(key));
        continue;
      }
      const index = tiles.length;
      if (dedupe) seen.set(key, index);
      tiles.push(buf);
      tilemap.push(index);
    }
  }
  return { tiles, tilemap, bpp, tileCount: tiles.length, mapW: w / 8, mapH: h / 8 };
}

/** Inverso de indicesToTiles: reconstruye la imagen desde tiles + tilemap. */
export function tilesToIndices(tiles, tilemap, mapW, mapH, bpp = 8) {
  const w = mapW * 8, h = mapH * 8;
  const indices = new Uint8Array(w * h);
  for (let ty = 0; ty < mapH; ty++) {
    for (let tx = 0; tx < mapW; tx++) {
      const tile = tiles[tilemap[ty * mapW + tx]];
      if (!tile) throw new Error(`tilemap apunta a un tile inexistente en ${tx},${ty}`);
      for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 8; x++) {
          let v;
          if (bpp === 4) {
            const b = tile[y * 4 + (x >> 1)];
            v = x % 2 === 0 ? b & 0x0f : b >> 4;
          } else {
            v = tile[y * 8 + x];
          }
          indices[(ty * 8 + y) * w + (tx * 8 + x)] = v;
        }
      }
    }
  }
  return { indices, w, h };
}

/* --------------------------------------------------------- sprite assembly */

/**
 * Ensambla una definición de sprite OAM en un buffer de índices.
 *
 * Cada pieza es { dx, dy, w, h, tile, hflip, vflip }. El resultado empieza en
 * (0,0) y crece según las piezas; `trim` recorta el margen transparente final.
 * Es el mismo modelo que describe la tabla de 0x086B6BDC, sin depender de la ROM.
 */
export function assembleOAM(pieces, palette8bpp, { w = 64, h = 64 } = {}) {
  const out = new Uint8Array(w * h);
  for (const p of pieces) {
    for (let y = 0; y < p.h; y++) {
      for (let x = 0; x < p.w; x++) {
        const sx = p.hflip ? p.w - 1 - x : x;
        const sy = p.vflip ? p.h - 1 - y : y;
        const idx = palette8bpp[(p.tile * 64) + sy * 8 + sx];
        if (!idx) continue; // índice 0 = transparente
        const dx = p.dx + x, dy = p.dy + y;
        if (dx < 0 || dy < 0 || dx >= w || dy >= h) continue;
        out[dy * w + dx] = idx;
      }
    }
  }
  return { indices: out, w, h };
}

/** Copia una imagen indexada dentro de una celda, con recorte (nunca se sale). */
export function blitIndices(dst, dstW, dstH, src, srcW, srcH, ox, oy) {
  for (let y = 0; y < srcH; y++) {
    for (let x = 0; x < srcW; x++) {
      const v = src[y * srcW + x];
      if (!v) continue;
      const dx = ox + x, dy = oy + y;
      if (dx < 0 || dy < 0 || dx >= dstW || dy >= dstH) continue;
      dst[dy * dstW + dx] = v;
    }
  }
}
