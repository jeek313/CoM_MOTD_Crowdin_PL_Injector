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
    whereProgramFiles: { id: 'where-program-files', label: 'In Program Files' },
    whereElsewhere: { id: 'where-elsewhere', label: 'Somewhere else' },
    inProgramFiles: { id: 'where-program-files', label: 'My game is in Program Files', kind: 'link' },
    notInProgramFiles: { id: 'where-elsewhere', label: "My game isn't in Program Files", kind: 'link' },
    useFiles: { id: 'where-program-files', label: 'Select files instead' },
    setup: { id: 'setup', label: 'Set up voice lines', kind: 'link' },
  };

  // A status: {title?, message, steps? (numbered), actions?, link?, notes? (smaller, shown under the buttons), tone}. Text may mark
  // button names **bold** and paths `code` (see util.markup); action titles are plain tooltips.
  const status = {
    /**
     * The setup. With a folder picker it first asks where the game is: browsers can't open folders in Program
     * Files, so those players are walked through selecting the files instead. @param where  the answer, if given
     */
    noFolder({ canPick, where = null }) {
      const title = '⚠️ Complete setup to hear the Polish voice lines';
      const selectSteps = dataStep => [
        'Click **Select files**.',
        dataStep,
        'Press **Ctrl+A** to select all the `.mod` files shown, then **Open**.',
      ];
      if (!canPick) {
        return {
          title,
          message: '',
          steps: selectSteps("Open the game's `Data` folder (in Steam: right-click the game → **Manage** → **Browse local files**)."),
          notes: ['This browser forgets the files when the page reloads.'],
          actions: [ACTION.selectFiles, ACTION.notNow],
          tone: 'info',
        };
      }
      if (where === 'program-files') {
        return {
          title,
          message: "Browsers can't open folders in Program Files, so select the game's files instead:",
          steps: selectSteps('Open `C:\\Program Files (x86)\\Steam\\steamapps\\common\\TheChroniclesOfMyrtana\\Data`.'),
          notes: [
            'That picks the voice lines (`KM_Speech1PL.mod` to `KM_Speech6PL.mod`) and who speaks them (`KM_Scripts…mod`).',
            'The browser forgets the files when the page reloads. To choose the folder once instead, move the game out of Program Files: ' +
              'in Steam, right-click it → **Properties** → **Installed Files** → **Move install folder**.',
          ],
          actions: [ACTION.selectFiles, ACTION.notInProgramFiles, ACTION.notNow],
          tone: 'info',
        };
      }
      if (where === 'elsewhere') {
        return {
          title,
          message: 'Choose the game folder: `…\\steamapps\\common\\TheChroniclesOfMyrtana`',
          notes: ["Your browser will ask to let crowdin.com view its files: that's this player. The files are only read, never uploaded."],
          actions: [ACTION.chooseFolder, ACTION.inProgramFiles, ACTION.notNow],
          tone: 'info',
        };
      }
      return {
        title,
        message: 'Where is the game installed?',
        notes: [
          "Not sure? In Steam, right-click the game → **Manage** → **Browse local files**: the window's address bar shows where it is. " +
            "Steam's default library is in `C:\\Program Files (x86)\\Steam`.",
        ],
        actions: [ACTION.whereProgramFiles, ACTION.whereElsewhere, ACTION.notNow],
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
    pickerCancelled() {
      return {
        title: 'No folder chosen',
        message: 'If the browser said the folder "contains system files", the game is in Program Files, which browsers can\'t open.',
        actions: [ACTION.chooseFolder, ACTION.useFiles],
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
