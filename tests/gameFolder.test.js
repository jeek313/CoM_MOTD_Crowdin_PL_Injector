'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeVdf } = require('./helpers/makeVdf.js');
const gf = require('../CoM_MOTD_Crowdin_PL_Injector/src/gameFolder.js');

const validArchive = () => new Blob([makeVdf([{ name: 'X.WAV', data: new Uint8Array([1]) }])]);

/** Candidate map like candidatesFromFiles produces (lower-cased names). */
function cands({ speech = [], sound = false, extra = [], empty = [] }) {
  const map = new Map();
  for (const n of speech) map.set(`km_speech${n}pl.mod`, validArchive());
  for (const n of empty) map.set(`km_speech${n}pl.mod`, new Blob([]));
  if (sound) map.set('km_sound.mod', validArchive());
  for (const name of extra) map.set(name.toLowerCase(), validArchive());
  return map;
}

test('six valid speech archives -> ready, sound archive appended last', async () => {
  const s = await gf.evaluateArchives(cands({ speech: [1, 2, 3, 4, 5, 6], sound: true }));
  assert.equal(s.state, 'ready');
  assert.equal(s.foundSpeech, 6);
  assert.deepEqual(s.archives.map(a => a.name), [...gf.SPEECH_ARCHIVES, 'KM_Sound.mod']);
});

test('zero-byte KM_Speech1PL.mod counts as missing -> dlc-partial with 5', async () => {
  const s = await gf.evaluateArchives(cands({ speech: [2, 3, 4, 5, 6], empty: [1] }));
  assert.equal(s.state, 'dlc-partial');
  assert.equal(s.foundSpeech, 5);
  assert.ok(!s.archives.some(a => a.name === 'KM_Speech1PL.mod'));
});

test('no speech but KM_Scripts.mod present -> dlc-missing', async () => {
  const s = await gf.evaluateArchives(cands({ extra: ['KM_Scripts.mod'] }));
  assert.equal(s.state, 'dlc-missing');
  assert.equal(s.foundSpeech, 0);
});

test('no KM_*.mod at all -> not-game', async () => {
  const s = await gf.evaluateArchives(cands({ extra: ['Textures.vdf'] }));
  assert.equal(s.state, 'not-game');
});

test('candidatesFromFiles lower-cases names and ignores non-.mod files', () => {
  const map = gf.candidatesFromFiles([new File(['x'], 'KM_Speech1PL.mod'), new File(['y'], 'readme.txt')]);
  assert.deepEqual([...map.keys()], ['km_speech1pl.mod']);
});

// ---------- the copy of the game files in the browser's storage ----------

const { createFakeIdb } = require('./helpers/fakeIdb.js');
const DB = 'CoM_MOTD_Crowdin_PL_Injector';
const roomy = { estimate: async () => ({ quota: 1e12, usage: 0 }) };
const file = (name, text) => ({ name, blob: new Blob([text]) });

test('filesToKeep keeps the speech, sound and script archives, nothing else', () => {
  const kept = gf.filesToKeep(cands({ speech: [1, 2, 3, 4, 5, 6], sound: true, extra: ['KM_Scripts.mod', 'KM_ScriptsCS.mod', 'KM_Textures.mod', 'KM_Music.mod'] }));
  assert.deepEqual(kept.map(f => f.name).sort(), [
    'km_scripts.mod', 'km_scriptscs.mod', 'km_sound.mod',
    'km_speech1pl.mod', 'km_speech2pl.mod', 'km_speech3pl.mod', 'km_speech4pl.mod', 'km_speech5pl.mod', 'km_speech6pl.mod',
  ]);
  assert.ok(kept.every(f => f.blob instanceof Blob));
});

test('copy store: save, then load gives the same files back; progress after each file', async () => {
  const store = gf.createCopyStore(createFakeIdb(), { storage: roomy });
  assert.equal(await store.load(), null);
  const progress = [];
  await store.save([file('km_speech1pl.mod', 'abc'), file('km_sound.mod', 'de')], { onProgress: p => progress.push(p) });
  assert.deepEqual(progress, [{ done: 1, total: 2 }, { done: 2, total: 2 }]);
  const loaded = await store.load();
  assert.deepEqual([...loaded.keys()].sort(), ['km_sound.mod', 'km_speech1pl.mod']);
  assert.equal(await loaded.get('km_speech1pl.mod').text(), 'abc');
});

test('copy store: a copy that fails half-way is not used, and its pieces are removed', async () => {
  const idb = createFakeIdb({ failPut: key => key.endsWith('km_sound.mod') });
  const store = gf.createCopyStore(idb, { storage: roomy });
  await assert.rejects(store.save([file('km_speech1pl.mod', 'abc'), file('km_sound.mod', 'de')]), { name: 'QuotaExceededError' });
  assert.equal(await store.load(), null);
  assert.deepEqual(idb.keys(DB, 'kv'), []);
});

test('copy store: refuses up front when there is too little space, counting the old copy as free', async () => {
  const space = { quota: 1e12, usage: 0 };
  const store = gf.createCopyStore(createFakeIdb(), { storage: { estimate: async () => space } });
  await store.save([file('km_speech1pl.mod', '0123456789')]);       // an old copy of 10 bytes
  space.quota = 100; space.usage = 95;                              // 5 bytes free, plus the old copy's 10
  await assert.rejects(store.save([file('km_speech1pl.mod', 'x'.repeat(20))]), err => err.name === 'QuotaExceededError' && err.needed === 20);
  assert.ok(await store.load(), 'the old copy stays when the new one is refused');
  await store.save([file('km_speech1pl.mod', 'x'.repeat(15))]);    // 15 <= 5 + 10
  assert.equal(await (await store.load()).get('km_speech1pl.mod').text(), 'x'.repeat(15));
});

test('copy store: a new copy replaces the old one; clear removes it', async () => {
  const idb = createFakeIdb();
  const store = gf.createCopyStore(idb, { storage: roomy });
  await store.save([file('km_speech1pl.mod', 'a'), file('km_speech2pl.mod', 'b')]);
  await store.save([file('km_speech1pl.mod', 'c')]);
  const loaded = await store.load();
  assert.deepEqual([...loaded.keys()], ['km_speech1pl.mod']);
  assert.ok(!idb.keys(DB, 'kv').some(k => k.endsWith('km_speech2pl.mod')), 'the dropped file is deleted');
  await store.clear();
  assert.equal(await store.load(), null);
  assert.deepEqual(idb.keys(DB, 'kv'), []);
});

test('copy store: a copy that is superseded stops before its next file, is not used, and keeps its pieces for the next save', async () => {
  const idb = createFakeIdb();
  const store = gf.createCopyStore(idb, { storage: roomy });
  let stop = false;
  const saving = store.save([file('km_speech1pl.mod', 'a'), file('km_speech2pl.mod', 'b')], {
    shouldStop: () => stop,
    onProgress: () => { stop = true; },
  });
  await assert.rejects(saving, { name: 'AbortError' });
  assert.equal(await store.load(), null);
  assert.ok(!idb.keys(DB, 'kv').some(k => k.endsWith('km_speech2pl.mod')), 'the second file was never written');
});
