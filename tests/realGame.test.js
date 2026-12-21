'use strict';
// Runs against the real Archolos install when present (set COM_GAME_DIR to override the default path).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { buildVoiceIndex, readEntry } = require('../CoM_MOTD_Crowdin_PL_Injector/src/voiceIndex.js');
const { decodeWav } = require('../CoM_MOTD_Crowdin_PL_Injector/src/wav.js');

const DEFAULT_DIR = 'D:\\Games\\SteamLibrary\\steamapps\\common\\TheChroniclesOfMyrtana';
const candidate = process.env.COM_GAME_DIR || DEFAULT_DIR;
const dataDir = path.join(candidate, 'Data');
const names = [1, 2, 3, 4, 5, 6].map(n => `KM_Speech${n}PL.mod`).concat('KM_Sound.mod');
const skip = names.every(n => fs.existsSync(path.join(dataDir, n))) ? false : 'Archolos install with voice DLC not found';

test('real archives: index and known lines', { skip }, async () => {
  const archives = await Promise.all(names.map(async name => ({ name, blob: await fs.openAsBlob(path.join(dataDir, name)) })));
  const t0 = Date.now();
  const idx = await buildVoiceIndex(archives);
  assert.ok(Date.now() - t0 < 3000, `index took ${Date.now() - t0} ms`);
  assert.ok(idx.size >= 51000, `size ${idx.size}`);
  assert.equal(idx.resolve('Dia_Fredrik_ArmourSale_03_02')[0].archive, 'KM_Speech2PL.mod');
  assert.ok(idx.resolve('SVM_Common_Guards').length >= 70);
  assert.deepEqual(idx.resolve('SVM_Common_GOLD_850').map(e => e.voice), [18, 22, 41, 54]);
  assert.deepEqual(idx.resolve('SVM_Q406_KESSEL_RUNAWAY_V1').map(e => e.voice), [27]);
  assert.deepEqual(idx.resolve('DIA_SaltWorker_02_HELLO_03_01'), []);

  const d = decodeWav(await readEntry(idx.resolve('Dia_Fredrik_ArmourSale_03_02')[0]));
  assert.equal(d.length, 140811);
  assert.equal(d.sampleRate, 44100);
  const samples = d.channels[0];
  let peak = 0;
  for (const v of samples) peak = Math.max(peak, Math.abs(v));
  assert.ok(peak > 0.05 && peak <= 1, `peak ${peak}`);
  assert.ok(!samples.some(Number.isNaN));
});

const scriptsPath = path.join(dataDir, 'KM_ScriptsCS.mod');
const skipScripts = fs.existsSync(scriptsPath) ? false : 'KM_ScriptsCS.mod not found';

test('real scripts: speakers of known lines', { skip: skipScripts }, async () => {
  const { loadSpeakers, describe } = require('../CoM_MOTD_Crowdin_PL_Injector/src/speakers.js');
  const t0 = Date.now();
  const map = await loadSpeakers([{ name: 'KM_ScriptsCS.mod', blob: await fs.openAsBlob(scriptsPath) }]);
  const took = Date.now() - t0;
  assert.ok(took < 6000, `speakers took ${took} ms`);
  assert.ok(map.lines >= 32000, `lines ${map.lines}`);
  assert.deepEqual(map.speakerOf('DIA_FREDRIK_ARMOURBUY_15_01.WAV'), { name: 'Marvin', instance: 'PC_HERO', isHero: true });
  assert.equal(map.speakerOf('DIA_FREDRIK_ARMOURSALE_03_02.WAV').name, 'Petra');
  assert.equal(map.speakerOf('DIA_FREDRIK_AFTERBASTIAN_KNOWJORN_03_02.WAV').name, 'Petra');
  assert.ok(map.charactersWithVoice(18).includes('Albyn'));
  assert.match(describe({ name: 'SVM_18_GUARDS.WAV', voice: 18 }, map).text, /^Voice 18: .*Albyn/);
  console.log(`speakers: ${map.lines} lines in ${took} ms`);
});
