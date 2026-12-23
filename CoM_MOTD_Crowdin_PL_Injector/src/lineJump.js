// Selects a string in the Crowdin editor the way a user would: opens its file and list page, then presses its row.
(function (root) {
  'use strict';
  const NS = (root.CoMPL = root.CoMPL || {});
  const util = NS.util || require('./util.js');

  const STEP_MS = 100;
  const LOAD_MS = 8000;  // opening a file or a page takes one to three seconds
  const MOST_PAGES = 8, PAGES_AT_ONCE = 4;

  /** The extension's side of pageBridge.js. Only JSON text crosses: Firefox keeps the worlds' objects apart. */
  function createBridge(doc, { timeoutMs = 3000 } = {}) {
    let calls = 0;
    const name = `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
    return {
      call: (method, arg) => new Promise((resolve, reject) => {
        const id = `${name}-${++calls}`;
        const finish = (settle, value) => { clearTimeout(timer); doc.removeEventListener('com-motd-pl:reply', onReply); settle(value); };
        const timer = setTimeout(() => finish(reject, new Error(`No answer from the page: ${method}`)), timeoutMs);
        function onReply(e) {
          let reply = null;
          try { reply = JSON.parse(e.detail); } catch (_) { return; }
          if (!reply || reply.id !== id) return;
          if (reply.ok) finish(resolve, reply.value); else finish(reject, new Error(`The page can't do that: ${method}`));
        }
        doc.addEventListener('com-motd-pl:reply', onReply);
        doc.dispatchEvent(new CustomEvent('com-motd-pl:call', { detail: JSON.stringify({ id, method, arg }) }));
      }),
    };
  }

  const SUPERSEDED = new Error('superseded');

  /**
   * @param {object} deps
   * @param {Document} deps.doc
   * @param {object} deps.page      crowdinPage
   * @param {{call: Function}} deps.bridge
   * @param {{listPage: Function}} deps.strings  from crowdinStrings
   * @param {(ms: number) => Promise<void>} deps.wait
   * @param {(url: string) => void} deps.onFail  gets a normal link to the string
   * @param {(target: object) => boolean} deps.isOwn  whether an element is the extension's
   */
  function create({ doc, page, bridge, strings, wait, onFail, isOwn }) {
    const guard = util.createLatestGuard();

    /** Calls back when the user clicks or types in Crowdin. Returns how to stop. */
    function watchInput(onInput) {
      const types = ['mousedown', 'keydown'];
      const listener = e => { if (e.isTrusted && !isOwn(e.target)) onInput(); }; // a jump's own presses aren't trusted
      for (const type of types) doc.addEventListener(type, listener, true);
      return () => { for (const type of types) doc.removeEventListener(type, listener, true); };
    }

    /**
     * Gives up as soon as the user does something in Crowdin: a jump can take many seconds, and must not take them
     * away from a string they have picked themselves.
     * @param {{keepsList?: boolean}} [how]  keepsList: the user hasn't asked for this string, so the list they are working
     *   through, with its filter and search, stays. If the string isn't in it, the outcome is 'unlisted', and that's no failure.
     * @returns {Promise<'row'|'page'|'search'|'unlisted'|'failed'|'superseded'|'cancelled'>} how the string was selected
     */
    async function jump(string, { keepsList = false } = {}) {
      const token = guard.next();
      let stopWatching = null, isCancelled = false;
      const cancelled = new Promise(resolve => { stopWatching = watchInput(() => { isCancelled = true; guard.next(); resolve('cancelled'); }); });
      try { return await Promise.race([select(string, token, () => isCancelled, keepsList), cancelled]); } finally { stopWatching(); }
    }

    async function select(string, token, isCancelled, keepsList) {
      const check = () => { if (!guard.isCurrent(token)) throw SUPERSEDED; };
      const press = () => page.pressRow(doc, string.id);
      const isOpen = () => page.openFileId(doc) === string.fileId;

      async function until(isDone) {
        for (let waited = 0; !isDone(); waited += STEP_MS) {
          if (waited >= LOAD_MS) return false;
          await wait(STEP_MS);
          check();
        }
        return true;
      }

      /** The string's page in the list as the user has it filtered and ordered, or null. */
      async function findPage() {
        const params = await bridge.call('listParams');
        for (let first = 1; first <= MOST_PAGES; first += PAGES_AT_ONCE) {
          check();
          const pages = await Promise.all(Array.from({ length: PAGES_AT_ONCE }, (_, i) => strings.listPage(params, first + i)));
          const at = pages.findIndex(list => list.some(s => s.id === string.id));
          if (at >= 0) return first + at;
          if (pages.some(list => !list.length)) return null;
        }
        return null;
      }

      async function throughList() {
        let search = null;
        if (!isOpen()) {
          const before = page.firstRowId(doc);
          await bridge.call('openFile', string.fileId);
          check();
          // The address changes first and the list about a second later. Until then the old file's rows are there.
          if (!await until(isOpen)) return false;
          search = findPage();
          search.catch(() => {}); // awaited below, unless the row turns up first
          await until(() => page.firstRowId(doc) !== before);
          if (press()) return true;
        }
        const n = await (search || findPage());
        check();
        if (n === null) return false;
        await bridge.call('goPage', n);
        check();
        return until(press);
      }

      async function throughSearch() {
        if (page.openFileId(doc) !== null && !isOpen()) return false; // it only finds strings of the open file
        const search = () => page.searchById(doc, string.id);
        if (search()) return until(press);
        // The left panel shows the files. The search is with the strings: show them until it's done.
        const goBack = page.showStrings(doc);
        if (!goBack) return false;
        try { return await until(search) && await until(press); } finally { if (!isCancelled()) goBack(); }
      }

      try {
        // While another file opens, the rows of the one before are still there.
        const isInAll = page.openFileId(doc) === null, isHere = isInAll || isOpen();
        if (isHere && press()) return 'row';
        if (keepsList && isInAll) return 'unlisted';
        try { if (await throughList()) return 'page'; } catch (err) { if (err === SUPERSEDED) throw err; }
        check();
        if (keepsList && isHere) return 'unlisted';
        if (await throughSearch()) return 'search';
      } catch (err) {
        if (err === SUPERSEDED) return 'superseded';
      }
      if (!guard.isCurrent(token)) return 'superseded';
      onFail(page.stringUrl(string));
      return 'failed';
    }

    return { jump };
  }

  const api = { create, createBridge };
  NS.lineJump = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
