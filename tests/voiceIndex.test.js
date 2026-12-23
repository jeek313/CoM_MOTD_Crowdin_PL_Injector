'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeVdf } = require('./helpers/makeVdf.js');
const voiceIndex = require('../CoM_MOTD_Crowdin_PL_Injector/src/voiceIndex.js');

const file = (name, byte = 1) => ({ name, data: new Uint8Array([byte]) });

async function buildIndex() {
  const speech1 = new Blob([makeVdf([
    file('DIA_FREDRIK_ARMOURSALE_03_02.WAV'),
    file('SVM_8_KUNO_KILLSLEON.WAV'),
    file('SVM_10_GUARDS.WAV'),
    file('SVM_2_GUARDS.WAV'),
    file('DIA_DUP_03_01.WAV', 1),
  ])]);
  const speech2 = new Blob([makeVdf([
    file('SVM_1_GUARDS.WAV'),
    file('SVM_15_MARVIN_TELLMEABOUTKINGGUARDS.WAV'),
    file('SVM_27_Q406_KESSEL_RUNAWAY_V1.WAV'),
    file('SVM_18_XGOLD_850.WAV'),
    file('SVM_7_WEATHER.WAV'),
    file('SVM_9_WEATHER.WAV'),
    file('SVM_1_WEATHER.WAV'),
    file('SVM_1_ODD.WAV'),
    file('DIA_DUP_03_01.WAV', 2),
  ])]);
  return voiceIndex.buildVoiceIndex([
    { name: 'KM_Speech1PL.mod', blob: speech1 },
    { name: 'KM_Speech2PL.mod', blob: speech2 },
  ]);
}

test('direct key match is case- and whitespace-insensitive', async () => {
  const idx = await buildIndex();
  const hits = idx.resolve(' dia_fredrik_armoursale_03_02 ');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].name, 'DIA_FREDRIK_ARMOURSALE_03_02.WAV');
  assert.equal(hits[0].voice, null);
  assert.equal(hits[0].archive, 'KM_Speech1PL.mod');
});

test('numbered SVM key matches directly', async () => {
  const idx = await buildIndex();
  assert.deepEqual(idx.resolve('SVM_8_KUNO_KILLSLEON').map(e => e.name), ['SVM_8_KUNO_KILLSLEON.WAV']);
});

test('SVM_Common_<NAME> returns every voice, numerically sorted', async () => {
  const idx = await buildIndex();
  assert.deepEqual(idx.resolve('SVM_Common_Guards').map(e => e.voice), [1, 2, 10]);
});

test('SVM_<NAME> without a number finds the voiced variant', async () => {
  const idx = await buildIndex();
  assert.deepEqual(idx.resolve('SVM_Q406_KESSEL_RUNAWAY_V1').map(e => e.voice), [27]);
});

test('SVM_MaleVariant1_<NAME> returns the voices of that variant, or every voice when none of them has it', async () => {
  const index = await buildIndex();
  assert.deepEqual(index.resolve('SVM_MaleVariant1_Weather').map(e => e.voice), [7, 9]);
  assert.deepEqual(index.resolve('SVM_FemaleVariant2_Odd').map(e => e.voice), [1]);
});

test('SVM name match is exact, not a suffix', async () => {
  const idx = await buildIndex();
  assert.deepEqual(idx.resolve('SVM_Common_GOLD_850'), []);
});

test('unknown key returns []', async () => {
  const idx = await buildIndex();
  assert.deepEqual(idx.resolve('DIA_SaltWorker_02_HELLO_03_01'), []);
});

test('first archive wins on duplicate names', async () => {
  const idx = await buildIndex();
  assert.equal(idx.resolve('DIA_DUP_03_01')[0].archive, 'KM_Speech1PL.mod');
});

test('size counts unique file names', async () => {
  const idx = await buildIndex();
  assert.equal(idx.size, 13);
});

test('readEntry returns the entry bytes', async () => {
  const idx = await buildIndex();
  const bytes = new Uint8Array(await voiceIndex.readEntry(idx.resolve('DIA_DUP_03_01')[0]));
  assert.deepEqual([...bytes], [1]);
});

test('readEntry maps NotReadableError to code "stale"', async () => {
  const bad = { slice: () => ({ arrayBuffer: () => Promise.reject(Object.assign(new Error('x'), { name: 'NotReadableError' })) }) };
  await assert.rejects(voiceIndex.readEntry({ blob: bad, offset: 0, size: 1 }), e => e.code === 'stale');
});

test('readEntry rethrows other errors unchanged', async () => {
  const err = Object.assign(new Error('boom'), { name: 'TypeError' });
  const bad = { slice: () => ({ arrayBuffer: () => Promise.reject(err) }) };
  await assert.rejects(voiceIndex.readEntry({ blob: bad, offset: 0, size: 1 }), e => e === err);
});
