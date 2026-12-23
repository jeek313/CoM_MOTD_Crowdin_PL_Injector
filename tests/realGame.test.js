'use strict';
// Runs against the real Archolos install when present (set COM_GAME_DIR to override the default path).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { buildVoiceIndex, readEntry } = require('../CoM_MOTD_Crowdin_PL_Injector/src/voiceIndex.js');
const { formatOf, oggInfo } = require('../CoM_MOTD_Crowdin_PL_Injector/src/audio.js');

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
  assert.deepEqual(idx.resolve('DIA_Fredrik_AfterBastian_Description'), []); // dialogue choices are never voiced

  // Since the game's December 2026 update every voice line is Ogg Vorbis under its old .WAV name. The browser
  // decodes it (Node can't), so this only checks what decodeAudio relies on.
  const bytes = await readEntry(idx.resolve('Dia_Fredrik_ArmourSale_03_02')[0]);
  assert.equal(formatOf(bytes), 'ogg');
  assert.deepEqual(oggInfo(bytes), { channels: 1, sampleRate: 44100 });
});

const scriptsPath = path.join(dataDir, 'KM_ScriptsCS.mod');
const skipScripts = fs.existsSync(scriptsPath) ? false : 'KM_ScriptsCS.mod not found';

test('real scripts: speakers of known lines', { skip: skipScripts }, async () => {
  const { analyze, describe } = require('../CoM_MOTD_Crowdin_PL_Injector/src/speakers.js');
  const scriptFile = require('../CoM_MOTD_Crowdin_PL_Injector/src/scriptFile.js');
  const t0 = Date.now();
  const { script } = await scriptFile.load([{ name: 'KM_ScriptsCS.mod', blob: await fs.openAsBlob(scriptsPath) }]);
  const map = await analyze(script);
  const took = Date.now() - t0;
  assert.ok(took < 6000, `speakers took ${took} ms`);
  assert.ok(map.lines >= 32000, `lines ${map.lines}`);
  assert.deepEqual(map.speakerOf('DIA_FREDRIK_ARMOURBUY_15_01.WAV'), { name: 'Marvin', instance: 'PC_HERO', isHero: true, nameKey: 'NPCNAME_HERO' });
  assert.equal(map.speakerOf('DIA_FREDRIK_ARMOURSALE_03_02.WAV').name, 'Petra');
  assert.equal(map.speakerOf('DIA_FREDRIK_AFTERBASTIAN_KNOWJORN_03_02.WAV').name, 'Petra');
  assert.ok(map.charactersWithVoice(18).includes('Albyn'));
  assert.match(describe({ name: 'SVM_18_GUARDS.WAV', voice: 18 }, map).text, /^Voice 18 · Cezary Zak: .*Albyn/);
  console.log(`speakers: ${map.lines} lines in ${took} ms`);
});
