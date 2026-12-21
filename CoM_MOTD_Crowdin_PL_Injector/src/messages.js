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
    selectFilesInstead: { id: 'select-files', label: 'Select files instead', title: SELECT_HINT },
    selectFiles: { id: 'select-files', label: 'Select files', title: SELECT_HINT },
    allowAccess: { id: 'allow-access', label: 'Allow access' },
    checkAgain: { id: 'check-again', label: 'Check again' },
    retry: { id: 'retry', label: 'Retry' },
    notNow: { id: 'not-now', label: 'Not now', kind: 'link' },
    setup: { id: 'setup', label: 'Set up voice lines', kind: 'link' },
  };

  const status = {
    noFolder({ canPick }) {
      return canPick
        ? {
          message: 'Choose the game folder (…\\steamapps\\common\\TheChroniclesOfMyrtana) to hear the Polish voice lines. ' +
            "Your browser will ask to let crowdin.com view its files: that's this player, and the files are only read, never uploaded. " +
            "If the game is under C:\\Program Files, the browser won't open that folder: use Select files instead.",
          actions: [ACTION.chooseFolder, ACTION.selectFilesInstead, ACTION.notNow],
          tone: 'info',
        }
        : {
          message: "To hear the Polish voice lines, click Select files, open the game's Data folder, press Ctrl+A, then Open. " +
            'This browser forgets the files when the page reloads.',
          actions: [ACTION.selectFiles, ACTION.notNow],
          tone: 'info',
        };
    },
    /** After "Not now": only a quiet link back to the setup. */
    setupLater() {
      return { message: '', tone: 'info', actions: [ACTION.setup] };
    },
    renewAccess() {
      return {
        message: 'Click Allow access to hear the voice lines again. In the browser\'s prompt, choose "Allow on every visit" to skip this next time.',
        actions: [ACTION.allowAccess, ACTION.chooseFolder],
        tone: 'info',
      };
    },
    pickerCancelled() {
      return {
        message: 'No folder chosen. If the browser said the folder contains system files, the game is under Program Files: ' +
          'use Select files instead (open the Data folder, press Ctrl+A; needed again after every page reload), or move the game once: ' +
          'in Steam, right-click it → Properties → Installed Files → Move install folder.',
        actions: [ACTION.chooseFolder, ACTION.selectFilesInstead],
        tone: 'warn',
      };
    },
    /** @param {{canPick: boolean, source?: 'folder'|'files'}} how  where the archives came from */
    forEvaluation({ state, foundSpeech }, { canPick, source = canPick ? 'folder' : 'files' }) {
      const files = source === 'files';
      const again = files ? 'select the files again' : 'click Check again';
      const againAction = files ? ACTION.selectFiles : ACTION.checkAgain;
      switch (state) {
        case 'ready':
          return null;
        case 'dlc-partial':
          return {
            message: `Only ${foundSpeech} of 6 voice archives found. Steam may still be downloading them: ${again} when it's done.`,
            actions: [againAction],
            tone: 'warn',
          };
        case 'dlc-missing':
          return {
            message: 'Polish voice lines aren\'t installed. They\'re a free Steam DLC: right-click the game in Steam → Properties → DLC → tick "Polish voice". ' +
              `When it has downloaded, ${again}.`,
            link: { href: DLC_URL, label: 'Steam DLC page' },
            actions: [againAction],
            tone: 'warn',
          };
        default:
          return files
            ? { message: `These aren't the game's files. ${SELECT_HINT}`, actions: [ACTION.selectFiles], tone: 'warn' }
            : { message: "That's not the game folder. Choose TheChroniclesOfMyrtana (it contains Data and System).", actions: [ACTION.chooseFolder], tone: 'warn' };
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
