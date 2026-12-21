// RIFF/WAVE decoder: PCM (8/16-bit) and Microsoft IMA ADPCM (format 0x11), which browsers can't play natively.
(function (root) {
  'use strict';
  const NS = (root.CoMPL = root.CoMPL || {});

  const STEP = [
    7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97,
    107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796,
    876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871,
    5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623,
    27086, 29794, 32767,
  ];
  const INDEX = [-1, -1, -1, -1, 2, 4, 6, 8];

  const FORMAT_PCM = 0x0001;
  const FORMAT_IMA_ADPCM = 0x0011;

  function fourcc(view, at) {
    return String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3));
  }

  function readChunks(buf) {
    const view = new DataView(buf);
    if (buf.byteLength < 12 || fourcc(view, 0) !== 'RIFF' || fourcc(view, 8) !== 'WAVE') {
      throw new Error('Not a WAV file');
    }
    const chunks = {};
    let at = 12;
    while (at + 8 <= buf.byteLength) {
      const id = fourcc(view, at);
      const len = view.getUint32(at + 4, true);
      const start = at + 8;
      const end = Math.min(start + len, buf.byteLength);
      if (!(id in chunks)) chunks[id] = { start, length: end - start };
      at = start + len + (len & 1);
    }
    if (!chunks['fmt '] || !chunks.data) throw new Error('Not a WAV file');
    return { view, chunks };
  }

  function parseFormat(view, fmt) {
    const s = fmt.start;
    const format = {
      tag: view.getUint16(s, true),
      channels: view.getUint16(s + 2, true),
      sampleRate: view.getUint32(s + 4, true),
      blockAlign: view.getUint16(s + 12, true),
      bits: view.getUint16(s + 14, true),
      samplesPerBlock: 0,
    };
    if (fmt.length >= 20 && view.getUint16(s + 16, true) >= 2) {
      format.samplesPerBlock = view.getUint16(s + 18, true);
    }
    return format;
  }

  function decodePcm(view, data, format, total) {
    const bytesPerSample = format.bits / 8;
    const frameSize = bytesPerSample * format.channels;
    const frames = Math.min(Math.floor(data.length / frameSize), total ?? Infinity);
    const channels = Array.from({ length: format.channels }, () => new Float32Array(frames));
    for (let i = 0; i < frames; i++) {
      for (let c = 0; c < format.channels; c++) {
        const at = data.start + i * frameSize + c * bytesPerSample;
        channels[c][i] = format.bits === 16 ? view.getInt16(at, true) / 32768 : (view.getUint8(at) - 128) / 128;
      }
    }
    return channels;
  }

  function decodeImaAdpcm(view, data, format, total) {
    const ch = format.channels;
    const blockAlign = format.blockAlign;
    const samplesPerBlock = format.samplesPerBlock || ((blockAlign - 4 * ch) * 8) / (4 * ch) + 1;
    const blockCount = Math.ceil(data.length / blockAlign);
    const capacity = blockCount * samplesPerBlock;
    const length = Math.min(total ?? capacity, capacity);
    const channels = Array.from({ length: ch }, () => new Float32Array(length));
    const pred = new Int32Array(ch);
    const index = new Int32Array(ch);
    let written = 0;

    for (let b = 0; b < blockCount && written < length; b++) {
      const blockStart = data.start + b * blockAlign;
      const blockEnd = Math.min(blockStart + blockAlign, data.start + data.length);
      if (blockEnd - blockStart < 4 * ch) break;
      for (let c = 0; c < ch; c++) {
        pred[c] = view.getInt16(blockStart + 4 * c, true);
        index[c] = Math.min(88, view.getUint8(blockStart + 4 * c + 2));
        channels[c][written] = pred[c] / 32768;
      }
      let produced = 1;
      // After the headers, data comes in groups of 4 bytes (8 samples) per channel, interleaved by channel.
      // A mono file's last block may end mid-group; a stereo group is only decoded when complete.
      const minGroup = ch === 1 ? 1 : 4 * ch;
      for (let at = blockStart + 4 * ch; at + minGroup <= blockEnd; at += 4 * ch) {
        const groupBytes = ch === 1 ? Math.min(4, blockEnd - at) : 4;
        for (let c = 0; c < ch; c++) {
          let s = produced;
          for (let k = 0; k < groupBytes; k++) {
            const byte = view.getUint8(at + c * 4 + k);
            for (const nibble of [byte & 0x0f, byte >> 4]) {
              const step = STEP[index[c]];
              let diff = step >> 3;
              if (nibble & 1) diff += step >> 2;
              if (nibble & 2) diff += step >> 1;
              if (nibble & 4) diff += step;
              let p = nibble & 8 ? pred[c] - diff : pred[c] + diff;
              pred[c] = p < -32768 ? -32768 : p > 32767 ? 32767 : p;
              const ni = index[c] + INDEX[nibble & 7];
              index[c] = ni < 0 ? 0 : ni > 88 ? 88 : ni;
              if (s < samplesPerBlock && written + s < length) channels[c][written + s] = pred[c] / 32768;
              s++;
            }
          }
          if (c === ch - 1) produced = s;
        }
      }
      written += Math.min(samplesPerBlock, produced);
    }
    return channels;
  }

  /**
   * @param {ArrayBuffer} buf
   * @returns {{sampleRate: number, channels: Float32Array[], length: number}}
   */
  function decodeWav(buf) {
    const { view, chunks } = readChunks(buf);
    const format = parseFormat(view, chunks['fmt ']);
    const total = chunks.fact && chunks.fact.length >= 4 ? view.getUint32(chunks.fact.start, true) : undefined;
    let channels;
    if (format.tag === FORMAT_PCM && (format.bits === 16 || format.bits === 8)) {
      channels = decodePcm(view, chunks.data, format, total);
    } else if (format.tag === FORMAT_IMA_ADPCM && format.bits === 4) {
      channels = decodeImaAdpcm(view, chunks.data, format, total);
    } else {
      throw new Error('Unsupported WAV format 0x' + format.tag.toString(16));
    }
    return { sampleRate: format.sampleRate, channels, length: channels[0] ? channels[0].length : 0 };
  }

  const api = { decodeWav };
  NS.wav = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
