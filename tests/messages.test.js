'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const m = require('../CoM_MOTD_Crowdin_PL_Injector/src/messages.js');

const ids = s => (s.actions || []).map(a => a.id);

test('no folder (Chromium) offers the picker and the file fallback', () => {
  const s = m.status.noFolder({ canPick: true });
  assert.equal(s.message, 'Choose your game folder to hear voice lines. Usually …\\steamapps\\common\\TheChroniclesOfMyrtana');
  assert.deepEqual(ids(s), ['choose-folder', 'select-files']);
  assert.deepEqual(s.actions.map(a => a.label), ['Choose game folder', 'Select files instead']);
});

test('no folder (no picker) asks for the files', () => {
  const s = m.status.noFolder({ canPick: false });
  assert.equal(s.message, "Select the KM_Speech1PL.mod … KM_Speech6PL.mod files from the game's Data folder (needed each time the page loads). Include KM_ScriptsCS.mod (or your language's KM_Scripts file) to see who's speaking.");
  assert.deepEqual(s.actions, [{ id: 'select-files', label: 'Select files' }]);
});

test('renew access and picker cancelled', () => {
  assert.deepEqual(m.status.renewAccess(), { message: 'Allow access to the game folder again.', actions: [{ id: 'allow-access', label: 'Allow access' }] });
  const c = m.status.pickerCancelled();
  assert.equal(c.message, "No folder chosen. If Chrome said the folder contains system files, the game is under Program Files: select the voice files for this session instead, or move the game to another Steam library (Steam: Properties → Installed Files → Move install folder).");
  assert.deepEqual(ids(c), ['choose-folder', 'select-files']);
});

test('evaluation states map to the exact copy', () => {
  assert.equal(m.status.forEvaluation({ state: 'ready', foundSpeech: 6 }, { canPick: true }), null);

  const notGame = m.status.forEvaluation({ state: 'not-game', foundSpeech: 0 }, { canPick: true });
  assert.equal(notGame.message, "This doesn't look like the Archolos game folder. Pick the folder that contains Data and System.");
  assert.deepEqual(ids(notGame), ['choose-folder']);

  const missing = m.status.forEvaluation({ state: 'dlc-missing', foundSpeech: 0 }, { canPick: true });
  assert.equal(missing.message, 'Polish voice lines aren\'t installed. They\'re a free DLC on Steam: open the game\'s Properties → DLC and enable "Polish voice".');
  assert.deepEqual(missing.link, { href: 'https://store.steampowered.com/app/1495950', label: 'Steam DLC page' });
  assert.deepEqual(ids(missing), ['choose-folder']);

  const partial = m.status.forEvaluation({ state: 'dlc-partial', foundSpeech: 5 }, { canPick: true });
  assert.equal(partial.message, 'Only 5 of 6 voice archives were found. The voice DLC may still be downloading.');
  assert.deepEqual(ids(partial), []);
});

test('without a picker, folder actions become "Select files"', () => {
  const notGame = m.status.forEvaluation({ state: 'not-game', foundSpeech: 0 }, { canPick: false });
  assert.deepEqual(notGame.actions, [{ id: 'select-files', label: 'Select files' }]);
});

test('per-line messages', () => {
  assert.deepEqual(m.status.loading(), { message: 'Loading voice lines…' });
  assert.deepEqual(m.status.noLine('DIA_SaltWorker_02_HELLO_03_01'), { message: 'No voice line for this string (DIA_SaltWorker_02_HELLO_03_01).' });
  assert.deepEqual(m.status.playError('DIA_X_03_01', new Error('Unsupported WAV format 0x55')), { message: "Couldn't play DIA_X_03_01: Unsupported WAV format 0x55" });
  assert.deepEqual(m.status.stale(), { message: 'The game files changed on disk.', actions: [{ id: 'retry', label: 'Retry' }] });
  assert.equal(m.POLISH_UNAVAILABLE, 'Polish text unavailable');
});

test('chooseEntry prefers the last voice, else the first entry', () => {
  const entries = [{ voice: 18 }, { voice: 22 }, { voice: 41 }];
  assert.equal(m.chooseEntry(entries, 22), entries[1]);
  assert.equal(m.chooseEntry(entries, 7), entries[0]);
  assert.equal(m.chooseEntry(entries, null), entries[0]);
  assert.equal(m.chooseEntry([], 18), null);
});
