'use strict';
// Builds synthetic WAV files for decoder tests: PCM, and Microsoft IMA ADPCM like the game's speech files.

const STEP = [
  7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97,
  107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796,
  876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871,
  5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623,
  27086, 29794, 32767,
];
const INDEX = [-1, -1, -1, -1, 2, 4, 6, 8];

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/**
 * Generic RIFF/WAVE writer.
 * @param {{tag: number, channels?: number, sampleRate: number, blockAlign: number, bits: number, extra?: Uint8Array}} fmt
 * @param {{fact?: number, data: Uint8Array, extraChunk?: {id: string, data: Uint8Array}}} body
 */
function buildWav(fmt, body) {
  const channels = fmt.channels ?? 1;
  const extra = fmt.extra ?? new Uint8Array(0);
  const fmtLen = 16 + (extra.length ? 2 + extra.length : 0);
  const chunks = [];
  const fmtBytes = new Uint8Array(fmtLen);
  const fv = new DataView(fmtBytes.buffer);
  fv.setUint16(0, fmt.tag, true);
  fv.setUint16(2, channels, true);
  fv.setUint32(4, fmt.sampleRate, true);
  fv.setUint32(8, Math.round((fmt.sampleRate * fmt.blockAlign) / Math.max(1, fmt.samplesPerBlock ?? 1)), true);
  fv.setUint16(12, fmt.blockAlign, true);
  fv.setUint16(14, fmt.bits, true);
  if (extra.length) {
    fv.setUint16(16, extra.length, true);
    fmtBytes.set(extra, 18);
  }
  chunks.push(['fmt ', fmtBytes]);
  if (body.fact !== undefined) {
    const fact = new Uint8Array(4);
    new DataView(fact.buffer).setUint32(0, body.fact, true);
    chunks.push(['fact', fact]);
  }
  if (body.extraChunk) chunks.push([body.extraChunk.id, body.extraChunk.data]);
  chunks.push(['data', body.data]);

  const size = 12 + chunks.reduce((s, [, d]) => s + 8 + d.length + (d.length & 1), 0);
  const out = new Uint8Array(size);
  const ov = new DataView(out.buffer);
  const put = (at, text) => { for (let i = 0; i < 4; i++) out[at + i] = text.charCodeAt(i); };
  put(0, 'RIFF');
  ov.setUint32(4, size - 8, true);
  put(8, 'WAVE');
  let at = 12;
  for (const [id, data] of chunks) {
    put(at, id);
    ov.setUint32(at + 4, data.length, true);
    out.set(data, at + 8);
    at += 8 + data.length + (data.length & 1);
  }
  return out;
}

function samplesPerBlockExtra(samplesPerBlock) {
  const extra = new Uint8Array(2);
  new DataView(extra.buffer).setUint16(0, samplesPerBlock, true);
  return extra;
}

/** Raw mono IMA ADPCM WAV from hand-made block bytes (for fixed-vector tests). */
function makeImaWavRaw({ blockAlign, samplesPerBlock, factSamples, data, sampleRate = 44100 }) {
  return buildWav(
    { tag: 0x11, sampleRate, blockAlign, bits: 4, samplesPerBlock, extra: samplesPerBlockExtra(samplesPerBlock) },
    { fact: factSamples, data: Uint8Array.from(data) },
  );
}

/**
 * Encodes mono Int16 samples as a Microsoft IMA ADPCM WAV.
 * @param {Int16Array} samples
 * @param {{sampleRate?: number, blockAlign?: number, factSamples?: number}} [opts]
 */
function encodeImaWav(samples, opts = {}) {
  const sampleRate = opts.sampleRate ?? 44100;
  const blockAlign = opts.blockAlign ?? 1024;
  const samplesPerBlock = (blockAlign - 4) * 2 + 1;
  const blocks = [];
  let index = 0;
  for (let start = 0; start < samples.length; start += samplesPerBlock) {
    const count = Math.min(samplesPerBlock, samples.length - start);
    const block = new Uint8Array(count === samplesPerBlock ? blockAlign : 4 + Math.ceil((count - 1) / 2));
    let pred = samples[start];
    new DataView(block.buffer).setInt16(0, pred, true);
    block[2] = index;
    for (let i = 1; i < count; i++) {
      const step = STEP[index];
      let diff = samples[start + i] - pred;
      let nibble = 0;
      if (diff < 0) { nibble = 8; diff = -diff; }
      let delta = step >> 3;
      if (diff >= step) { nibble |= 4; diff -= step; delta += step; }
      if (diff >= step >> 1) { nibble |= 2; diff -= step >> 1; delta += step >> 1; }
      if (diff >= step >> 2) { nibble |= 1; delta += step >> 2; }
      pred = clamp(nibble & 8 ? pred - delta : pred + delta, -32768, 32767);
      index = clamp(index + INDEX[nibble & 7], 0, 88);
      const byteAt = 4 + ((i - 1) >> 1);
      block[byteAt] |= (i - 1) & 1 ? nibble << 4 : nibble;
    }
    blocks.push(block);
  }
  const data = new Uint8Array(blocks.reduce((s, b) => s + b.length, 0));
  let at = 0;
  for (const b of blocks) { data.set(b, at); at += b.length; }
  return buildWav(
    { tag: 0x11, sampleRate, blockAlign, bits: 4, samplesPerBlock, extra: samplesPerBlockExtra(samplesPerBlock) },
    { fact: opts.factSamples ?? samples.length, data },
  );
}

/**
 * @param {Int16Array} samples
 * @param {number} sampleRate
 * @param {{id: string, data: Uint8Array}} [extraChunk]
 */
function makePcmWav(samples, sampleRate, extraChunk) {
  const data = new Uint8Array(samples.length * 2);
  const dv = new DataView(data.buffer);
  samples.forEach((s, i) => dv.setInt16(i * 2, s, true));
  return buildWav({ tag: 1, sampleRate, blockAlign: 2, bits: 16 }, { data, extraChunk });
}

/** Int16 sine wave. */
function sine(freq, sampleRate, length, amplitude) {
  const out = new Int16Array(length);
  for (let i = 0; i < length; i++) out[i] = Math.round(Math.sin((2 * Math.PI * freq * i) / sampleRate) * amplitude * 32767);
  return out;
}

module.exports = { buildWav, makeImaWavRaw, encodeImaWav, makePcmWav, sine };
