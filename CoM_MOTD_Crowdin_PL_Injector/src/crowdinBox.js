// Crowdin's own text box and Save button, as the Dialogue section's box uses them. Writes only into the box of the string
// it is asked for, and saves only that one. Crowdin does the saving, with its checks and messages.
(function (root) {
  'use strict';
  const NS = (root.CoMPL = root.CoMPL || {});

  const isEditable = box => !box.readOnly && !box.disabled;

  /**
   * @param {object} deps
   * @param {Document} deps.doc
   * @param {object} deps.page               crowdinPage
   * @param {{call: Function}} deps.bridge   from lineJump.createBridge
   * @param {(target: object) => boolean} deps.isOwn  whether an element is the extension's
   */
  function create({ doc, page, bridge, isOwn }) {
    let isWatching = false;

    function watch() {
      if (isWatching) return;
      isWatching = true;
      bridge.call('watchSaves').catch(() => { isWatching = false; }); // the next listener asks again
    }

    return {
      /** @returns {{text: string, isEditable: boolean}|null}  null: this string isn't open */
      read(id) {
        const box = page.translationBox(doc, id);
        return box && { text: box.value, isEditable: isEditable(box) };
      },

      /** @returns {boolean} whether the text is in the string's box now */
      write(id, text) {
        const box = page.translationBox(doc, id);
        if (!box || !isEditable(box)) return false;
        if (box.value !== text) {
          box.value = text;
          box.dispatchEvent(new doc.defaultView.Event('input', { bubbles: true })); // as typing does
        }
        return true;
      },

      /** Presses Crowdin's Save. In Side-by-Side that saves every ticked string, so only if no other is ticked. */
      save(id) {
        if (!page.translationBox(doc, id)) return 'unavailable';
        const ticked = page.tickedIds(doc);
        if (ticked.some(other => other !== id)) return 'several';
        const button = page.saveButton(doc);
        if (!button || button.disabled || (page.detectView(doc) === 'side-by-side' && !ticked.length)) return 'unavailable';
        watch();
        button.click();
        return 'pressed';
      },

      /** @param {(id: string) => void} fn  called when Crowdin has saved a string  @returns {() => void} stops it */
      onSaved(fn) {
        const listener = e => {
          let id = null;
          try { id = typeof e.detail === 'string' ? JSON.parse(e.detail) : null; } catch (_) { /* not ours */ }
          if (typeof id === 'string' && /^\d+$/.test(id)) fn(id);
        };
        doc.addEventListener('com-motd-pl:saved', listener);
        watch();
        return () => doc.removeEventListener('com-motd-pl:saved', listener);
      },

      /**
       * Keeps the cursor in an element: whenever Crowdin puts it into one of its text boxes, it comes back. A real click
       * in Crowdin ends that, since the user wants to be there.
       * @param {() => void} onTaken  the user has clicked in Crowdin
       * @returns {{release: () => void}}
       */
      holdFocus(node, onTaken) {
        const onFocus = e => { if (page.isTranslationBox(e.target)) node.focus({ preventScroll: true }); };
        const onPress = e => { if (e.isTrusted && !isOwn(e.target)) { release(); onTaken(); } }; // a jump's own presses aren't trusted
        const release = () => { doc.removeEventListener('focusin', onFocus, true); doc.removeEventListener('mousedown', onPress, true); };
        doc.addEventListener('focusin', onFocus, true);
        doc.addEventListener('mousedown', onPress, true);
        return { release };
      },

      /** Whether Crowdin goes to the next string after saving: the user's "Automatically move to next string" setting. */
      movesOn: () => bridge.call('movesOn').then(value => value === true, () => false),
    };
  }

  const api = { create };
  NS.crowdinBox = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
