// Characters' names in English, Czech and Polish. In the scripts a name is a named constant, and Crowdin has a string
// with that name as its key.
(function (root) {
  'use strict';
  const NS = (root.CoMPL = root.CoMPL || {});

  /** @param {{strings: {load: Function, get: Function, polishOf: Function}}} deps  strings: from crowdinStrings */
  function create({ strings }) {
    const known = new Map();   // name's key -> {en, cs, pl}, '' where Crowdin has nothing
    const loading = new Map(); // name's key -> promise of whether it is a name we didn't have

    async function loadOne(key) {
      await strings.load([key]);
      const string = strings.get(key);
      known.set(key, string ? { en: string.en, cs: string.cs, pl: (await strings.polishOf(string.id)) || '' } : null);
      return !!string;
    }

    function ask(key) {
      if (known.has(key)) return false;
      if (!loading.has(key)) loading.set(key, loadOne(key).catch(() => false).finally(() => loading.delete(key))); // failed: asked again next time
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
