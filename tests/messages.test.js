'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const m = require('../CoM_MOTD_Crowdin_PL_Injector/src/messages.js');

const ids = s => (s.actions || []).map(a => a.id);
const SELECT_HINT = "Open the game's Data folder, press Ctrl+A, then Open.";

test('no folder (Chromium): choose the game folder straight away, no talk of Program Files', () => {
  const s = m.status.noFolder({ canPick: true });
  assert.equal(s.title, '⚠️ Complete setup to hear the Polish voice lines');
  assert.equal(s.message, 'Choose the game folder: `…\\steamapps\\common\\TheChroniclesOfMyrtana`');
  assert.deepEqual(s.notes, ["Your browser will ask to let crowdin.com view its files: that's this player. The files are only read, never uploaded."]);
  assert.deepEqual(s.actions.map(a => [a.id, a.label, a.kind]), [
    ['choose-folder', 'Choose game folder', undefined],
    ['not-now', 'Not now', 'link'],
  ]);
  assert.equal(s.tone, 'info');
});

test('no folder picker (Firefox): straight to the file steps', () => {
  const s = m.status.noFolder({ canPick: false });
  assert.equal(s.title, '⚠️ Complete setup to hear the Polish voice lines');
  assert.deepEqual(s.steps, [
    'Click **Select files**.',
    "Open the game's `Data` folder (in Steam: right-click the game → **Manage** → **Browse local files**).",
    'Press **Ctrl+A** to select all the `.mod` files shown, then **Open**.',
  ]);
  assert.deepEqual(s.notes, ["Your browser then keeps a copy of the voice lines (about 2.5 GB), so you do this only once, and again after a game update."]);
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

test('picker came back empty: Program Files, so select the files (kept as a copy) or move the game', () => {
  const c = m.status.pickerCancelled();
  assert.equal(c.title, 'No folder chosen');
  assert.equal(c.message, 'Did the browser say the folder "contains system files"? Then the game is in Program Files, which browsers can\'t open. Select its files instead:');
  assert.deepEqual(c.steps, [
    'Click **Select files**.',
    "Open the game's `Data` folder: `C:\\Program Files (x86)\\Steam\\steamapps\\common\\TheChroniclesOfMyrtana\\Data` in a default Steam install.",
    'Press **Ctrl+A** to select all the `.mod` files shown, then **Open**.',
  ]);
  assert.deepEqual(c.notes, [
    "Your browser then keeps a copy of the voice lines (about 2.5 GB), so you do this only once, and again after a game update.",
    'Or move the game out of Program Files (in Steam: right-click it → **Properties** → **Installed Files** → **Move install folder**) and choose its folder: no copy, and game updates need nothing from you.',
  ]);
  assert.deepEqual(c.actions.map(a => [a.id, a.label, a.kind]), [
    ['select-files', 'Select files', undefined], ['choose-folder', 'Choose game folder', undefined], ['not-now', 'Not now', 'link'],
  ]);
  assert.equal(c.tone, 'warn');
});

test('copy: progress while the browser saves the voice lines', () => {
  assert.deepEqual(m.status.copying({ done: 2, total: 9 }), {
    message: 'Saving a copy of the voice lines in your browser: 2 of 9 files… They already play.', tone: 'info',
  });
});

test('copy failed: no room, or another error; the lines play until the page reloads', () => {
  const room = m.status.copyFailed({ size: '2.5 GB' });
  assert.equal(room.message, "There's no room for a copy of the voice lines (2.5 GB), so they play only until the page reloads. Free some disk space, then select the files again.");
  assert.deepEqual(ids(room), ['select-files']);
  assert.equal(room.tone, 'warn');
  const other = m.status.copyFailed({ error: 'boom' });
  assert.equal(other.message, "Couldn't save a copy of the voice lines (boom), so they play only until the page reloads.");
  assert.deepEqual(ids(other), ['select-files']);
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
  // From a copy, a missing recording may be a new line from a game update: offer to refresh the copy.
  assert.deepEqual(m.status.noLine('DIA_X_03_01', { copy: true }), {
    message: 'No recording for this line.', tone: 'info',
    actions: [{ id: 'select-files', label: 'Game updated? Select the files again', kind: 'link' }],
  });
  assert.deepEqual(m.status.noLine('Dia_X_Description', { copy: true }), { message: 'Dialogue choice, not voiced.', tone: 'info' });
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
