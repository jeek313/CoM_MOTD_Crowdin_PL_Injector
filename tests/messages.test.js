'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const m = require('../CoM_MOTD_Crowdin_PL_Injector/src/messages.js');

const ids = s => (s.actions || []).map(a => a.id);
const SELECT_HINT = "Open the game's Data folder, press Ctrl+A, then Open.";

test('no folder (Chromium) explains the prompt and Program Files before the first pick', () => {
  const s = m.status.noFolder({ canPick: true });
  assert.equal(s.message,
    'Choose the game folder (…\\steamapps\\common\\TheChroniclesOfMyrtana) to hear the Polish voice lines. ' +
    "Your browser will ask to let crowdin.com view its files: that's this player, and the files are only read, never uploaded. " +
    "If the game is under C:\\Program Files, the browser won't open that folder: use Select files instead.");
  assert.deepEqual(ids(s), ['choose-folder', 'select-files', 'not-now']);
  assert.deepEqual(s.actions.map(a => a.label), ['Choose game folder', 'Select files instead', 'Not now']);
  assert.equal(s.actions[1].title, SELECT_HINT);
  assert.equal(s.actions[2].kind, 'link');
  assert.equal(s.tone, 'info');
});

test('no folder (no picker) asks for the files in one step', () => {
  const s = m.status.noFolder({ canPick: false });
  assert.equal(s.message,
    "To hear the Polish voice lines, click Select files, open the game's Data folder, press Ctrl+A, then Open. " +
    'This browser forgets the files when the page reloads.');
  assert.deepEqual(ids(s), ['select-files', 'not-now']);
  assert.equal(s.actions[0].label, 'Select files');
  assert.equal(s.actions[0].title, SELECT_HINT);
});

test('"Not now" leaves just a quiet way back to the setup', () => {
  assert.deepEqual(m.status.setupLater(), {
    message: '', tone: 'info', actions: [{ id: 'setup', label: 'Set up voice lines', kind: 'link' }],
  });
});

test('renew access suggests "Allow on every visit" and offers another folder', () => {
  const s = m.status.renewAccess();
  assert.equal(s.message, 'Click Allow access to hear the voice lines again. In the browser\'s prompt, choose "Allow on every visit" to skip this next time.');
  assert.deepEqual(ids(s), ['allow-access', 'choose-folder']);
  assert.equal(s.tone, 'info');
});

test('picker cancelled explains Program Files and the one-step file selection', () => {
  const c = m.status.pickerCancelled();
  assert.equal(c.message,
    'No folder chosen. If the browser said the folder contains system files, the game is under Program Files: ' +
    "use Select files instead (open the Data folder, press Ctrl+A; needed again after every page reload), or move the game once: " +
    'in Steam, right-click it → Properties → Installed Files → Move install folder.');
  assert.deepEqual(ids(c), ['choose-folder', 'select-files']);
  assert.equal(c.tone, 'warn');
});

test('evaluation states map to the exact copy (folder)', () => {
  const folder = { canPick: true, source: 'folder' };
  assert.equal(m.status.forEvaluation({ state: 'ready', foundSpeech: 6 }, folder), null);

  const notGame = m.status.forEvaluation({ state: 'not-game', foundSpeech: 0 }, folder);
  assert.equal(notGame.message, "That's not the game folder. Choose TheChroniclesOfMyrtana (it contains Data and System).");
  assert.deepEqual(ids(notGame), ['choose-folder']);

  const missing = m.status.forEvaluation({ state: 'dlc-missing', foundSpeech: 0 }, folder);
  assert.equal(missing.message,
    'Polish voice lines aren\'t installed. They\'re a free Steam DLC: right-click the game in Steam → Properties → DLC → tick "Polish voice". ' +
    'When it has downloaded, click Check again.');
  assert.deepEqual(missing.link, { href: 'https://store.steampowered.com/app/1495950', label: 'Steam DLC page' });
  assert.deepEqual(ids(missing), ['check-again']);
  assert.equal(missing.tone, 'warn');

  const partial = m.status.forEvaluation({ state: 'dlc-partial', foundSpeech: 5 }, folder);
  assert.equal(partial.message, "Only 5 of 6 voice archives found. Steam may still be downloading them: click Check again when it's done.");
  assert.deepEqual(ids(partial), ['check-again']);
});

test('evaluation states for selected files ask to select them again', () => {
  const files = { canPick: false, source: 'files' };
  const notGame = m.status.forEvaluation({ state: 'not-game', foundSpeech: 0 }, files);
  assert.equal(notGame.message, "These aren't the game's files. Open the game's Data folder, press Ctrl+A, then Open.");
  assert.deepEqual(notGame.actions.map(a => [a.id, a.label]), [['select-files', 'Select files']]);

  const missing = m.status.forEvaluation({ state: 'dlc-missing', foundSpeech: 0 }, files);
  assert.match(missing.message, /When it has downloaded, select the files again\.$/);
  assert.deepEqual(ids(missing), ['select-files']);

  const partial = m.status.forEvaluation({ state: 'dlc-partial', foundSpeech: 2 }, { canPick: true, source: 'files' });
  assert.equal(partial.message, "Only 2 of 6 voice archives found. Steam may still be downloading them: select the files again when it's done.");
  assert.deepEqual(ids(partial), ['select-files']);
});

test('the source defaults to what the browser can do', () => {
  assert.deepEqual(ids(m.status.forEvaluation({ state: 'dlc-missing', foundSpeech: 0 }, { canPick: true })), ['check-again']);
  assert.deepEqual(ids(m.status.forEvaluation({ state: 'dlc-missing', foundSpeech: 0 }, { canPick: false })), ['select-files']);
});

test('unreadable game files offer Retry and another folder', () => {
  const s = m.status.stale({ canPick: true });
  assert.equal(s.message, "Can't read the game files. Was the game updated, moved or deleted?");
  assert.deepEqual(ids(s), ['retry', 'choose-folder']);
  assert.equal(s.tone, 'warn');
  assert.deepEqual(ids(m.status.stale({ canPick: false })), ['retry']);
});

test('per-line messages: quiet when nothing is wrong', () => {
  assert.deepEqual(m.status.loading(), { message: 'Loading voice lines…', tone: 'info' });
  assert.deepEqual(m.status.noLine('Dia_Fredrik_AfterBastian_Description'), { message: 'Dialogue choice, not voiced.', tone: 'info' });
  assert.deepEqual(m.status.noLine('RecipeName_PickledBeet'), { message: 'No recording for this line.', tone: 'info' });
  assert.deepEqual(m.status.noLine('DIA_X_03_01', { partial: true }), { message: 'No recording found: some voice archives are missing.', tone: 'warn' });
  assert.deepEqual(m.status.playError('DIA_X_03_01', new Error('Unsupported WAV format 0x55')),
    { message: "Couldn't play DIA_X_03_01: Unsupported WAV format 0x55", tone: 'warn' });
  assert.equal(m.POLISH_UNAVAILABLE, 'Polish text unavailable');
});

test('chooseEntry prefers the last voice, else the first entry', () => {
  const entries = [{ voice: 18 }, { voice: 22 }, { voice: 41 }];
  assert.equal(m.chooseEntry(entries, 22), entries[1]);
  assert.equal(m.chooseEntry(entries, 7), entries[0]);
  assert.equal(m.chooseEntry(entries, null), entries[0]);
  assert.equal(m.chooseEntry([], 18), null);
});
