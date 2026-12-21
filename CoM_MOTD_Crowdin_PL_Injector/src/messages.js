// Everything the player says to the user, and the voice-choice rule.
(function (root) {
  'use strict';
  const NS = (root.CoMPL = root.CoMPL || {});

  const DLC_URL = 'https://store.steampowered.com/app/1495950';
  const POLISH_UNAVAILABLE = 'Polish text unavailable';

  // Every status has a tone: 'info' (muted: nothing is wrong) or 'warn' (something needs fixing).
  const SELECT_HINT = "Open the game's Data folder, press Ctrl+A, then Open.";
  const ACTION = {
    chooseFolder: { id: 'choose-folder', label: 'Choose game folder' },
    selectFiles: { id: 'select-files', label: 'Select files', title: SELECT_HINT },
    allowAccess: { id: 'allow-access', label: 'Allow access' },
    checkAgain: { id: 'check-again', label: 'Check again' },
    retry: { id: 'retry', label: 'Retry' },
    notNow: { id: 'not-now', label: 'Not now', kind: 'link' },
    setup: { id: 'setup', label: 'Set up voice lines', kind: 'link' },
  };

  // A status: {title?, message, steps? (numbered), actions?, link?, notes? (smaller, shown under the buttons), tone}. Text may mark
  // button names **bold** and paths `code` (see util.markup); action titles are plain tooltips.
  const status = {
    /** The setup: choose the game folder (no folder picker, as in Firefox: select the Data files). */
    noFolder({ canPick }) {
      const title = '⚠️ Complete setup to hear the Polish voice lines';
      if (!canPick) {
        return {
          title,
          message: '',
          steps: [
            'Click **Select files**.',
            "Open the game's `Data` folder (in Steam: right-click the game → **Manage** → **Browse local files**).",
            'Press **Ctrl+A** to select all the `.mod` files shown, then **Open**.',
          ],
          notes: ["This browser can't keep the files: you'll select them again after every page reload. Chrome, Edge and Brave remember the game folder instead."],
          actions: [ACTION.selectFiles, ACTION.notNow],
          tone: 'info',
        };
      }
      return {
        title,
        message: 'Choose the game folder: `…\\steamapps\\common\\TheChroniclesOfMyrtana`',
        notes: ["Your browser will ask to let crowdin.com view its files: that's this player. The files are only read, never uploaded."],
        actions: [ACTION.chooseFolder, ACTION.notNow],
        tone: 'info',
      };
    },
    /** After "Not now": only a quiet link back to the setup. */
    setupLater() {
      return { message: '', tone: 'info', actions: [ACTION.setup] };
    },
    renewAccess() {
      return {
        message: 'Click **Allow access** to hear the voice lines again.',
        notes: ["In the browser's prompt, choose **Allow on every visit** to skip this next time."],
        actions: [ACTION.allowAccess, ACTION.chooseFolder],
        tone: 'info',
      };
    },
    /**
     * The folder picker came back empty. Browsers refuse folders in Program Files ("contains system files") and the
     * page only sees a cancel, so this assumes that's why. Selected files would be forgotten on every reload, so the
     * way out is moving the game.
     */
    pickerCancelled() {
      return {
        title: 'No folder chosen',
        message: 'Did the browser say the folder "contains system files"? Then the game is in Program Files, which browsers can\'t open. Move it out first:',
        steps: [
          'In Steam, right-click the game → **Properties** → **Installed Files** → **Move install folder**.',
          'Pick a library outside Program Files and wait for Steam to finish moving the game.',
          'Click **Choose game folder** and pick the moved `TheChroniclesOfMyrtana` folder.',
        ],
        notes: ['No other library? Add one first: in Steam, **Settings** → **Storage** → **Add Drive**, with a folder such as `C:\\SteamLibrary`.'],
        actions: [ACTION.chooseFolder, ACTION.notNow],
        tone: 'warn',
      };
    },
    /** @param {{canPick: boolean, source?: 'folder'|'files'}} how  where the archives came from */
    forEvaluation({ state, foundSpeech }, { canPick, source = canPick ? 'folder' : 'files' }) {
      const files = source === 'files';
      const againAction = files ? ACTION.selectFiles : ACTION.checkAgain;
      switch (state) {
        case 'ready':
          return null;
        case 'dlc-partial':
          return {
            message: `Only ${foundSpeech} of 6 voice archives found. Steam may still be downloading them: ${files ? 'select the files again' : 'click **Check again**'} when it's done.`,
            actions: [againAction],
            tone: 'warn',
          };
        case 'dlc-missing':
          return {
            title: "Polish voice lines aren't installed",
            message: "They're a free Steam DLC:",
            steps: [
              'In Steam, right-click the game → **Properties** → **DLC**.',
              'Tick **Polish voice** and let it download.',
              files ? 'Select the files again.' : 'Click **Check again**.',
            ],
            link: { href: DLC_URL, label: 'Steam DLC page' },
            actions: [againAction],
            tone: 'warn',
          };
        default:
          return files
            ? { message: "These aren't the game's files. Open the game's `Data` folder, press **Ctrl+A**, then **Open**.", actions: [ACTION.selectFiles], tone: 'warn' }
            : { message: "That's not the game folder. Choose `TheChroniclesOfMyrtana` (it contains `Data` and `System`).", actions: [ACTION.chooseFolder], tone: 'warn' };
      }
    },
    loading() {
      return { message: 'Loading voice lines…', tone: 'info' };
    },
    /** No recording for the string: quiet, unless voice archives are missing (then it may be one of theirs). */
    noLine(key, { partial = false } = {}) {
      if (partial) return { message: 'No recording found: some voice archives are missing.', tone: 'warn' };
      const choice = /^dia_.*_description$/i.test(String(key || ''));
      return { message: choice ? 'Dialogue choice, not voiced.' : 'No recording for this line.', tone: 'info' };
    },
    playError(fileName, err) {
      return { message: `Couldn't play ${fileName}: ${(err && err.message) || err}`, tone: 'warn' };
    },
    stale({ canPick } = {}) {
      return {
        message: "Can't read the game files. Was the game updated, moved or deleted?",
        actions: canPick ? [ACTION.retry, ACTION.chooseFolder] : [ACTION.retry],
        tone: 'warn',
      };
    },
  };

  /** The entry recorded by the last chosen voice if there is one, else the first. */
  function chooseEntry(entries, lastVoice) {
    if (!entries || !entries.length) return null;
    return entries.find(e => e.voice != null && e.voice === lastVoice) || entries[0];
  }

  const api = { DLC_URL, POLISH_UNAVAILABLE, status, chooseEntry };
  NS.messages = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
