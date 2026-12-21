// Turns a voice line's bytes into samples. Since the game's December 2026 update the voice lines are Ogg Vorbis
// (still named .WAV), which the browser decodes itself (Web Audio); older installs have IMA ADPCM WAV files,
// which browsers can't play, so wav.js decodes those.
(function (root) {
  'use strict';
  const NS = (root.CoMPL = root.CoMPL || {});
  const wav = NS.wav || require('./wav.js');

  /** @param {ArrayBuffer|Uint8Array} data */
  function bytesOf(data) {
    return data instanceof Uint8Array ? data : new Uint8Array(data);
  }

  function toArrayBuffer(data) {
    if (!(data instanceof Uint8Array)) return data;
    return data.byteOffset === 0 && data.byteLength === data.buffer.byteLength
      ? data.buffer
      : data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
  }

  const startsWith = (b, text, at = 0) => b.length >= at + text.length &&
    Array.prototype.every.call(text, (ch, k) => b[at + k] === ch.charCodeAt(0));

  /** @returns {'wav'|'ogg'|null} */
  function formatOf(data) {
    const b = bytesOf(data);
    if (startsWith(b, 'RIFF') && startsWith(b, 'WAVE', 8)) return 'wav';
    if (startsWith(b, 'OggS')) return 'ogg';
    return null;
  }

  /** Channels and sample rate from the Vorbis identification header on the first Ogg page, or null. */
  function oggInfo(data) {
    const b = bytesOf(data);
    if (!startsWith(b, 'OggS') || b.length < 44 || b[28] !== 1 || !startsWith(b, 'vorbis', 29)) return null;
    const sampleRate = new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(40, true);
    return b[39] > 0 && sampleRate > 0 ? { channels: b[39], sampleRate } : null;
  }

  /**
   * Ogg through the browser's own decoder. An offline context needs no user gesture and, made at the file's
   * own rate, decodes without resampling.
   */
  async function browserDecodeOgg(buf, info) {
    const Offline = root.OfflineAudioContext || root.webkitOfflineAudioContext;
    if (!Offline) throw new Error("This browser can't decode Ogg Vorbis");
    const ctx = new Offline(info ? info.channels : 2, 1, info ? info.sampleRate : 48000);
    const decoded = await ctx.decodeAudioData(buf);
    const channels = [];
    for (let c = 0; c < decoded.numberOfChannels; c++) channels.push(decoded.getChannelData(c));
    return { sampleRate: decoded.sampleRate, length: decoded.length, channels };
  }

  /**
   * @param {ArrayBuffer|Uint8Array} data  one voice line, as read from the archive
   * @param {{decodeOgg?: (buf: ArrayBuffer, info: {channels: number, sampleRate: number}|null) => Promise<object>}} [opts]
   * @returns {Promise<{sampleRate: number, length: number, channels: Float32Array[]}>}
   */
  async function decodeAudio(data, { decodeOgg = browserDecodeOgg } = {}) {
    const format = formatOf(data);
    if (format === 'wav') return wav.decodeWav(toArrayBuffer(data));
    if (format === 'ogg') return decodeOgg(toArrayBuffer(data), oggInfo(data));
    const head = Array.from(bytesOf(data).subarray(0, 4), x => (x >= 0x20 && x < 0x7f ? String.fromCharCode(x) : '.')).join('');
    throw new Error(`Unsupported audio format (starts with "${head}")`);
  }

  const api = { formatOf, oggInfo, decodeAudio };
  NS.audio = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
