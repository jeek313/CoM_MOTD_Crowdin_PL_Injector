// Fetches a string's Polish text the same way the Crowdin editor loads "Other languages" (read-only).
(function (root) {
  'use strict';
  const NS = (root.CoMPL = root.CoMPL || {});

  const PROJECT_ID = '489635';
  const TARGET_LANGUAGE_ID = '9';
  const ENDPOINT = '/backend/suggestions/all_languages';

  function buildPolishUrl(stringId) {
    return `${ENDPOINT}?project_id=${PROJECT_ID}&target_language_id=${TARGET_LANGUAGE_ID}` +
      `&translation_id=${encodeURIComponent(stringId)}&plural_id=-1`;
  }

  function readCsrfToken(cookie) {
    const m = /(?:^|;\s*)csrf_token=([^;]*)/.exec(String(cookie || ''));
    return m ? decodeURIComponent(m[1]) : null;
  }

  function extractPolish(json) {
    if (!json || json.success === false) return null;
    const other = json.data && Array.isArray(json.data.other) ? json.data.other : [];
    const pl = other.find(o => o && o.language_code === 'pl');
    return pl && typeof pl.text === 'string' ? pl.text : null;
  }

  /**
   * @param {{fetchFn: Function, cookieFn: () => string, domFallbackFn: () => (string|null)}} deps
   */
  function createPolishTextService({ fetchFn, cookieFn, domFallbackFn }) {
    const cache = new Map();

    async function fromApi(stringId) {
      try {
        const headers = { 'X-Requested-With': 'XMLHttpRequest' };
        const token = readCsrfToken(cookieFn());
        if (token) headers['X-Csrf-Token'] = token;
        const res = await fetchFn(buildPolishUrl(stringId), { method: 'GET', credentials: 'same-origin', headers });
        if (!res || !res.ok) return null;
        return extractPolish(await res.json());
      } catch (_) {
        return null;
      }
    }

    async function get(stringId) {
      if (!stringId) return { text: null, source: 'none' };
      if (cache.has(stringId)) return { text: cache.get(stringId), source: 'api' };
      const text = await fromApi(stringId);
      if (text !== null) {
        cache.set(stringId, text);
        return { text, source: 'api' };
      }
      let domText = null;
      try { domText = domFallbackFn ? domFallbackFn() : null; } catch (_) { domText = null; }
      return domText ? { text: domText, source: 'dom' } : { text: null, source: 'none' };
    }

    return { get };
  }

  const api = { PROJECT_ID, TARGET_LANGUAGE_ID, buildPolishUrl, readCsrfToken, extractPolish, createPolishTextService };
  NS.polishText = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
