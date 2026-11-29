// BPS patches: aplicar, crear y verificar. Formato público de byuu (beat), el
// mismo que usan Flips y la escena de romhacking. Sin dependencias.
//
// Por qué esto vive en el repo: un .bps que "se aplica bien" puede producir un
// ROM corrupto (checksum de header roto, tamaño raro) y el error solo aparece al
// cargar la partida en hardware. Aplicar + verificar tiene que ser un solo paso.

import fs from 'node:fs';
import crypto from 'node:crypto';

/* ------------------------------------------------------------------ varint */

function readVarint(buf, st) {
  let data = 0, shift = 1;
  for (;;) {
    const x = buf[st.pos++];
    data += (x & 0x7f) * shift;
    if (x & 0x80) break;
    shift <<= 7;
    data += shift;
  }
  return data;
}

function writeVarint(out, data) {
  for (;;) {
    const x = data & 0x7f;
    data >>= 7;
    if (data === 0) { out.push(x | 0x80); break; }
    out.push(x);
    data--;
  }
}

/** varint con signo (para offsets relativos). */
function readSigned(buf, st) {
  let data = readVarint(buf, st);
  const negative = data & 1;
  data >>= 1;
  return negative ? ~data : data;
}

function writeSigned(out, data) {
  writeVarint(out, data < 0 ? ((~data << 1) | 1) >>> 0 : (data << 1) >>> 0);
}

export function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return (c ^ -1) >>> 0;
}

/* -------------------------------------------------------------------- apply */

/**
 * Aplica un .bps. Verifica CRC de origen, de destino y del propio parche.
 * Devuelve { data, sourceCrc, targetCrc }.
 */
export function applyBPS(source, patch) {
  if (patch.toString('latin1', 0, 4) !== 'BPS1') throw new Error('no es un parche BPS (falta "BPS1")');

  const patchCrcExpected = patch.readUInt32LE(patch.length - 4);
  const zeroed = Buffer.from(patch);
  zeroed.writeUInt32LE(0, patch.length - 4);
  if (crc32(zeroed) !== patchCrcExpected) throw new Error('el parche está corrupto (CRC del BPS no cuadra)');

  const st = { pos: 4 };
  const sourceSize = readVarint(patch, st);
  const targetSize = readVarint(patch, st);
  const metaSize = readVarint(patch, st);
  st.pos += metaSize;
  const footer = patch.length - 12;
  const sourceCrc = patch.readUInt32LE(footer);
  const targetCrc = patch.readUInt32LE(footer + 4);

  if (source.length !== sourceSize) {
    throw new Error(`el ROM de origen mide ${source.length} bytes y el parche espera ${sourceSize}`);
  }
  if (crc32(source) !== sourceCrc) {
    throw new Error('el ROM de origen no es el que espera este parche (CRC distinto)');
  }

  const target = Buffer.alloc(targetSize);
  let outputOffset = 0;
  let sourceRelative = 0;
  let targetRelative = 0;

  while (st.pos < footer) {
    const word = readVarint(patch, st);
    const length = (word >> 2) + 1;
    switch (word & 3) {
      case 0: { // SourceRead
        for (let i = 0; i < length; i++) target[outputOffset++] = source[sourceRelative + i];
        sourceRelative += length;
        break;
      }
      case 1: { // TargetRead
        patch.copy(target, outputOffset, st.pos, st.pos + length);
        st.pos += length;
        outputOffset += length;
        break;
      }
      case 2: { // SourceCopy
        sourceRelative += readSigned(patch, st);
        for (let i = 0; i < length; i++) target[outputOffset++] = source[sourceRelative + i];
        sourceRelative += length;
        break;
      }
      case 3: { // TargetCopy
        targetRelative += readSigned(patch, st);
        for (let i = 0; i < length; i++) target[outputOffset++] = target[targetRelative++];
        break;
      }
      default: throw new Error('acción BPS desconocida');
    }
  }

  if (outputOffset !== targetSize) throw new Error(`salida de ${outputOffset} bytes, se esperaban ${targetSize}`);
  if (crc32(target) !== targetCrc) throw new Error('el resultado no coincide con el CRC esperado por el parche');
  return { data: target, sourceCrc, targetCrc, metaSize };
}

/* ------------------------------------------------------------------- create */

/**
 * Crea un .bps entre dos buffers.
 *
 * Estrategia: en cada posición busca la coincidencia más larga en el origen
 * (ventana completa, hash de 4 bytes) y emite SourceCopy si gana; si no, acumula
 * bytes crudos y los emite como TargetRead. No es el óptimo de beat, pero produce
 * parches válidos y pequeños, que es lo que necesitamos para verificar.
 */
export function createBPS(source, target, metadata = Buffer.alloc(0)) {
  const out = [];
  out.push(...Buffer.from('BPS1', 'latin1'));
  writeVarint(out, source.length);
  writeVarint(out, target.length);
  writeVarint(out, metadata.length);
  if (metadata.length) out.push(...metadata);

  // índice hash(4 bytes) -> posiciones, para buscar coincidencias rápido
  const index = new Map();
  const MIN = 6;
  for (let i = 0; i + 4 <= source.length; i++) {
    const k = source.readUInt32LE(i);
    const list = index.get(k);
    if (list) { if (list.length < 64) list.push(i); } else index.set(k, [i]);
  }

  let sourceRelative = 0;
  let pendingStart = -1;

  const flushRaw = (end) => {
    if (pendingStart < 0) return;
    const len = end - pendingStart;
    writeVarint(out, ((len - 1) << 2) | 1);
    out.push(...target.subarray(pendingStart, end));
    pendingStart = -1;
  };

  let i = 0;
  while (i < target.length) {
    let bestLen = 0, bestSrc = -1;
    if (i + MIN <= target.length) {
      const k = target.readUInt32LE(i);
      const list = index.get(k);
      if (list) {
        for (const cand of list) {
          let len = 0;
          while (i + len < target.length && cand + len < source.length && target[i + len] === source[cand + len]) len++;
          if (len > bestLen) { bestLen = len; bestSrc = cand; }
        }
      }
    }
    if (bestLen >= MIN) {
      flushRaw(i);
      writeVarint(out, ((bestLen - 1) << 2) | 2);
      writeSigned(out, bestSrc - sourceRelative);
      sourceRelative = bestSrc + bestLen;
      i += bestLen;
    } else {
      if (pendingStart < 0) pendingStart = i;
      i++;
    }
  }
  flushRaw(target.length);

  // footer: crc origen, crc destino, crc del parche (con su propio campo a cero)
  const footer = Buffer.alloc(12);
  footer.writeUInt32LE(crc32(source), 0);
  footer.writeUInt32LE(crc32(target), 4);
  const withoutCrc = Buffer.concat([Buffer.from(out), footer]);
  const withCrc = Buffer.from(withoutCrc);
  withCrc.writeUInt32LE(crc32(withoutCrc), withoutCrc.length - 4);
  return withCrc;
}

/* ------------------------------------------------------------------ verify */

/**
 * Verificación de un ROM parcheado antes de darlo por bueno.
 *
 * No reemplaza probar en mGBA: atrapa la clase de error que el emulador tapa
 * (checksums, tamaño, cabecera tocada) y la reporta con el offset.
 */
export function verifyRomIntegrity(buf, { expectedSize = 8388608 } = {}) {
  const problems = [];
  if (buf.length !== expectedSize) {
    problems.push({ level: 'error', message: `tamaño ${buf.length}, se esperaban ${expectedSize}` });
  }
  const headerChecksumActual = buf[0xbd];
  let sum = 0;
  for (let i = 0xa0; i <= 0xbc; i++) sum = (sum - buf[i]) & 0xff;
  const computed = (sum - 0x19) & 0xff;
  if (headerChecksumActual !== computed) {
    problems.push({
      level: 'error',
      message: `checksum de header inválido: 0x${headerChecksumActual.toString(16)} != 0x${computed.toString(16)} ` +
               '(alguien editó 0xA0..0xBC sin recalcular)',
    });
  }
  const code = buf.toString('latin1', 0xac, 0xb0);
  if (code !== 'BG3E') problems.push({ level: 'warn', message: `código "${code}" distinto de BG3E (¿otra versión del juego?)` });
  const entry = buf.readUInt32LE(0);
  if (entry === 0 || entry === 0xffffffff) problems.push({ level: 'error', message: 'vector de entrada vacío: el ROM no arrancaría' });
  return { ok: !problems.some((p) => p.level === 'error'), problems };
}

/* --------------------------------------------------------------------- cli */

function main(argv) {
  const [cmd, a, b, c] = argv;
  if (cmd === 'apply') {
    const src = fs.readFileSync(a);
    const patch = fs.readFileSync(b);
    const { data } = applyBPS(src, patch);
    fs.writeFileSync(c, data);
    const check = verifyRomIntegrity(data);
    console.log(`ok    ${c}  (${data.length} bytes)`);
    for (const p of check.problems) console.log(`${p.level.padEnd(5)} ${p.message}`);
    console.log(check.ok ? 'ROM parcheado íntegro.' : 'ROM parcheado con errores — no lo publiques.');
    process.exit(check.ok ? 0 : 1);
  }
  if (cmd === 'create') {
    const src = fs.readFileSync(a);
    const dst = fs.readFileSync(b);
    const patch = createBPS(src, dst, Buffer.concat([Buffer.from('BPS'), Buffer.from([4]), Buffer.from('LOG4')]));
    fs.writeFileSync(c, patch);
    console.log(`ok    ${c}  (${patch.length} bytes, ${(patch.length / (dst.length || 1) * 100).toFixed(2)}% del ROM)`);
    return;
  }
  console.log('uso:');
  console.log('  node tools/bps.mjs apply  <rom.gba> <parche.bps> <salida.gba>');
  console.log('  node tools/bps.mjs create <rom.gba> <mod.gba>    <salida.bps>');
  process.exit(cmd ? 1 : 0);
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv.slice(2));
