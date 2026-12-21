'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildWav, makeImaWavRaw, encodeImaWav, makePcmWav, sine } = require('./helpers/imaEncode.js');
const wav = require('../CoM_MOTD_Crowdin_PL_Injector/src/wav.js');

function rmsError(decoded, pcm) {
  let sum = 0;
  for (let i = 0; i < pcm.length; i++) {
    const d = decoded[i] - pcm[i] / 32768;
    sum += d * d;
  }
  return Math.sqrt(sum / pcm.length);
}

test('IMA ADPCM fixed vector: nibble order and step tables', () => {
  // one block: header pred=0 idx=0, data byte 0x07 -> nibbles 7 then 0 -> samples [0, 11, 13]
  const bytes = makeImaWavRaw({ blockAlign: 5, samplesPerBlock: 3, factSamples: 3, data: [0, 0, 0, 0, 0x07] });
  const d = wav.decodeWav(bytes.buffer);
  assert.deepEqual([...d.channels[0]].map(v => Math.round(v * 32768)), [0, 11, 13]);
});

test('IMA ADPCM round trip of a 440 Hz sine stays close', () => {
  const pcm = sine(440, 44100, 9000, 0.5);
  const d = wav.decodeWav(encodeImaWav(pcm).buffer);
  assert.equal(d.sampleRate, 44100);
  assert.equal(d.length, 9000);
  assert.equal(d.channels.length, 1);
  assert.ok(rmsError(d.channels[0], pcm) < 0.02, `rms error ${rmsError(d.channels[0], pcm)}`);
});

test('length is truncated to the fact sample count', () => {
  const pcm = sine(220, 44100, 2041 * 2, 0.3); // exactly two full 1024-byte blocks
  const d = wav.decodeWav(encodeImaWav(pcm, { factSamples: 3000 }).buffer);
  assert.equal(d.length, 3000);
  assert.equal(d.channels[0].length, 3000);
});

test('PCM 16-bit decodes exactly and skips an odd-length LIST chunk', () => {
  const bytes = makePcmWav(new Int16Array([0, 16384, -32768]), 22050, { id: 'LIST', data: new Uint8Array(3) });
  const d = wav.decodeWav(bytes.buffer);
  assert.deepEqual([...d.channels[0]], [0, 0.5, -1]);
  assert.equal(d.sampleRate, 22050);
});

test('unsupported format throws', () => {
  const bytes = buildWav({ tag: 0x55, sampleRate: 44100, blockAlign: 1, bits: 0 }, { data: new Uint8Array(4) });
  assert.throws(() => wav.decodeWav(bytes.buffer), /Unsupported WAV format 0x55/);
});

test('non-RIFF data throws', () => {
  assert.throws(() => wav.decodeWav(new Uint8Array(64).buffer), /Not a WAV file/);
});
