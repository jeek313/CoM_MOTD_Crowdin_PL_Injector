// Maps Crowdin string keys to audio entries in the game's archives, including per-voice SVM variants.
(function (root) {
  'use strict';
  const NS = (root.CoMPL = root.CoMPL || {});
  const vdf = NS.vdf || require('./vdf.js');
  const sharedLines = NS.sharedLines || require('./sharedLines.js');

  const SVM_FILE = /^SVM_(\d+)_(.+)\.WAV$/;

  /**
   * @typedef {{name: string, voice: number|null, archive: string, blob: Blob, offset: number, size: number}} VoiceEntry
   */

  function createVoiceIndex() {
    /** @type {Map<string, VoiceEntry>} */
    const byName = new Map();
    /** @type {Map<string, VoiceEntry[]>} */
    const svmByLine = new Map();

    function add(archive, blob, files) {
      for (const f of files) {
        if (byName.has(f.name)) {
          console.debug('[CoM_MOTD_Crowdin_PL_Injector] duplicate', f.name, 'in', archive, '(keeping', byName.get(f.name).archive + ')');
          continue;
        }
        const svm = SVM_FILE.exec(f.name);
        const entry = { name: f.name, voice: svm ? Number(svm[1]) : null, archive, blob, offset: f.offset, size: f.size };
        byName.set(f.name, entry);
        if (svm) {
          const list = svmByLine.get(svm[2]) || [];
          list.push(entry);
          svmByLine.set(svm[2], list);
        }
      }
      for (const list of svmByLine.values()) list.sort((a, b) => a.voice - b.voice);
    }

    /** @returns {VoiceEntry[]} */
    function resolve(key) {
      const normalized = String(key || '').trim().toUpperCase();
      if (!normalized) return [];
      const direct = byName.get(normalized + '.WAV');
      if (direct) return [direct];
      const shared = sharedLines.parse(normalized);
      if (!shared || typeof shared.form === 'number') return [];
      const all = svmByLine.get(shared.name) || [], voices = sharedLines.voicesOf(shared.form);
      const own = all.filter(e => voices.includes(e.voice));
      return own.length ? own : all.slice();
    }

    return {
      add,
      resolve,
      get size() { return byName.size; },
    };
  }

  /** @param {Array<{name: string, blob: Blob}>} archives  in priority order */
  async function buildVoiceIndex(archives) {
    const index = createVoiceIndex();
    const tables = await Promise.all(archives.map(a => vdf.readArchiveIndex(a.blob)));
    archives.forEach((a, i) => index.add(a.name, a.blob, tables[i].files));
    return index;
  }

  /** @param {VoiceEntry} entry */
  async function readEntry(entry) {
    try {
      return await vdf.readEntryBytes(entry.blob, entry);
    } catch (err) {
      if (err && (err.name === 'NotReadableError' || err.name === 'NotFoundError')) {
        const stale = new Error('The game files changed on disk.');
        stale.code = 'stale';
        stale.cause = err;
        throw stale;
      }
      throw err;
    }
  }

  const api = { createVoiceIndex, buildVoiceIndex, readEntry };
  NS.voiceIndex = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
