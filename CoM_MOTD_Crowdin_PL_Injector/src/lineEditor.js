// The text of the line that is being edited in the Dialogue section. It is always the text in Crowdin's own box:
// what is typed here goes there, and what changes there is taken over. Nothing is kept or saved by the extension itself.
(function (root) {
  'use strict';
  const NS = (root.CoMPL = root.CoMPL || {});
  const messages = NS.messages || require('./messages.js');

  const CHECK_MS = 300;  // how often Crowdin's box is looked at
  const SAVED_MS = 2000; // Crowdin has usually saved within half a second; after this it has a question or a complaint

  /**
   * @param {object} deps
   * @param {object} deps.box                                        from crowdinBox
   * @param {(id: string) => string|null|undefined} deps.savedText   a string's saved translation; undefined if it isn't known
   * @param {() => void} deps.onChange                               the state is another one
   * @param {(ms: number) => Promise<void>} deps.wait
   */
  function create({ box, savedText, onChange, wait }) {
    let state = null;      // {id, text, isEditable, isChanged, isBusy, message}, never changed in place
    let baseline = null;   // what Crowdin has saved since the string was selected, before the loaded texts know it
    let saving = null;     // {id, text, finish}
    let checking = null;   // stands for the check that is running
    let isListening = false;

    const isChanged = (id, text) => {
      const saved = baseline ?? savedText(id);
      return saved !== undefined && text !== (saved ?? '');
    };

    function set(fields) {
      const next = { ...state, ...fields };
      next.isChanged = next.isEditable && isChanged(next.id, next.text);
      if (state && Object.keys(next).every(k => next[k] === state[k])) return;
      state = next;
      onChange();
    }

    const textNow = id => box.read(id) || { text: baseline ?? savedText(id) ?? '', isEditable: false };

    /** Takes over what Crowdin's box holds. */
    function check() {
      if (state.isBusy && !box.read(state.id)) return; // Crowdin can go on before it says that the text is saved
      const now = textNow(state.id);
      set({ ...now, message: now.text === state.text ? state.message : null });
    }

    async function keepChecking() {
      const mine = checking = {};
      for (;;) {
        await wait(CHECK_MS);
        if (checking !== mine) return;
        check();
      }
    }

    function onSaved(id) {
      const isOurs = saving && saving.id === id;
      if (state && state.id === id) {
        const now = isOurs ? null : box.read(id); // saved in Crowdin's own box, maybe since the last look at it
        baseline = isOurs ? saving.text : (now || state).text;
        set({ ...now, message: null });
      }
      if (isOurs) saving.finish(true);
    }

    return {
      get state() { return state; },

      /** @param {string|null} id  the string selected in Crowdin; null: none is edited */
      select(id) {
        if (id === null) { if (state) { state = checking = null; onChange(); } return; }
        if (!isListening) { isListening = true; box.onSaved(onSaved); }
        if (state && state.id === id) { check(); return; }
        state = baseline = null;
        set({ id, ...textNow(id), isBusy: false, message: null });
        keepChecking();
      },

      /** The user has changed the text. It isn't written over one that Crowdin has put into its box since. */
      type(text) {
        if (!state || !state.isEditable) return;
        const now = box.read(state.id);
        if (now && now.text === state.text) box.write(state.id, text);
        check();
      },

      /** Presses Crowdin's Save. @returns {Promise<boolean>} whether Crowdin has saved it */
      async save() {
        if (state) check();
        if (!state || !state.isChanged || state.isBusy) return false;
        const { id, text } = state, outcome = box.save(id);
        if (outcome !== 'pressed') {
          set({ message: outcome === 'several' ? messages.editor.SEVERAL : messages.editor.NOT_SAVED });
          return false;
        }
        const isSaved = await new Promise(finish => {
          saving = { id, text, finish };
          set({ isBusy: true, message: null });
          wait(SAVED_MS).then(() => finish(false));
        });
        saving = null;
        if (state && state.id === id) set({ isBusy: false, message: isSaved ? null : messages.editor.NOT_SAVED });
        return isSaved;
      },
    };
  }

  const api = { create };
  NS.lineEditor = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
