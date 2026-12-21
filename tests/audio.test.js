'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { makePcmWav, sine } = require('./helpers/imaEncode.js');
const audio = require('../CoM_MOTD_Crowdin_PL_Injector/src/audio.js');

/** The first page of an Ogg Vorbis stream: page header, then the Vorbis identification header. */
function oggVorbisHead(channels, sampleRate) {
  const b = new Uint8Array(58);
  b.set([0x4f, 0x67, 0x67, 0x53, 0, 2]);                  // "OggS", version 0, first page
  b[26] = 1; b[27] = 30;                                    // one segment of 30 bytes
  b.set([1, 0x76, 0x6f, 0x72, 0x62, 0x69, 0x73], 28);      // "\x01vorbis"
  b[39] = channels;
  new DataView(b.buffer).setUint32(40, sampleRate, true);
  return b.buffer;
}

const ascii = text => Uint8Array.from(text, ch => ch.charCodeAt(0)).buffer;

test('formatOf tells WAV from Ogg by their first bytes', () => {
  assert.equal(audio.formatOf(makePcmWav(sine(440, 8000, 80, 0.5), 8000)), 'wav');
  assert.equal(audio.formatOf(oggVorbisHead(1, 44100)), 'ogg');
  assert.equal(audio.formatOf(new Uint8Array(oggVorbisHead(1, 44100))), 'ogg');
  assert.equal(audio.formatOf(ascii('ID3\x04 mp3?')), null);
  assert.equal(audio.formatOf(new ArrayBuffer(2)), null);
});

test('oggInfo reads channels and sample rate from the Vorbis header', () => {
  assert.deepEqual(audio.oggInfo(oggVorbisHead(1, 44100)), { channels: 1, sampleRate: 44100 });
  assert.deepEqual(audio.oggInfo(oggVorbisHead(2, 22050)), { channels: 2, sampleRate: 22050 });
  assert.equal(audio.oggInfo(ascii('OggS but no vorbis header here, just some filler bytes......')), null);
  assert.equal(audio.oggInfo(makePcmWav(sine(440, 8000, 80, 0.5), 8000)), null);
});

test('decodeAudio decodes WAV itself', async () => {
  const decoded = await audio.decodeAudio(makePcmWav(sine(440, 8000, 80, 0.5), 8000), {
    decodeOgg: () => assert.fail('not an Ogg file'),
  });
  assert.equal(decoded.sampleRate, 8000);
  assert.equal(decoded.length, 80);
});

test('decodeAudio hands Ogg Vorbis to the browser decoder, with its format', async () => {
  const head = oggVorbisHead(1, 44100);
  const result = { sampleRate: 44100, length: 3, channels: [new Float32Array(3)] };
  const calls = [];
  const decoded = await audio.decodeAudio(head, { decodeOgg: async (buf, info) => { calls.push([buf.byteLength, info]); return result; } });
  assert.equal(decoded, result);
  assert.deepEqual(calls, [[head.byteLength, { channels: 1, sampleRate: 44100 }]]);
});

test('decodeAudio names an unknown format instead of calling it a broken WAV', async () => {
  await assert.rejects(audio.decodeAudio(ascii('ID3\x04 mp3?'), { decodeOgg: () => assert.fail('not Ogg') }),
    { message: 'Unsupported audio format (starts with "ID3.")' });
});
