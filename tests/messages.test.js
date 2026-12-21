'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const m = require('../CoM_MOTD_Crowdin_PL_Injector/src/messages.js');

const ids = s => (s.actions || []).map(a => a.id);
const SELECT_HINT = "Open the game's Data folder, press Ctrl+A, then Open.";

test('setup: select the Data files once, in every browser; the browser keeps a copy', () => {
  const s = m.status.noFolder();
  assert.equal(s.title, '⚠️ Complete setup to hear the Polish voice lines');
  assert.equal(s.message, '');
  assert.deepEqual(s.steps, [
    'Click **Select files**.',
    "Open the game's `Data` folder (in Steam: right-click the game → **Manage** → **Browse local files**).",
    'Press **Ctrl+A** to select all the `.mod` files shown, then **Open**.',
  ]);
  assert.deepEqual(s.notes, ['Your browser then keeps a copy of the voice lines (about 2.5 GB) on this computer, so you do this only once, and again after a game update. Nothing is uploaded.']);
  assert.deepEqual(s.actions.map(a => [a.id, a.label, a.kind]), [['select-files', 'Select files', undefined], ['not-now', 'Not now', 'link']]);
  assert.equal(s.actions[0].title, SELECT_HINT);
  assert.equal(s.tone, 'info');
});

test('"Not now" leaves just a quiet way back to the setup', () => {
  assert.deepEqual(m.status.setupLater(), {
    message: '', tone: 'info', actions: [{ id: 'setup', label: 'Set up voice lines', kind: 'link' }],
  });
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

test('evaluation states map to the exact copy, each ending in Select files', () => {
  assert.equal(m.status.forEvaluation({ state: 'ready', foundSpeech: 6 }), null);

  const notGame = m.status.forEvaluation({ state: 'not-game', foundSpeech: 0 });
  assert.equal(notGame.message, "These aren't the game's files. Open the game's `Data` folder, press **Ctrl+A**, then **Open**.");
  assert.deepEqual(notGame.actions.map(a => [a.id, a.label]), [['select-files', 'Select files']]);
  assert.equal(notGame.tone, 'warn');

  const missing = m.status.forEvaluation({ state: 'dlc-missing', foundSpeech: 0 });
  assert.equal(missing.title, "Polish voice lines aren't installed");
  assert.equal(missing.message, "They're a free Steam DLC:");
  assert.deepEqual(missing.steps, [
    'In Steam, right-click the game → **Properties** → **DLC**.',
    'Tick **Polish voice** and let it download.',
    'Select the files again.',
  ]);
  assert.deepEqual(missing.link, { href: 'https://store.steampowered.com/app/1495950', label: 'Steam DLC page' });
  assert.deepEqual(ids(missing), ['select-files']);
  assert.equal(missing.tone, 'warn');

  const partial = m.status.forEvaluation({ state: 'dlc-partial', foundSpeech: 2 });
  assert.equal(partial.message, "Only 2 of 6 voice archives found. Steam may still be downloading them: select the files again when it's done.");
  assert.deepEqual(ids(partial), ['select-files']);
});

test('the saved copy became unreadable (the browser cleared it): select the files again', () => {
  const s = m.status.stale();
  assert.equal(s.message, "Can't read the saved voice lines: your browser may have cleared them. Select the files again.");
  assert.deepEqual(ids(s), ['select-files']);
  assert.equal(s.tone, 'warn');
});

test('per-line messages: quiet when nothing is wrong', () => {
  assert.deepEqual(m.status.loading(), { message: 'Loading voice lines…', tone: 'info' });
  assert.deepEqual(m.status.noLine('Dia_Fredrik_AfterBastian_Description'), { message: 'Dialogue choice, not voiced.', tone: 'info' });
  assert.deepEqual(m.status.noLine('RecipeName_PickledBeet'), { message: 'No recording for this line.', tone: 'info' });
  assert.deepEqual(m.status.noLine('DIA_X_03_01', { partial: true }), { message: 'No recording found: some voice archives are missing.', tone: 'warn' });
  // A dialogue line (…_03_01) without a recording may be new in a game update the copy predates: offer a refresh.
  // Item names and other unvoiced strings don't get the link.
  assert.deepEqual(m.status.noLine('DIA_X_03_01'), {
    message: 'No recording for this line.', tone: 'info',
    actions: [{ id: 'select-files', label: 'Game updated? Select the files again', kind: 'link' }],
  });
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
