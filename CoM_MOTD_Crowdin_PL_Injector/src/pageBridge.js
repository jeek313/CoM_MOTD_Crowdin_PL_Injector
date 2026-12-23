// Runs in the page's own world, the only script of the extension that does. It lets the others open a file, go to a page
// of the strings list, and learn what the list shows, when a translation was saved, and whether Crowdin then moves on.
(function () {
  'use strict';
  const isNumber = value => /^[1-9]\d*$/.test(String(value));

  /**
   * @param {EventTarget} doc
   * @param {() => object} getCrowdin  Crowdin's global object
   * @param {() => Function} getJQuery the page's jQuery: Crowdin reports a saved translation through it only
   */
  function install(doc, getCrowdin, getJQuery) {
    /** Passes on the ID of every string Crowdin has saved, however often it is asked to. */
    function watchSaves() {
      const event = 'update_translation.com-motd-pl';
      getJQuery()(doc).off(event).on(event, (_, result) => {
        const id = result && result.translation_id;
        if (isNumber(id)) doc.dispatchEvent(new CustomEvent('com-motd-pl:saved', { detail: JSON.stringify(String(id)) }));
      });
      return true;
    }

    const methods = new Map([
      ['openFile', fileId => { if (!isNumber(fileId)) throw new Error('not a file'); getCrowdin().plugins.open_file.changeFile(Number(fileId)); }],
      ['goPage', n => { if (!isNumber(n)) throw new Error('not a page'); return getCrowdin().phrases.go_page(Number(n)) !== false; }],
      ['listParams', () => {
        const params = getCrowdin().phrases.buildPhrasesRequestParams();
        return Object.fromEntries(Object.entries(params).filter(([, v]) => v !== null && v !== undefined && typeof v !== 'object' && typeof v !== 'function'));
      }],
      ['watchSaves', watchSaves],
      ['movesOn', () => ((getCrowdin().user || {}).settings || {}).editor_auto_move_next_string === true],
    ]);
    doc.addEventListener('com-motd-pl:call', e => {
      let call = null;
      try { call = typeof e.detail === 'string' ? JSON.parse(e.detail) : null; } catch (_) { /* not ours */ }
      if (!call || !call.id) return;
      const reply = { id: call.id, ok: false, value: null };
      try {
        const method = methods.get(call.method);
        if (method) { reply.value = method(call.arg) ?? null; reply.ok = true; }
      } catch (_) { /* Crowdin changed, or a bad argument: not ok */ }
      doc.dispatchEvent(new CustomEvent('com-motd-pl:reply', { detail: JSON.stringify(reply) }));
    });
  }

  // `crowdin` may be a global that isn't a property of window.
  if (typeof document === 'object') install(document, () => (typeof crowdin === 'undefined' ? undefined : crowdin), () => window.jQuery); // eslint-disable-line no-undef
  else module.exports = { install };
})();
