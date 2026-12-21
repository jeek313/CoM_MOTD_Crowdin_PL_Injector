'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildScenario } = require('./helpers/makeDat.js');
const { makeVdf } = require('./helpers/makeVdf.js');
const speakers = require('../CoM_MOTD_Crowdin_PL_Injector/src/speakers.js');

const scenarioBytes = () => buildScenario().builder.build();
const analyzeScenario = () => speakers.analyze(speakers.parseDat(scenarioBytes().buffer, 'windows-1250'));

test('parseDat reads symbols and decodes names from windows-1250', () => {
  const dat = speakers.parseDat(scenarioBytes().buffer, 'windows-1250');
  assert.equal(dat.syms[dat.byName.get('PC_HERO')].name, 'PC_HERO');
  assert.ok(dat.syms.some(s => s.value && s.value[0] === 'Měšťan'));
});

test('hero lines (spoken by "other") belong to Marvin', async () => {
  const map = await analyzeScenario();
  assert.deepEqual(map.speakerOf('DIA_FREDRIK_ARMOURBUY_15_01.WAV'), { name: 'Marvin', instance: 'PC_HERO', isHero: true });
});

test('"self" lines belong to the dialog NPC, also after an early return', async () => {
  const map = await analyzeScenario();
  assert.equal(map.speakerOf('DIA_FREDRIK_ARMOURSALE_03_02.WAV').name, 'Petra');
  assert.equal(map.speakerOf('DIA_FREDRIK_HELLO_03_03.WAV').name, 'Petra');
  assert.equal(map.speakerOf('dia_fredrik_armoursale_03_02.wav').instance, 'NONE_6252_FREDRIK');
});

test('choice and helper functions inherit the dialog NPC', async () => {
  const map = await analyzeScenario();
  assert.equal(map.speakerOf('DIA_FREDRIK_HELLO_CHOICE_03_01.WAV').name, 'Petra');
  assert.equal(map.speakerOf('DIA_FREDRIK_HELPER_03_01.WAV').name, 'Petra');
});

test('an explicitly named speaker and TRIA_Next override "self"', async () => {
  const map = await analyzeScenario();
  assert.equal(map.speakerOf('DIA_FREDRIK_HELLO_03_04.WAV').name, 'Albyn');
  assert.equal(map.speakerOf('TRIA_FREDRIK_ALBYN_03_05.WAV').name, 'Albyn');
});

test('a "self" line outside any dialog has no speaker', async () => {
  const map = await analyzeScenario();
  assert.equal(map.speakerOf('DIA_NOBODY_ORPHAN_03_01.WAV'), null);
  assert.equal(map.speakerOf('DIA_UNKNOWN_03_01.WAV'), null);
});

test('charactersWithVoice lists each name once, in script order', async () => {
  const map = await analyzeScenario();
  assert.deepEqual(map.charactersWithVoice(18), ['Albyn', 'Měšťan']);
  assert.deepEqual(map.charactersWithVoice(99), []);
});

// Since the game's December 2026 update, characters say voice = VOICE_CEZARY_ZAK; instead of voice = 18;
test('a voice set through a named constant counts as its number', async () => {
  const map = await analyzeScenario();
  assert.ok(map.charactersWithVoice(18).includes('Albyn'));
  assert.equal(map.charactersWithVoice(0).length, 0);
});

test('charactersWithVoice leaves out developer test characters', async () => {
  const map = await analyzeScenario();
  assert.deepEqual(map.charactersWithVoice(15), ['Marvin']);
});

test('describe: dialog lines show the speaker, shared lines the voice\'s characters', async () => {
  const map = await analyzeScenario();
  assert.deepEqual(speakers.describe({ name: 'DIA_FREDRIK_ARMOURSALE_03_02.WAV', voice: null }, map), { text: 'Petra', title: 'NONE_6252_FREDRIK' });
  assert.deepEqual(speakers.describe({ name: 'SVM_18_GUARDS.WAV', voice: 18 }, map), { text: 'Voice 18 · Cezary Zak: Albyn, Měšťan', title: 'Albyn, Měšťan' });
  assert.deepEqual(speakers.describe({ name: 'SVM_2_GUARDS.WAV', voice: 2 }, map), { text: 'Voice 2 · Adam Zejmo (badass)', title: '' });
  assert.deepEqual(speakers.describe({ name: 'SVM_99_GUARDS.WAV', voice: 99 }, map), { text: 'Voice 99', title: '' });
  assert.equal(speakers.describe({ name: 'DIA_UNKNOWN_03_01.WAV', voice: null }, map), null);
  assert.equal(speakers.describe({ name: 'X.WAV', voice: null }, null), null);
});

test('describe can leave out the voice number (when the voice switcher already shows it)', async () => {
  const map = await analyzeScenario();
  assert.deepEqual(speakers.describe({ name: 'SVM_18_GUARDS.WAV', voice: 18 }, map, { withVoice: false }), { text: 'Cezary Zak: Albyn, Měšťan', title: 'Albyn, Měšťan' });
  assert.deepEqual(speakers.describe({ name: 'SVM_2_GUARDS.WAV', voice: 2 }, map, { withVoice: false }), { text: 'Adam Zejmo (badass)', title: '' });
  assert.equal(speakers.describe({ name: 'SVM_99_GUARDS.WAV', voice: 99 }, map, { withVoice: false }), null);
  assert.deepEqual(speakers.describe({ name: 'DIA_FREDRIK_ARMOURSALE_03_02.WAV', voice: null }, map, { withVoice: false }), { text: 'Petra', title: 'NONE_6252_FREDRIK' });
});

// The game names each voice after its voice actor (VOICE_CEZARY_ZAK = 18), sometimes with a style.
test('actorOfVoice names the voice actor from the voice constants', async () => {
  const map = await analyzeScenario();
  assert.equal(map.actorOfVoice(18), 'Cezary Zak');
  assert.equal(map.actorOfVoice(2), 'Adam Zejmo (badass)');
  assert.equal(map.actorOfVoice(48), 'Pawel Wierzbicki (old man)');
  assert.equal(map.actorOfVoice(98), null); // VOICE_UNUSED
  assert.equal(map.actorOfVoice(0), null);  // NO_VOICE is not an actor
  assert.equal(map.actorOfVoice(99), null);
});

test('voiceTitle: the tooltip of a voice in the voice list', async () => {
  const map = await analyzeScenario();
  assert.equal(speakers.voiceTitle(18, map), 'Cezary Zak: Albyn, Měšťan');
  assert.equal(speakers.voiceTitle(2, map), 'Adam Zejmo (badass)');
  assert.equal(speakers.voiceTitle(99, map), '');
  assert.equal(speakers.voiceTitle(18, null), '');
});

test('describe shortens long character lists', () => {
  const names = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
  const map = { charactersWithVoice: () => names, speakerOf: () => null };
  assert.deepEqual(speakers.describe({ name: 'SVM_3_X.WAV', voice: 3 }, map), { text: 'Voice 3: A, B, C, D, E, F +2 more', title: names.join(', ') });
});

test('scriptArchives picks the KM_Scripts archives, language-specific ones first', () => {
  const blob = new Blob([]);
  const found = speakers.scriptArchives(new Map([['km_scripts.mod', blob], ['km_speech1pl.mod', blob], ['km_scriptscs.mod', blob]]));
  assert.deepEqual(found.map(a => a.name), ['km_scriptscs.mod', 'km_scripts.mod']);
});

test('encodingFor follows the script language', () => {
  assert.equal(speakers.encodingFor('km_scriptscs.mod'), 'windows-1250');
  assert.equal(speakers.encodingFor('KM_ScriptsPL.mod'), 'windows-1250');
  assert.equal(speakers.encodingFor('km_scriptsru.mod'), 'windows-1251');
  assert.equal(speakers.encodingFor('km_scriptsen.mod'), 'windows-1252');
});

test('loadSpeakers finds GOTHIC.DAT in the first archive that has it', async () => {
  const noDat = new Blob([makeVdf([{ name: 'FIGHT.DAT', data: new Uint8Array([1]) }])]);
  const withDat = new Blob([makeVdf([{ name: 'GOTHIC.DAT', data: scenarioBytes() }])]);
  const map = await speakers.loadSpeakers([{ name: 'km_scripts.mod', blob: noDat }, { name: 'km_scriptscs.mod', blob: withDat }]);
  assert.equal(map.speakerOf('DIA_FREDRIK_ARMOURSALE_03_02.WAV').name, 'Petra');
  assert.equal(await speakers.loadSpeakers([{ name: 'km_scripts.mod', blob: noDat }]), null);
  assert.equal(await speakers.loadSpeakers([]), null);
});
