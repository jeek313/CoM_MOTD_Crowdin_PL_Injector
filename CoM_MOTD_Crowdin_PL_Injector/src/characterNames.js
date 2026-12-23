// Characters' names in English, Czech and Polish. In the scripts a name is a named constant, and Crowdin has a string
// with that name as its key.
(function (root) {
  'use strict';
  const NS = (root.CoMPL = root.CoMPL || {});

  const AGAIN_AFTER_MS = 60 * 1000; // after a failure

  /** @param {{strings: {load: Function, get: Function, polishOf: Function}, now?: () => number}} deps  strings: from crowdinStrings */
  function create({ strings, now = Date.now }) {
    const known = new Map();   // name's key -> {en, cs, pl}, '' where Crowdin has nothing
    const loading = new Map(); // name's key -> promise of whether it is a name we didn't have

    const asked = new Set();     // names' keys that need no more requests
    const failedAt = new Map();  // name's key -> when

    async function loadOne(key) {
      let isNew = false;
      try {
        await strings.load([key]);
        const string = strings.get(key);
        if (string) {
          const name = { en: string.en, cs: string.cs, pl: '' };
          known.set(key, name);
          isNew = true;
          name.pl = (await strings.polishOf(string.id)) || '';
        }
        asked.add(key);
      } catch (err) {
        if (err.code !== 'paused') failedAt.set(key, now()); // in a pause nothing is sent, so asking costs nothing
      }
      return isNew;
    }

    function ask(key) {
      if (asked.has(key) || now() - failedAt.get(key) < AGAIN_AFTER_MS) return false;
      if (!loading.has(key)) loading.set(key, loadOne(key).finally(() => loading.delete(key)));
      return loading.get(key);
    }

    return {
      /** What is known now; the game's own name where Crowdin's isn't. */
      of(person) {
        const { en, cs, pl } = known.get(person.nameKey) || {};
        return { en: en || person.name, cs: cs || person.name, pl: pl || person.name };
      },
      /** @returns {Promise<boolean>} whether there is a name that wasn't known before; never rejects */
      async load(people) {
        const keys = new Set(people.map(p => p && p.nameKey).filter(Boolean));
        return (await Promise.all([...keys].map(ask))).some(Boolean);
      },
    };
  }

  const api = { create };
  NS.characterNames = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
