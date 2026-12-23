// The strings of a conversation from Crowdin: English, current Czech and approval, and Polish when asked. Read-only.
(function (root) {
  'use strict';
  const NS = (root.CoMPL = root.CoMPL || {});
  const polishText = NS.polishText || require('./polishText.js');

  const ENDPOINT = '/backend/phrases';
  const PAGE_SIZE = 100;
  const FRESH_MS = 5 * 60 * 1000;
  const AT_ONCE = 4; // requests of one kind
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

  /** What to search for to get all strings of some conversations: the keys without their endings, the fewest that do. */
  function prefixesFor(keys) {
    const all = new Map();
    for (const key of keys) {
      const prefix = String(key).trim().replace(CHOICE_KEY, '').replace(/(_\d+)+$/, '');
      if (prefix && !all.has(normalize(prefix))) all.set(normalize(prefix), prefix);
    }
    return [...all].filter(([name]) => ![...all.keys()].some(other => other !== name && name.startsWith(other))).map(([, prefix]) => prefix);
  }

  /** The Crowdin string of a choice or topic: the first of its possible names that exists, else its spoken twin. */
  function resolve(links, get) {
    if (!links) return null;
    for (const name of links.names) { const found = get(name); if (found) return found; }
    return links.sameAsLine ? get(links.sameAsLine) : null;
  }

  /** Runs a few jobs at a time, the others when their turn comes. */
  function createQueue() {
    const waiting = [];
    let running = 0;
    function next() {
      while (running < AT_ONCE && waiting.length) {
        running++;
        waiting.shift()().finally(() => { running--; next(); });
      }
    }
    return job => new Promise((resolve, reject) => {
      waiting.push(async () => { try { resolve(await job()); } catch (err) { reject(err); } });
      next();
    });
  }

  /**
   * @param {object} deps
   * @param {Function} deps.fetchFn
   * @param {() => string} deps.cookieFn
   * @param {{get: (id: string) => Promise<{text: string|null, source: string}>}} deps.polish  from polishText
   * @param {() => number} [deps.now]
   */
  function create({ fetchFn, cookieFn, polish, now = Date.now }) {
    const byKey = new Map(), byId = new Map();
    const loadedAt = new Map();  // prefix -> when
    const loading = new Map();   // prefix -> promise
    const czech = new Map();     // Czech text -> promise of the choices that have it
    const polishTexts = new Map(); // string's ID -> promise
    const searches = createQueue(), polishRequests = createQueue();

    function remember(s) {
      byId.set(s.id, s);
      const known = byKey.get(normalize(s.key));
      if (!known || known.id === s.id) byKey.set(normalize(s.key), s); // a key used in two files: the first one counts
    }

    async function request(fields) {
      const headers = { 'X-Requested-With': 'XMLHttpRequest', 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' };
      const token = polishText.readCsrfToken(cookieFn());
      if (token) headers['X-Csrf-Token'] = token;
      const res = await fetchFn(ENDPOINT, { method: 'POST', credentials: 'same-origin', headers, body: new URLSearchParams(fields).toString() });
      if (!res || !res.ok) throw new Error(`Crowdin answered ${res ? res.status : 'nothing'}`);
      const json = await res.json();
      const phrases = json && json.data && json.data.phrases;
      if (!phrases || typeof phrases !== 'object') throw new Error('Crowdin sent no strings');
      return Object.values(phrases).filter(p => p && p.id && p.key).map(toString);
    }

    const search = (query, page, isExact = false) => searches(() => request({
      project_id: polishText.PROJECT_ID, target_language_id: polishText.TARGET_LANGUAGE_ID, file_id: 'all', filter: 'all', custom_filter: '', query,
      search_option: 0, case_sensitive: 0, search_full_match: 0, search_strict: isExact ? 1 : 0, show_contextual_strings: 0, page, request: 1,
    }));

    /** Every string found, or an error: never only some of the pages. */
    async function searchAll(query, isExact) {
      const found = new Map();
      for (let page = 1; ; page++) {
        const strings = await search(query, page, isExact), before = found.size;
        for (const s of strings) found.set(s.id, s);
        if (strings.length < PAGE_SIZE || found.size === before) return [...found.values()];
      }
    }

    function loadPrefix(prefix, force) {
      const name = normalize(prefix);
      if (loading.has(name)) return loading.get(name);
      if (!force && loadedAt.has(name) && now() - loadedAt.get(name) < FRESH_MS) return null;
      const work = searchAll(prefix).then(strings => {
        strings.forEach(remember);
        loadedAt.set(name, now());
      }).finally(() => loading.delete(name));
      loading.set(name, work);
      return work;
    }

    /** Rejects when Crowdin fails; what was loaded before stays. */
    async function load(prefixes, { force = false } = {}) {
      await Promise.all(prefixes.map(p => loadPrefix(p, force)));
    }

    async function refresh(id) {
      const s = byId.get(id);
      if (s) (await search(s.key, 1)).forEach(remember);
    }

    function findCzech(text) {
      if (!czech.has(text)) {
        const work = searchAll(text, true).then(strings => {
          strings.forEach(remember);
          return strings.filter(s => CHOICE_KEY.test(s.key) && s.cs === text);
        });
        work.catch(() => czech.delete(text));
        czech.set(text, work);
      }
      return czech.get(text);
    }

    function polishOf(id) {
      if (!polishTexts.has(id)) {
        polishTexts.set(id, polishRequests(async () => {
          let text = null;
          try {
            const result = await polish.get(id);
            if (result.source === 'api') text = result.text; // from the page it would be the open string's
          } catch (_) { /* no text */ }
          if (text === null) polishTexts.delete(id);
          return text;
        }));
      }
      return polishTexts.get(id);
    }

    return {
      load,
      refresh,
      findCzech,
      polishOf,
      get: key => byKey.get(normalize(key)) || null,
      byId: id => byId.get(id) || null,
      /** A page of a list as Crowdin would show it, in its order. `params` are Crowdin's own request fields. */
      listPage: (params, page) => request({ ...params, page }),
    };
  }

  const api = { create, prefixesFor, resolve };
  NS.crowdinStrings = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
