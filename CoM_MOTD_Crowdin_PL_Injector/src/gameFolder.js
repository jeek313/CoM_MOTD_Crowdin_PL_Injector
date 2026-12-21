// Finds the game's Data folder, checks the voice archives, and remembers the chosen folder.
(function (root) {
  'use strict';
  const NS = (root.CoMPL = root.CoMPL || {});
  const vdf = NS.vdf || require('./vdf.js');

  const SPEECH_ARCHIVES = [1, 2, 3, 4, 5, 6].map(n => `KM_Speech${n}PL.mod`);
  const SOUND_ARCHIVE = 'KM_Sound.mod';
  const KM_MOD = /^km_.*\.mod$/i;

  const DB_NAME = 'CoM_MOTD_Crowdin_PL_Injector';
  const STORE = 'kv';
  const HANDLE_KEY = 'gameFolder';

  async function isValidArchive(blob) {
    if (!blob || blob.size <= vdf.HEADER_SIZE) return false;
    try {
      vdf.parseHeader(await blob.slice(0, vdf.HEADER_SIZE).arrayBuffer());
      return true;
    } catch (_) {
      return false;
    }
  }

  /**
   * @param {Map<string, Blob>} candidates  keyed by lower-cased file name
   * @returns {Promise<{state: 'ready'|'dlc-partial'|'dlc-missing'|'not-game', foundSpeech: number, archives: Array<{name: string, blob: Blob}>}>}
   */
  async function evaluateArchives(candidates) {
    const archives = [];
    for (const name of SPEECH_ARCHIVES) {
      const blob = candidates.get(name.toLowerCase());
      if (await isValidArchive(blob)) archives.push({ name, blob });
    }
    const foundSpeech = archives.length;
    const sound = candidates.get(SOUND_ARCHIVE.toLowerCase());
    if (await isValidArchive(sound)) archives.push({ name: SOUND_ARCHIVE, blob: sound });

    let state;
    if (foundSpeech === SPEECH_ARCHIVES.length) state = 'ready';
    else if (foundSpeech > 0) state = 'dlc-partial';
    else if ([...candidates.keys()].some(k => KM_MOD.test(k))) state = 'dlc-missing';
    else state = 'not-game';
    return { state, foundSpeech, archives: foundSpeech > 0 ? archives : [] };
  }

  async function listChildren(dirHandle) {
    const dirs = new Map();
    let hasKmMod = false;
    for await (const child of dirHandle.values()) {
      if (child.kind === 'directory') dirs.set(child.name.toLowerCase(), child);
      else if (KM_MOD.test(child.name)) hasKmMod = true;
    }
    return { dirs, hasKmMod };
  }

  // From the folder the user picked down to Data: the game folder, or any Steam folder above it.
  const DOWN_TO_DATA = ['steamapps', 'common', 'thechroniclesofmyrtana', 'data'];

  /** Accepts the Data folder, the game folder, or steamapps\common, steamapps or the Steam library above it. */
  async function findDataDir(handle) {
    const top = await listChildren(handle);
    if (top.hasKmMod) return handle;
    for (let start = DOWN_TO_DATA.length - 1; start >= 0; start--) {
      let dir = top.dirs.get(DOWN_TO_DATA[start]);
      for (let i = start + 1; dir && i < DOWN_TO_DATA.length; i++) dir = (await listChildren(dir)).dirs.get(DOWN_TO_DATA[i]);
      if (dir) return dir;
    }
    return null;
  }

  async function candidatesFromDir(dataDir) {
    const map = new Map();
    for await (const child of dataDir.values()) {
      if (child.kind === 'file' && /\.mod$/i.test(child.name)) map.set(child.name.toLowerCase(), await child.getFile());
    }
    return map;
  }

  function candidatesFromFiles(files) {
    const map = new Map();
    for (const f of files) if (/\.mod$/i.test(f.name)) map.set(f.name.toLowerCase(), f);
    return map;
  }

  function idbRequest(req) {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  function createHandleStore(idb = root.indexedDB) {
    let dbPromise = null;
    function db() {
      if (!dbPromise) {
        const open = idb.open(DB_NAME, 1);
        open.onupgradeneeded = () => open.result.createObjectStore(STORE);
        dbPromise = idbRequest(open);
      }
      return dbPromise;
    }
    async function run(mode, fn) {
      const tx = (await db()).transaction(STORE, mode);
      return idbRequest(fn(tx.objectStore(STORE)));
    }
    return {
      save: handle => run('readwrite', s => s.put(handle, HANDLE_KEY)).then(() => undefined),
      load: () => run('readonly', s => s.get(HANDLE_KEY)).then(h => h || null),
      clear: () => run('readwrite', s => s.delete(HANDLE_KEY)).then(() => undefined),
    };
  }

  function supportsFolderPicker(win = root) {
    return !!win && typeof win.showDirectoryPicker === 'function';
  }

  async function pickGameFolder(win = root) {
    try {
      return await win.showDirectoryPicker({ id: 'com-motd-game', mode: 'read' });
    } catch (err) {
      if (err && err.name === 'AbortError') return null;
      throw err;
    }
  }

  async function ensurePermission(handle, { request }) {
    const opts = { mode: 'read' };
    const state = await handle.queryPermission(opts);
    if (state === 'granted' || !request) return state;
    return handle.requestPermission(opts);
  }

  const api = {
    SPEECH_ARCHIVES, SOUND_ARCHIVE,
    evaluateArchives, findDataDir, candidatesFromDir, candidatesFromFiles,
    createHandleStore, supportsFolderPicker, pickGameFolder, ensurePermission,
  };
  NS.gameFolder = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
