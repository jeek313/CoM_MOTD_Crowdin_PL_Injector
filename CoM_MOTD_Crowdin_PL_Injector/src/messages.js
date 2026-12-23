// Everything the player says to the user, and the voice-choice rule.
(function (root) {
  'use strict';
  const NS = (root.CoMPL = root.CoMPL || {});

  const DLC_URL = 'https://store.steampowered.com/app/1495950';
  const POLISH_UNAVAILABLE = 'Polish text unavailable';

  // Every status has a tone: 'info' (muted: nothing is wrong) or 'warn' (something needs fixing).
  const SELECT_HINT = "Open the game's Data folder, press Ctrl+A, then Open.";
  const SELECT_AGAIN = "Open the game's `Data` folder, press **Ctrl+A**, then **Open**.";

  const ACTION = {
    selectFiles: { id: 'select-files', label: 'Select files', title: SELECT_HINT },
    notNow: { id: 'not-now', label: 'Not now', kind: 'link' },
    refreshCopy: { id: 'select-files', label: 'Game updated? Select the files again', kind: 'link' },
    setup: { id: 'setup', label: 'Set up voice lines', kind: 'link' },
  };

  // A status: {title?, message, steps? (numbered), actions?, link?, notes? (smaller, shown under the buttons), tone}. Text may mark
  // button names **bold** and paths `code` (see util.markup); action titles are plain tooltips.
  const status = {
    /**
     * The setup, the same in every browser: select the game's Data files once, and the browser keeps a copy of the
     * archives the player needs (browsers can't keep folder access to Program Files, Firefox none at all).
     */
    noFolder() {
      return {
        title: '⚠️ Complete setup to hear the Polish voice lines',
        message: '',
        steps: [
          'Click **Select files**.',
          "Open the game's `Data` folder (in Steam: right-click the game → **Manage** → **Browse local files**).",
          'Press **Ctrl+A** to select all the `.mod` files shown, then **Open**.',
        ],
        notes: ['Your browser then keeps a copy of the voice lines (about 2.5 GB) on this computer, so you do this only once, and again after a game update. Nothing is uploaded.'],
        actions: [ACTION.selectFiles, ACTION.notNow],
        tone: 'info',
      };
    },
    /** After "Not now": only a quiet link back to the setup. */
    setupLater() {
      return { message: '', tone: 'info', actions: [ACTION.setup] };
    },
    /** While the selected archives are copied into the browser's storage (they play meanwhile). */
    copying({ done, total }) {
      return { message: `Saving a copy of the voice lines in your browser: ${done} of ${total} files… They already play.`, tone: 'info' };
    },
    /** @param {{size?: string, error?: string}} why  size: there was no room for that much; error: anything else */
    copyFailed({ size, error }) {
      const message = size
        ? `There's no room for a copy of the voice lines (${size}), so they play only until the page reloads. Free some disk space, then select the files again.`
        : `Couldn't save a copy of the voice lines (${error}), so they play only until the page reloads.`;
      return { message, actions: [ACTION.selectFiles], tone: 'warn' };
    },
    /** What the selected files turned out to be. */
    forEvaluation({ state, foundSpeech }) {
      switch (state) {
        case 'ready':
          return null;
        case 'dlc-partial':
          return {
            message: `Only ${foundSpeech} of 6 voice archives found. Steam may still be downloading them: select the files again when it's done.`,
            actions: [ACTION.selectFiles],
            tone: 'warn',
          };
        case 'dlc-missing':
          return {
            title: "Polish voice lines aren't installed",
            message: "They're a free Steam DLC:",
            steps: [
              'In Steam, right-click the game → **Properties** → **DLC**.',
              'Tick **Polish voice** and let it download.',
              'Select the files again.',
            ],
            link: { href: DLC_URL, label: 'Steam DLC page' },
            actions: [ACTION.selectFiles],
            tone: 'warn',
          };
        default:
          return { message: "These aren't the game's files. " + SELECT_AGAIN, actions: [ACTION.selectFiles], tone: 'warn' };
      }
    },
    loading() {
      return { message: 'Loading voice lines…', tone: 'info' };
    },
    /**
     * No recording for the string: quiet, unless voice archives are missing (then it may be one of theirs). A
     * dialogue line (key ending in _NN_NN) may be new in a game update the copy predates, so it offers a refresh.
     */
    noLine(key, { partial = false } = {}) {
      if (partial) return { message: 'No recording found: some voice archives are missing.', tone: 'warn' };
      const k = String(key || '');
      if (/^dia_.*_description$/i.test(k)) return { message: 'Dialogue choice, not voiced.', tone: 'info' };
      const status = { message: 'No recording for this line.', tone: 'info' };
      if (/_\d+_\d+$/.test(k)) status.actions = [ACTION.refreshCopy];
      return status;
    },
    playError(fileName, err) {
      return { message: `Couldn't play ${fileName}: ${(err && err.message) || err}`, tone: 'warn' };
    },
    /** The saved copy can't be read any more (the browser cleared or evicted its storage). */
    stale() {
      return { message: "Can't read the saved voice lines: your browser may have cleared them. Select the files again.", actions: [ACTION.selectFiles], tone: 'warn' };
    },
  };

  // What the Dialogue section says, in the same format.
  const RETRY = 'retry-texts';
  const dialogue = {
    RETRY,
    LOOKING: 'Looking for this choice…',
    setup: () => ({ message: "Conversations come from the game's files. Complete the setup in the player first.", tone: 'info', actions: [ACTION.selectFiles] }),
    loading: () => ({ message: "Reading the game's conversations…", tone: 'info' }),
    noScripts: () => ({ message: `The game's script file is missing. ${SELECT_AGAIN}`, tone: 'warn', actions: [ACTION.selectFiles] }),
    readFailed: () => ({ message: "Couldn't read the conversations from the game's files. Select them again.", tone: 'warn', actions: [ACTION.selectFiles] }),
    textsFailed: () => ({ message: "Couldn't load the texts.", tone: 'warn', actions: [{ id: RETRY, label: 'Try again' }] }),
    /** @param {number} until  when the extension asks Crowdin again at the earliest */
    paused(until, now = Date.now()) {
      const minutes = Math.max(1, Math.ceil((until - now) / 60000));
      return { message: `Crowdin is turning requests away for now. Try again in ${minutes === 1 ? 'a minute' : `${minutes} minutes`}.`, tone: 'warn', actions: [{ id: RETRY, label: 'Try again' }] };
    },
    jumpFailed: url => ({ message: "Couldn't open this line.", tone: 'warn', link: { href: url, label: 'Open it in a new tab' } }),
  };

  // Under the text box in the Dialogue section.
  const editor = {
    SEVERAL: 'Several strings are selected in Crowdin. Save there, or select only this one.',
    NOT_SAVED: "Crowdin hasn't saved this yet. See its message next to the translation.",
  };

  // The play button's tooltips in Side-by-Side.
  const sideBySide = { PLAY: 'Play the Polish recording', PAUSE: 'Pause', NO_RECORDING: 'No recording', SETUP: 'Complete the setup first: select a line to see how' };

  /** Whether a key is most likely a spoken line's. For when the scripts haven't been read. */
  const looksSpoken = key => /_\d+_\d+$|^SVM_/i.test(String(key || '').trim());

  /** The entry recorded by the last chosen voice if there is one, else the first. */
  function chooseEntry(entries, lastVoice) {
    if (!entries || !entries.length) return null;
    return entries.find(e => e.voice != null && e.voice === lastVoice) || entries[0];
  }

  const api = { DLC_URL, POLISH_UNAVAILABLE, status, dialogue, editor, sideBySide, looksSpoken, chooseEntry };
  NS.messages = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
