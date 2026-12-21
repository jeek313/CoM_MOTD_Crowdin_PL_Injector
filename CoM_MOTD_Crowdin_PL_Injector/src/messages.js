// Everything the player says to the user, and the voice-choice rule.
(function (root) {
  'use strict';
  const NS = (root.CoMPL = root.CoMPL || {});

  const DLC_URL = 'https://store.steampowered.com/app/1495950';
  const POLISH_UNAVAILABLE = 'Polish text unavailable';

  const ACTION = {
    chooseFolder: { id: 'choose-folder', label: 'Choose game folder' },
    selectFilesInstead: { id: 'select-files', label: 'Select files instead' },
    selectFiles: { id: 'select-files', label: 'Select files' },
    allowAccess: { id: 'allow-access', label: 'Allow access' },
    retry: { id: 'retry', label: 'Retry' },
  };

  const pickAction = canPick => (canPick ? ACTION.chooseFolder : ACTION.selectFiles);

  const status = {
    noFolder({ canPick }) {
      return canPick
        ? {
          message: 'Choose your game folder to hear voice lines. Usually …\\steamapps\\common\\TheChroniclesOfMyrtana',
          actions: [ACTION.chooseFolder, ACTION.selectFilesInstead],
        }
        : {
          message: "Select the KM_Speech1PL.mod … KM_Speech6PL.mod files from the game's Data folder (needed each time the page loads). " +
            "Include KM_ScriptsCS.mod (or your language's KM_Scripts file) to see who's speaking.",
          actions: [ACTION.selectFiles],
        };
    },
    renewAccess() {
      return { message: 'Allow access to the game folder again.', actions: [ACTION.allowAccess] };
    },
    pickerCancelled() {
      return {
        message: 'No folder chosen. If Chrome said the folder contains system files, the game is under Program Files: ' +
          'select the voice files for this session instead, or move the game to another Steam library ' +
          '(Steam: Properties → Installed Files → Move install folder).',
        actions: [ACTION.chooseFolder, ACTION.selectFilesInstead],
      };
    },
    forEvaluation({ state, foundSpeech }, { canPick }) {
      switch (state) {
        case 'ready':
          return null;
        case 'dlc-partial':
          return { message: `Only ${foundSpeech} of 6 voice archives were found. The voice DLC may still be downloading.`, actions: [] };
        case 'dlc-missing':
          return {
            message: 'Polish voice lines aren\'t installed. They\'re a free DLC on Steam: open the game\'s Properties → DLC and enable "Polish voice".',
            link: { href: DLC_URL, label: 'Steam DLC page' },
            actions: [pickAction(canPick)],
          };
        default:
          return {
            message: "This doesn't look like the Archolos game folder. Pick the folder that contains Data and System.",
            actions: [pickAction(canPick)],
          };
      }
    },
    loading() {
      return { message: 'Loading voice lines…' };
    },
    noLine(key) {
      return { message: `No voice line for this string (${key}).` };
    },
    playError(fileName, err) {
      return { message: `Couldn't play ${fileName}: ${(err && err.message) || err}` };
    },
    stale() {
      return { message: 'The game files changed on disk.', actions: [ACTION.retry] };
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
