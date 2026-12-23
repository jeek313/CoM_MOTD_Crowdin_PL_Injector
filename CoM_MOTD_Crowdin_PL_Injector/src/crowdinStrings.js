// The strings of a conversation from Crowdin: English, current Czech and approval, and Polish when asked. Read-only.
(function (root) {
  'use strict';
  const NS = (root.CoMPL = root.CoMPL || {});
  const polishText = NS.polishText || require('./polishText.js');
  const sharedLines = NS.sharedLines || require('./sharedLines.js');

  const ENDPOINT = '/backend/phrases';
  const SHARED_FILE_ID = 16158; // svm.d.json, with the lines many characters share
  const PAGE_SIZE = 100, MOST_PAGES = 5; // no conversation has so many strings: something is wrong with the search
  const FRESH_MS = 5 * 60 * 1000;
  const AT_ONCE = 4; // of one kind; those still waiting here can be dropped
  const CHOICE_KEY = /_(Choice|Description)\s*$/i;

  const normalize = key => String(key || '').trim().toUpperCase();

  const CODES = { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&', nbsp: '\u00a0' };
  /** Crowdin sends the English text HTML-escaped (but not the Czech one). */
  const unescapeHtml = text => String(text || '').replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (code, decimal, hex, name) => {
    if (name) return CODES[name.toLowerCase()] ?? code;
    const n = decimal ? Number(decimal) : parseInt(hex, 16);
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : code;
  });

  function toString(p) {
    const status = p.is_fully_approved ? 'approved' : p.is_fully_translated ? 'translated' : 'untranslated';
    return { id: String(p.id), key: String(p.key).trim(), fileId: String(p.file_id), en: unescapeHtml(p.text), cs: p.top_suggestion_text || '', status };
  }

  /**
   * What to search for to get all strings of some conversations: the keys without their endings, the fewest that do.
   * A line many characters share goes by its name, marked as in the scripts: $WEATHER.
   */
  function prefixesFor(keys) {
    const all = new Map();
    for (const key of keys) {
      const shared = sharedLines.parse(key);
      const prefix = (shared ? `$${shared.name}` : String(key).trim()).replace(CHOICE_KEY, '').replace(/(_\d+)+$/, '');
      if (prefix && !all.has(normalize(prefix))) all.set(normalize(prefix), prefix);
    }
    const names = [...all.keys()];
    const isCovered = name => names.some(other => other !== name && (name.startsWith(other) || (name[0] === '$' && name.startsWith(other, 1))));
    return names.filter(name => !isCovered(name)).map(name => all.get(name));
  }

  /** The Crowdin string of a choice or topic: the first of its possible names that exists, else its spoken twin. */
  function resolve(links, get) {
    if (!links) return null;
    for (const name of links.names) { const found = get(name); if (found) return found; }
    return links.sameAsLine ? get(links.sameAsLine) : null;
  }

  /** Runs a few jobs at a time, the others when their turn comes. `clear` rejects those still waiting. */
  function createQueue() {
    const waiting = [];
    let running = 0;
    function next() {
      while (running < AT_ONCE && waiting.length) {
        running++;
        waiting.shift().run().finally(() => { running--; next(); });
      }
    }
    return {
      add: job => new Promise((resolve, reject) => {
        waiting.push({ run: async () => { try { resolve(await job()); } catch (err) { reject(err); } }, reject });
        next();
      }),
      clear: () => { for (const { reject } of waiting.splice(0)) reject(cancelled()); },
    };
  }
  const cancelled = () => Object.assign(new Error('cancelled'), { code: 'cancelled' });

  /**
   * @param {object} deps
   * @param {Function} deps.fetchFn                                             from crowdinRequests
   * @param {() => string} deps.cookieFn
   * @param {{get: (id: string) => Promise<string|null>}} deps.polish  from polishText
   * @param {() => number} [deps.now]
   */
  function create({ fetchFn, cookieFn, polish, now = Date.now }) {
    const byKey = new Map(), byId = new Map();
    const byShared = new Map();  // a shared line's name -> its strings by ID
    const loadedAt = new Map();  // prefix -> when
    const loading = new Map();   // prefix -> promise
    const czech = new Map();     // Czech text -> promise of the choices that have it
    const polishTexts = new Map(); // string's ID -> promise
    const searches = createQueue(), polishRequests = createQueue();
    let cancels = 0;

    function remember(s) {
      byId.set(s.id, s);
      const known = byKey.get(normalize(s.key));
      if (!known || known.id === s.id) byKey.set(normalize(s.key), s); // a key used in two files: the first one counts
      const shared = sharedLines.parse(s.key);
      if (!shared) return;
      if (!byShared.has(shared.name)) byShared.set(shared.name, new Map());
      byShared.get(shared.name).set(s.id, s);
    }

    async function request(fields, isUrgent = false) {
      const headers = { 'X-Requested-With': 'XMLHttpRequest', 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' };
      const token = polishText.readCsrfToken(cookieFn());
      if (token) headers['X-Csrf-Token'] = token;
      const res = await fetchFn(ENDPOINT, { method: 'POST', credentials: 'same-origin', headers, body: new URLSearchParams(fields).toString() }, { isUrgent });
      if (!res || !res.ok) throw new Error(`Crowdin answered ${res ? res.status : 'nothing'}`);
      const json = await res.json();
      const phrases = json && json.data && json.data.phrases;
      if (!phrases || typeof phrases !== 'object') throw new Error('Crowdin sent no strings');
      return Object.values(phrases).filter(p => p && p.id && p.key).map(toString);
    }

    const search = (query, page, { isExact = false, fileId = 'all' } = {}) => searches.add(() => request({
      project_id: polishText.PROJECT_ID, target_language_id: polishText.TARGET_LANGUAGE_ID, file_id: fileId, filter: 'all', custom_filter: '', query,
      search_option: 0, case_sensitive: 0, search_full_match: 0, search_strict: isExact ? 1 : 0, show_contextual_strings: 0, page, request: 1,
    }));

    /** Every string found, or an error: never only some of the pages. */
    async function searchAll(query, opts) {
      const found = new Map(), before = cancels;
      for (let page = 1; page <= MOST_PAGES; page++) {
        if (cancels !== before) throw cancelled();
        const strings = await search(query, page, opts), known = found.size;
        for (const s of strings) found.set(s.id, s);
        if (strings.length < PAGE_SIZE || found.size === known) return [...found.values()];
      }
      throw new Error(`Crowdin found more than ${MOST_PAGES * PAGE_SIZE} strings for ${query}`);
    }

    function loadPrefix(prefix, force) {
      const name = normalize(prefix);
      if (loading.has(name)) return loading.get(name);
      if (!force && loadedAt.has(name) && now() - loadedAt.get(name) < FRESH_MS) return null;
      const searching = prefix[0] === '$' ? searchAll(prefix.slice(1), { fileId: SHARED_FILE_ID }) : searchAll(prefix);
      const work = searching.then(strings => {
        strings.forEach(remember);
        loadedAt.set(name, now());
      }).finally(() => forget(loading, name, work));
      loading.set(name, work);
      return work;
    }

    /** Unless it has been asked for again since. */
    const forget = (map, name, work) => { if (map.get(name) === work) map.delete(name); };

    /** Drops every request that hasn't been sent. What they were for can be asked for again at once. */
    function cancel() {
      cancels++;
      for (const map of [loading, czech, polishTexts]) map.clear();
      searches.clear();
      polishRequests.clear();
    }

    /** Rejects when Crowdin fails, or after `cancel`; what was loaded before stays. */
    async function load(prefixes, { force = false } = {}) {
      await Promise.all(prefixes.map(p => loadPrefix(p, force)));
    }

    async function refresh(id) {
      const s = byId.get(id);
      if (s) (await search(s.key, 1)).forEach(remember);
    }

    function findCzech(text) {
      if (!czech.has(text)) {
        const work = searchAll(text, { isExact: true }).then(strings => {
          strings.forEach(remember);
          return strings.filter(s => CHOICE_KEY.test(s.key) && s.cs === text);
        });
        work.catch(() => forget(czech, text, work));
        czech.set(text, work);
      }
      return czech.get(text);
    }

    /** Null when there is none. Rejects when it can't be had, or after `cancel`; it can be asked for again. */
    function polishOf(id) {
      if (!polishTexts.has(id)) {
        const work = polishRequests.add(() => polish.get(id));
        work.catch(() => forget(polishTexts, id, work));
        polishTexts.set(id, work);
      }
      return polishTexts.get(id);
    }

    return {
      load,
      refresh,
      findCzech,
      polishOf,
      cancel,
      get: key => byKey.get(normalize(key)) || null,
      /** The string of a line from the dialogue index. `selectedId`: the string to prefer when several would do. */
      getLine: (line, selectedId = null) => (line.shared ? sharedLines.pick([...(byShared.get(line.shared) || new Map()).values()], line, selectedId) : byKey.get(normalize(line.key)) || null),
      byId: id => byId.get(id) || null,
      /** A page of a list as Crowdin would show it, in its order, for a jump. `params` are Crowdin's own request fields. */
      listPage: (params, page) => request({ ...params, page }, true),
    };
  }

  const api = { create, prefixesFor, resolve };
  NS.crowdinStrings = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
