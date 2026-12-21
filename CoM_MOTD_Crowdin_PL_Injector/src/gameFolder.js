// Checks the selected game files and keeps a copy of the archives the player needs in the browser's storage, so they
// survive page reloads (browsers can't keep folder access to Program Files, and Firefox has none at all).
(function (root) {
  'use strict';
  const NS = (root.CoMPL = root.CoMPL || {});
  const vdf = NS.vdf || require('./vdf.js');

  const SPEECH_ARCHIVES = [1, 2, 3, 4, 5, 6].map(n => `KM_Speech${n}PL.mod`);
  const SOUND_ARCHIVE = 'KM_Sound.mod';
  const KM_MOD = /^km_.*\.mod$/i;

  const DB_NAME = 'CoM_MOTD_Crowdin_PL_Injector';
  const STORE = 'kv';
  const COPY_KEY = 'gameCopy';                     // what the copy holds: {files: [{name, size}], savedAt}
  const COPY_FILE = name => `gameCopy:${name}`; // one key per archive
  const SCRIPTS = /^km_scripts.*\.mod$/i;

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

  function candidatesFromFiles(files) {
    const map = new Map();
    for (const f of files) if (/\.mod$/i.test(f.name)) map.set(f.name.toLowerCase(), f);
    return map;
  }

  /** What a copy needs: the voice archives, the sound effects and the scripts (who speaks). Not the other 9 GB. */
  function filesToKeep(candidates) {
    const keep = new Set([...SPEECH_ARCHIVES, SOUND_ARCHIVE].map(n => n.toLowerCase()));
    return [...candidates].filter(([name]) => keep.has(name) || SCRIPTS.test(name)).map(([name, blob]) => ({ name, blob }));
  }

  function idbRequest(req) {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  /** Resolves once the transaction has committed: a stored Blob is only written then. */
  function txDone(tx) {
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || Object.assign(new Error('The transaction was aborted.'), { name: 'AbortError' }));
    });
  }

  /** Opens the database on first use and keeps the connection. */
  function lazyDb(idb) {
    let dbPromise = null;
    return () => {
      if (!dbPromise) {
        const open = idb.open(DB_NAME, 1);
        open.onupgradeneeded = () => open.result.createObjectStore(STORE);
        dbPromise = idbRequest(open);
      }
      return dbPromise;
    };
  }

  function quotaError(needed) {
    return Object.assign(new Error(`Not enough storage space for ${needed} bytes.`), { name: 'QuotaExceededError', needed });
  }

  /**
   * A copy of the archives in the browser's storage for this site (crowdin.com), so selected files survive reloads. Saving
   * writes one archive per transaction (progress after each) and the list of files last, so a copy that stops
   * half-way is never used; on failure its pieces are removed. shouldStop() is asked before each file: a copy
   * superseded by a newer choice stops there (AbortError) and leaves its pieces to the next save or clear.
   * @param {{storage?: {estimate(): Promise<{quota: number, usage: number}>}}} opts  navigator.storage, for the space check
   */
  function createCopyStore(idb = root.indexedDB, { storage = root.navigator && root.navigator.storage } = {}) {
    const db = lazyDb(idb);
    async function read(fn) {
      const tx = (await db()).transaction(STORE, 'readonly');
      return idbRequest(fn(tx.objectStore(STORE)));
    }
    async function write(fn) {
      const tx = (await db()).transaction(STORE, 'readwrite');
      fn(tx.objectStore(STORE));
      return txDone(tx);
    }
    async function pieceKeys() {
      return (await read(s => s.getAllKeys())).filter(k => typeof k === 'string' && k.startsWith(COPY_FILE('')));
    }
    async function clear() {
      const keys = await pieceKeys();
      await write(s => { s.delete(COPY_KEY); for (const k of keys) s.delete(k); });
    }
    async function save(files, { onProgress, shouldStop = () => false } = {}) {
      const total = files.reduce((n, f) => n + f.blob.size, 0);
      const old = await read(s => s.get(COPY_KEY));
      const oldSize = old && Array.isArray(old.files) ? old.files.reduce((n, f) => n + (f.size || 0), 0) : 0;
      if (storage && typeof storage.estimate === 'function') {
        const { quota, usage } = await storage.estimate();
        if (Number.isFinite(quota) && Number.isFinite(usage) && quota - usage + oldSize < total) throw quotaError(total);
      }
      try {
        await write(s => s.delete(COPY_KEY));
        const stopIfAsked = () => {
          if (shouldStop()) throw Object.assign(new Error('The copy was superseded.'), { name: 'AbortError' });
        };
        for (let i = 0; i < files.length; i++) {
          stopIfAsked();
          await write(s => s.put(files[i].blob, COPY_FILE(files[i].name)));
          if (onProgress) onProgress({ done: i + 1, total: files.length });
        }
        stopIfAsked();
        const wanted = new Set(files.map(f => COPY_FILE(f.name)));
        const dropped = (await pieceKeys()).filter(k => !wanted.has(k));
        await write(s => {
          for (const k of dropped) s.delete(k);
          s.put({ files: files.map(f => ({ name: f.name, size: f.blob.size })), savedAt: Date.now() }, COPY_KEY);
        });
      } catch (err) {
        if (err && err.name === 'AbortError') throw err;
        try { await clear(); } catch (_) { /* nothing more to do */ }
        throw err && err.name === 'QuotaExceededError' ? quotaError(total) : err;
      }
    }
    /** @returns {Promise<Map<string, Blob>|null>} the archives by lower-cased name, or null without a complete copy */
    async function load() {
      const manifest = await read(s => s.get(COPY_KEY));
      if (!manifest || !Array.isArray(manifest.files) || !manifest.files.length) return null;
      const map = new Map();
      for (const { name } of manifest.files) {
        const blob = await read(s => s.get(COPY_FILE(name)));
        if (!blob) return null;
        map.set(name, blob);
      }
      return map;
    }
    return { save, load, clear };
  }

  const api = {
    SPEECH_ARCHIVES, SOUND_ARCHIVE,
    evaluateArchives, candidatesFromFiles, filesToKeep, createCopyStore,
  };
  NS.gameFolder = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
