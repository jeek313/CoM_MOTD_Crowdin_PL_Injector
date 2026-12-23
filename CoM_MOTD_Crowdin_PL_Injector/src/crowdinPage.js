// Reads the Crowdin editor: which view is open, which string is selected, and where to put the player. Selects strings.
(function (root) {
  'use strict';
  const NS = (root.CoMPL = root.CoMPL || {});
  const util = NS.util || require('./util.js');

  // Every Crowdin selector the extension depends on. If Crowdin changes its markup, fix it here.
  const SELECTORS = {
    comfortable: {
      marker: '#translation_container',
      key: '#source_context_container .string-key-container--text',
      stringId: '#source_phrase_container[data-translation-id]',
      // The player sits right above the "CONTEXT / REQUEST" header, under the English source text.
      contextHeader: '#translation_container .editor-current-translation-source > .context_separator',
      sourceText: '#translation_container .editor-current-translation-source > .editor-source-container',
      sourcePhrase: '#source_phrase_container',
      anchor: '#translation_container',
      box: '#translation',
      save: '#suggest_translation',
    },
    sideBySide: {
      marker: '#texts_list .proofread-string-wrapper',
      selectedCell: '#texts_list .proofread-string-translation.selected',
      row: '.proofread-string-wrapper',
      cell: '.proofread-string-translation',
      key: '.source-string-key',
      phrase: '[id^="phrase_"]',
      sourceText: '.source-string-container',
      // Two languages next to each other; the Multilingual views have other rows.
      rows: '#texts_list .proofread-string-wrapper.side-by-side--bilingual',
      source: '.phrase-left', // in a row and in the headings
      translation: '.phrase-right',
      scroller: '#phrases .proofread-phrases-inner-wysiwyg',
      heading: '.proofread-phrases-title',
      tick: '.phrase-left label.checkbox input[type="checkbox"]',
      save: '#suggestion-actions-panel-root .suggest_translation', // saves every ticked string
    },
    anyBox: '#translation, [id^="area-"]',
    otherLanguages: {
      toggler: '#all-languages-toggler',
    },
    searchBar: '#editor_search_bar', // in the normal view only while the left panel shows "Strings"
    leftPanel: { openTab: '.view-mode-switcher li.active a', closedTab: '.view-mode-switcher li:not(.active) a' }, // "Files" and "Strings"
    rightPanel: { tabs: '#right-panel-tab-list', panes: '#right_panel .tab-content' },
  };

  // A glossary term Crowdin marked in the English source (not the copies the player makes of them).
  const TERM_MARK = '.term_item[data-term-uid]:not([data-com-motd-copy])';

  const POLISH = 'Polish';
  const EDITOR = 'https://crowdin.com/editor/the-chronicles-of-myrtana';

  function detectView(doc) {
    if (doc.querySelector(SELECTORS.comfortable.marker)) return 'comfortable';
    if (doc.querySelector(SELECTORS.sideBySide.marker)) return 'side-by-side';
    return null;
  }

  const text = el => (el && el.textContent ? el.textContent.trim() : '') || null;

  function readCurrentString(doc) {
    const view = detectView(doc);
    if (view === 'comfortable') {
      const sel = SELECTORS.comfortable;
      const idEl = doc.querySelector(sel.stringId);
      return {
        view,
        key: text(doc.querySelector(sel.key)),
        stringId: idEl ? idEl.getAttribute('data-translation-id') || null : null,
      };
    }
    if (view === 'side-by-side') {
      const sel = SELECTORS.sideBySide;
      const cell = doc.querySelector(sel.selectedCell);
      const row = cell && cell.closest(sel.row);
      if (!row) return { view, key: null, stringId: null };
      const phrase = row.querySelector(sel.phrase);
      return {
        view,
        key: text(row.querySelector(sel.key)),
        stringId: phraseId(phrase),
      };
    }
    return null;
  }

  const placeBefore = el => (el && el.parentElement ? { parent: el.parentElement, before: el } : null);
  const placeAfter = el => (el && el.parentElement ? { parent: el.parentElement, before: el.nextElementSibling } : null);

  /** Where the player goes: right above the string's context (falling back to near the source text). */
  function findAnchor(doc, view) {
    if (view === 'comfortable') {
      const sel = SELECTORS.comfortable;
      return placeBefore(doc.querySelector(sel.contextHeader)) ||
        placeAfter(doc.querySelector(sel.sourceText)) ||
        placeAfter(doc.querySelector(sel.anchor));
    }
    if (view === 'side-by-side') {
      const sel = SELECTORS.sideBySide;
      const cell = doc.querySelector(sel.selectedCell);
      const row = cell && cell.closest(sel.row);
      if (!row) return null;
      return placeBefore(row.querySelector(sel.key)) || placeAfter(cell);
    }
    return null;
  }

  /** The English source text of the current string, in either view. */
  function sourceElement(doc, view = detectView(doc)) {
    if (view === 'comfortable') return doc.querySelector(SELECTORS.comfortable.sourcePhrase);
    if (view === 'side-by-side') {
      const sel = SELECTORS.sideBySide;
      const cell = doc.querySelector(sel.selectedCell);
      const row = cell && cell.closest(sel.row);
      return row ? row.querySelector(sel.sourceText) : null;
    }
    return null;
  }

  const phraseId = phrase => (phrase ? phrase.id.replace(/^phrase_/, '') || null : null);

  /**
   * The rows of the Side-by-Side list, or null in another view, or if Crowdin's rows aren't what we expect.
   * @returns {{node: Element, id: string, key: string|null, source: Element, translation: Element, sourceText: Element}[]|null}
   */
  function readRows(doc) {
    if (detectView(doc) !== 'side-by-side') return null;
    const sel = SELECTORS.sideBySide;
    const rows = Array.from(doc.querySelectorAll(sel.rows), node => ({
      node, id: phraseId(node.querySelector(sel.phrase)), key: text(node.querySelector(sel.key)),
      source: node.querySelector(sel.source), translation: node.querySelector(sel.translation), sourceText: node.querySelector(sel.sourceText),
    }));
    return rows.length && rows.every(r => r.id && r.source && r.translation && r.sourceText) ? rows : null;
  }

  /** The part of the Side-by-Side list that scrolls, and its column headings (null if they aren't all there). */
  function readListFrame(doc) {
    const sel = SELECTORS.sideBySide, scroller = doc.querySelector(sel.scroller);
    if (!scroller) return null;
    const heading = scroller.querySelector(sel.heading);
    const source = heading && heading.querySelector(sel.source), translation = heading && heading.querySelector(sel.translation);
    return source && translation ? { scroller, heading, source, translation } : { scroller, heading: null, source: null, translation: null };
  }

  /** The glossary terms Crowdin marked in the current English source. */
  const readSourceTerms = doc => termsIn(sourceElement(doc, detectView(doc)));

  /** The glossary terms Crowdin marked in an English text: [{text, uid, attrs: [[name, value]…]}]. */
  function termsIn(src) {
    if (!src) return [];
    const terms = [];
    for (const mark of Array.from(src.querySelectorAll(TERM_MARK))) {
      const t = text(mark);
      if (!t) continue;
      terms.push({ text: t, uid: mark.getAttribute('data-term-uid'), attrs: Array.from(mark.attributes, a => [a.name, a.value]) });
    }
    return terms;
  }

  /** "text…\nLanguage" (the innerText of one "Other languages" item) -> {text, language} */
  function parseLanguageItem(itemText) {
    const lines = String(itemText || '').split('\n').map(l => l.trimEnd());
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
    if (lines.length < 2) return null;
    const language = lines.pop().trim();
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
    const body = lines.join('\n').trim();
    return body && language ? { text: body, language } : null;
  }

  function pickPolish(itemTexts) {
    for (const t of itemTexts) {
      const item = parseLanguageItem(t);
      if (item && item.language === POLISH) return item.text;
    }
    return null;
  }

  /** Polish text from the expanded "Other languages" panel, if the user has it open. */
  function readPolishFromDom(doc) {
    const toggler = doc.querySelector(SELECTORS.otherLanguages.toggler);
    const panel = toggler && toggler.parentElement && toggler.parentElement.nextElementSibling;
    if (!panel) return null;
    return pickPolish(Array.from(panel.children, c => c.innerText || ''));
  }

  /** Presses a string's row in the list, as a mouse would. @returns {boolean} whether it is in the list */
  function pressRow(doc, id) {
    const phrase = /^\d+$/.test(id) ? doc.querySelector(`#phrase_${id}`) : null;
    if (!phrase) return false;
    const { MouseEvent } = doc.defaultView;
    const row = phrase.closest(SELECTORS.sideBySide.row);
    const target = row ? row.querySelector(SELECTORS.sideBySide.cell) : phrase;
    if (!target) return false;
    for (const type of row ? ['mousedown', 'mouseup', 'click'] : ['mousedown']) {
      target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0 }));
    }
    return true;
  }

  // ---- Crowdin's own text box ----

  /** The box with the translation of a string, or null if another string is selected. @returns {HTMLTextAreaElement|null} */
  function translationBox(doc, id) {
    const open = readCurrentString(doc);
    if (!open || !open.stringId || open.stringId !== id) return null;
    return open.view === 'comfortable' ? doc.querySelector(SELECTORS.comfortable.box) : doc.getElementById(`area-${id}_-1`);
  }

  /** Whether an element is one of Crowdin's boxes for a translation, of any string. */
  const isTranslationBox = node => !!node && !!node.matches && node.matches(SELECTORS.anyBox);

  /** Crowdin's Save button of the current view, or null. */
  function saveButton(doc) {
    const view = detectView(doc);
    return view ? doc.querySelector(view === 'comfortable' ? SELECTORS.comfortable.save : SELECTORS.sideBySide.save) : null;
  }

  /** The strings ticked in Side-by-Side; none in the normal view. */
  function tickedIds(doc) {
    if (detectView(doc) !== 'side-by-side') return [];
    const sel = SELECTORS.sideBySide;
    return Array.from(doc.querySelectorAll(sel.rows)).filter(row => (row.querySelector(sel.tick) || {}).checked).map(row => phraseId(row.querySelector(sel.phrase)));
  }

  /** The first string in the list; it changes when another file or page has loaded. */
  function firstRowId(doc) {
    return phraseId(doc.querySelector(SELECTORS.sideBySide.phrase));
  }

  /** The open file, or null in "All Strings". */
  function openFileId(doc) {
    const file = doc.location.pathname.split('/')[3];
    return /^\d+$/.test(file || '') ? file : null;
  }

  /** Searches the open file for a string's ID with Crowdin's own search. */
  function searchById(doc, id) {
    const bar = doc.querySelector(SELECTORS.searchBar);
    if (!bar) return false;
    const { Event, KeyboardEvent } = doc.defaultView;
    bar.value = id;
    bar.dispatchEvent(new Event('input', { bubbles: true }));
    for (const type of ['keydown', 'keypress', 'keyup']) {
      bar.dispatchEvent(new KeyboardEvent(type, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
    }
    return true;
  }

  /** Shows the strings instead of the files in the left panel. @returns {(() => void)|null} goes back; null if there are no tabs */
  function showStrings(doc) {
    const { openTab, closedTab } = SELECTORS.leftPanel;
    const files = doc.querySelector(openTab), strings = doc.querySelector(closedTab);
    if (!files || !strings) return null;
    const { MouseEvent } = doc.defaultView;
    const press = tab => tab.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
    press(strings);
    return () => press(files);
  }

  /** Crowdin's right panel: the list of its tabs (icons) and the box with their panes, or null. */
  function findRightPanel(doc) {
    const tabs = doc.querySelector(SELECTORS.rightPanel.tabs), panes = doc.querySelector(SELECTORS.rightPanel.panes);
    return tabs && panes ? { tabs, panes } : null;
  }

  const stringUrl = ({ id, fileId }) => `${EDITOR}/${fileId}/en-cs#${id}`;

  function observeEditor(doc, onChange) {
    const debounced = util.debounce(onChange, 100);
    const observer = new MutationObserver(debounced);
    observer.observe(doc.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['class', 'data-translation-id'],
    });
    return () => observer.disconnect();
  }

  const api = {
    SELECTORS, TERM_MARK, detectView, readCurrentString, findAnchor, sourceElement, readSourceTerms, termsIn, readRows, readListFrame,
    parseLanguageItem, pickPolish, readPolishFromDom, pressRow, firstRowId, openFileId, searchById, showStrings, translationBox, isTranslationBox, saveButton, tickedIds, stringUrl, findRightPanel, observeEditor,
  };
  NS.crowdinPage = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
