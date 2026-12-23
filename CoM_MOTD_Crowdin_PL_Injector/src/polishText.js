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
   * One for the whole page: each text is asked for once.
   * @param {{fetchFn: Function, cookieFn: () => string}} deps  fetchFn: from crowdinRequests
   */
  function createPolishTextService({ fetchFn, cookieFn }) {
    const texts = new Map(); // string's ID -> promise

    async function request(stringId, isUrgent) {
      const headers = { 'X-Requested-With': 'XMLHttpRequest' };
      const token = readCsrfToken(cookieFn());
      if (token) headers['X-Csrf-Token'] = token;
      const res = await fetchFn(buildPolishUrl(stringId), { method: 'GET', credentials: 'same-origin', headers }, { isUrgent });
      const json = res.ok ? await res.json() : null;
      if (!json || json.success === false || !json.data) throw new Error(`Crowdin sent no texts (${res.status})`);
      return extractPolish(json);
    }

    return {
      /**
       * @param {string|null} stringId
       * @param {{isUrgent?: boolean}} [how]  isUrgent: the user is looking at this string
       * @returns {Promise<string|null>} null when the string has no Polish text; rejects when it can't be had, and asks again next time
       */
      get(stringId, { isUrgent = false } = {}) {
        if (!stringId) return Promise.resolve(null);
        if (!texts.has(stringId)) {
          const work = request(stringId, isUrgent);
          work.catch(() => texts.delete(stringId));
          texts.set(stringId, work);
        }
        return texts.get(stringId);
      },
    };
  }

  const api = { PROJECT_ID, TARGET_LANGUAGE_ID, buildPolishUrl, readCsrfToken, extractPolish, createPolishTextService };
  NS.polishText = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
