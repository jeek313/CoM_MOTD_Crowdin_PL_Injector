'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeVdf } = require('./helpers/makeVdf.js');
const vdf = require('../CoM_MOTD_Crowdin_PL_Injector/src/vdf.js');

test('parseHeader reads counts and root offset', () => {
  const buf = makeVdf([{ name: 'A.WAV', data: new Uint8Array([1, 2]) }]).buffer;
  const h = vdf.parseHeader(buf);
  assert.equal(h.numEntries, 5);
  assert.equal(h.numFiles, 1);
  assert.equal(h.rootOffset, 296);
  assert.equal(h.entrySize, 80);
});

test('parseHeader accepts the \\r\\n\\r\\n signature variant', () => {
  assert.doesNotThrow(() => vdf.parseHeader(makeVdf([], { signature: 'PSVDSC_V2.00\r\n\r\n' }).buffer));
});

test('parseHeader rejects non-VDFS data', () => {
  assert.throws(() => vdf.parseHeader(new Uint8Array(400).buffer), /Not a VDFS archive/);
});

test('parseHeader rejects data shorter than the header', () => {
  assert.throws(() => vdf.parseHeader(new Uint8Array(100).buffer), /Not a VDFS archive/);
});

test('parseEntries marks directories and upper-cases names', () => {
  const bytes = makeVdf([{ name: 'dia_x_03_01.wav', data: new Uint8Array([9]) }]);
  const entries = vdf.parseEntries(bytes.buffer.slice(296), 5);
  assert.deepEqual(entries.map(e => [e.name, e.isDir]), [
    ['_WORK', true], ['DATA', true], ['SOUND', true], ['SPEECH', true], ['DIA_X_03_01.WAV', false],
  ]);
});

test('readArchiveIndex skips directories and upper-cases names', async () => {
  const blob = new Blob([makeVdf([{ name: 'dia_x_03_01.wav', data: new Uint8Array([9, 8, 7]) }])]);
  const { files } = await vdf.readArchiveIndex(blob);
  assert.deepEqual(files.map(f => f.name), ['DIA_X_03_01.WAV']);
  assert.equal(files[0].size, 3);
});

test('readEntryBytes returns exactly the entry data', async () => {
  const blob = new Blob([makeVdf([
    { name: 'A.WAV', data: new Uint8Array([1]) },
    { name: 'B.WAV', data: new Uint8Array([4, 5, 6]) },
  ])]);
  const { files } = await vdf.readArchiveIndex(blob);
  assert.deepEqual([...new Uint8Array(await vdf.readEntryBytes(blob, files[1]))], [4, 5, 6]);
});
