'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const m = require('../CoM_MOTD_Crowdin_PL_Injector/src/messages.js');

const ids = s => (s.actions || []).map(a => a.id);
const SELECT_HINT = "Open the game's Data folder, press Ctrl+A, then Open.";

test('no folder, first: ask where the game is (Program Files decides folder or files)', () => {
  const s = m.status.noFolder({ canPick: true });
  assert.equal(s.title, '⚠️ Complete setup to hear the Polish voice lines');
  assert.equal(s.message, 'Where is the game installed?');
  assert.deepEqual(s.notes, [
    "Not sure? In Steam, right-click the game → **Manage** → **Browse local files**: the window's address bar shows where it is. " +
      "Steam's default library is in `C:\\Program Files (x86)\\Steam`.",
  ]);
  assert.deepEqual(s.actions.map(a => [a.id, a.label, a.kind]), [
    ['where-program-files', 'In Program Files', undefined],
    ['where-elsewhere', 'Somewhere else', undefined],
    ['not-now', 'Not now', 'link'],
  ]);
  assert.equal(s.tone, 'info');
});

test('game elsewhere: choose the folder', () => {
  const s = m.status.noFolder({ canPick: true, where: 'elsewhere' });
  assert.equal(s.title, '⚠️ Complete setup to hear the Polish voice lines');
  assert.equal(s.message, 'Choose the game folder: `…\\steamapps\\common\\TheChroniclesOfMyrtana`');
  assert.deepEqual(s.notes, ["Your browser will ask to let crowdin.com view its files: that's this player. The files are only read, never uploaded."]);
  assert.deepEqual(s.actions.map(a => [a.id, a.label, a.kind]), [
    ['choose-folder', 'Choose game folder', undefined],
    ['where-program-files', 'My game is in Program Files', 'link'],
    ['not-now', 'Not now', 'link'],
  ]);
});

test('game in Program Files: exactly which files to select, and how to avoid it', () => {
  const s = m.status.noFolder({ canPick: true, where: 'program-files' });
  assert.equal(s.title, '⚠️ Complete setup to hear the Polish voice lines');
  assert.equal(s.message, "Browsers can't open folders in Program Files, so select the game's files instead:");
  assert.deepEqual(s.steps, [
    'Click **Select files**.',
    'Open `C:\\Program Files (x86)\\Steam\\steamapps\\common\\TheChroniclesOfMyrtana\\Data`.',
    'Press **Ctrl+A** to select all the `.mod` files shown, then **Open**.',
  ]);
  assert.deepEqual(s.notes, [
    'That picks the voice lines (`KM_Speech1PL.mod` to `KM_Speech6PL.mod`) and who speaks them (`KM_Scripts…mod`).',
    'The browser forgets the files when the page reloads. To choose the folder once instead, move the game out of Program Files: ' +
      'in Steam, right-click it → **Properties** → **Installed Files** → **Move install folder**.',
  ]);
  assert.deepEqual(s.actions.map(a => [a.id, a.label, a.kind]), [
    ['select-files', 'Select files', undefined],
    ['where-elsewhere', "My game isn't in Program Files", 'link'],
    ['not-now', 'Not now', 'link'],
  ]);
});

test('no folder picker (Firefox): straight to the file steps', () => {
  const s = m.status.noFolder({ canPick: false });
  assert.equal(s.title, '⚠️ Complete setup to hear the Polish voice lines');
  assert.deepEqual(s.steps, [
    'Click **Select files**.',
    "Open the game's `Data` folder (in Steam: right-click the game → **Manage** → **Browse local files**).",
    'Press **Ctrl+A** to select all the `.mod` files shown, then **Open**.',
  ]);
  assert.deepEqual(s.notes, ['This browser forgets the files when the page reloads.']);
  assert.deepEqual(s.actions.map(a => a.id), ['select-files', 'not-now']);
  assert.equal(s.actions[0].title, SELECT_HINT);
});

test('"Not now" leaves just a quiet way back to the setup', () => {
  assert.deepEqual(m.status.setupLater(), {
    message: '', tone: 'info', actions: [{ id: 'setup', label: 'Set up voice lines', kind: 'link' }],
  });
});

test('renew access suggests "Allow on every visit" and offers another folder', () => {
  const s = m.status.renewAccess();
  assert.equal(s.message, 'Click **Allow access** to hear the voice lines again.');
  assert.deepEqual(s.notes, ['In the browser\'s prompt, choose **Allow on every visit** to skip this next time.']);
  assert.deepEqual(ids(s), ['allow-access', 'choose-folder']);
  assert.equal(s.tone, 'info');
});

test('picker cancelled: Program Files is the likely reason, with its way out', () => {
  const c = m.status.pickerCancelled();
  assert.equal(c.title, 'No folder chosen');
  assert.equal(c.message, 'If the browser said the folder "contains system files", the game is in Program Files, which browsers can\'t open.');
  assert.deepEqual(c.actions.map(a => [a.id, a.label]), [['choose-folder', 'Choose game folder'], ['where-program-files', 'Select files instead']]);
  assert.equal(c.tone, 'warn');
});

test('evaluation states map to the exact copy (folder)', () => {
  const folder = { canPick: true, source: 'folder' };
  assert.equal(m.status.forEvaluation({ state: 'ready', foundSpeech: 6 }, folder), null);

  const notGame = m.status.forEvaluation({ state: 'not-game', foundSpeech: 0 }, folder);
  assert.equal(notGame.message, "That's not the game folder. Choose `TheChroniclesOfMyrtana` (it contains `Data` and `System`).");
  assert.deepEqual(ids(notGame), ['choose-folder']);

  const missing = m.status.forEvaluation({ state: 'dlc-missing', foundSpeech: 0 }, folder);
  assert.equal(missing.title, "Polish voice lines aren't installed");
  assert.equal(missing.message, "They're a free Steam DLC:");
  assert.deepEqual(missing.steps, [
    'In Steam, right-click the game → **Properties** → **DLC**.',
    'Tick **Polish voice** and let it download.',
    'Click **Check again**.',
  ]);
  assert.deepEqual(missing.link, { href: 'https://store.steampowered.com/app/1495950', label: 'Steam DLC page' });
  assert.deepEqual(ids(missing), ['check-again']);
  assert.equal(missing.tone, 'warn');

  const partial = m.status.forEvaluation({ state: 'dlc-partial', foundSpeech: 5 }, folder);
  assert.equal(partial.message, "Only 5 of 6 voice archives found. Steam may still be downloading them: click **Check again** when it's done.");
  assert.deepEqual(ids(partial), ['check-again']);
});

test('evaluation states for selected files ask to select them again', () => {
  const files = { canPick: false, source: 'files' };
  const notGame = m.status.forEvaluation({ state: 'not-game', foundSpeech: 0 }, files);
  assert.equal(notGame.message, "These aren't the game's files. Open the game's `Data` folder, press **Ctrl+A**, then **Open**.");
  assert.deepEqual(notGame.actions.map(a => [a.id, a.label]), [['select-files', 'Select files']]);

  const missing = m.status.forEvaluation({ state: 'dlc-missing', foundSpeech: 0 }, files);
  assert.equal(missing.steps[2], 'Select the files again.');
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
