'use strict';
// DOM selectors are verified live in the Crowdin editor (plan Task 7); this covers the text parsing.
const test = require('node:test');
const assert = require('node:assert/strict');
const page = require('../CoM_MOTD_Crowdin_PL_Injector/src/crowdinPage.js');

test('parseLanguageItem splits text from the trailing language name', () => {
  assert.deepEqual(page.parseLanguageItem('Zgadza się, o co chodzi?\nPolish'), { text: 'Zgadza się, o co chodzi?', language: 'Polish' });
});

test('parseLanguageItem keeps multi-line text and ignores blank lines', () => {
  assert.deepEqual(page.parseLanguageItem('Linia pierwsza\nLinia druga\n\nPolish\n'), { text: 'Linia pierwsza\nLinia druga', language: 'Polish' });
});

test('parseLanguageItem returns null without both parts', () => {
  assert.equal(page.parseLanguageItem('Polish'), null);
  assert.equal(page.parseLanguageItem(''), null);
});

test('pickPolish finds the Polish item', () => {
  assert.equal(page.pickPolish(['Das stimmt.\nGerman', 'Zgadza się.\nPolish']), 'Zgadza się.');
  assert.equal(page.pickPolish(['Das stimmt.\nGerman']), null);
});

// Minimal stand-ins for the elements findAnchor looks at (selectors themselves are checked live).
const fakeDoc = map => ({ querySelector: s => map[s] || null });
const node = (parentElement, nextElementSibling = null, extra = {}) => ({ parentElement, nextElementSibling, ...extra });
const C = page.SELECTORS.comfortable;
const S = page.SELECTORS.sideBySide;

test('comfortable: the player goes right above the Context header', () => {
  const panel = { name: 'source panel' };
  const header = node(panel);
  const anchor = page.findAnchor(fakeDoc({ [C.contextHeader]: header, [C.sourceText]: node(panel, header) }), 'comfortable');
  assert.equal(anchor.parent, panel);
  assert.equal(anchor.before, header);
});

test('comfortable without a Context header: right after the source text', () => {
  const panel = { name: 'source panel' };
  const next = { name: 'whatever follows' };
  const anchor = page.findAnchor(fakeDoc({ [C.sourceText]: node(panel, next) }), 'comfortable');
  assert.equal(anchor.parent, panel);
  assert.equal(anchor.before, next);
});

test('side-by-side: right above the selected row\'s key (its context)', () => {
  const sourceCell = { name: 'left cell' };
  const key = node(sourceCell);
  const row = { querySelector: s => (s === S.key ? key : null) };
  const cell = node({ name: 'right cell' }, null, { closest: s => (s === S.row ? row : null) });
  const anchor = page.findAnchor(fakeDoc({ [S.selectedCell]: cell }), 'side-by-side');
  assert.equal(anchor.parent, sourceCell);
  assert.equal(anchor.before, key);
});

test('side-by-side without a selected row: no anchor', () => {
  assert.equal(page.findAnchor(fakeDoc({}), 'side-by-side'), null);
});

// A term mark as Crowdin renders it: <span class="term_item" data-term-uid="…" translation="…">Albyn</span>
const termNode = (textContent, attrs) => ({
  textContent,
  attributes: Object.entries(attrs).map(([name, value]) => ({ name, value })),
  getAttribute: name => (name in attrs ? attrs[name] : null),
});
const source = nodes => ({ querySelectorAll: s => (s === page.TERM_MARK ? nodes : []) });
const albyn = termNode(' Albyn ', { class: 'term_item empty_term', 'data-term-uid': 'u1', translation: '' });

test('readSourceTerms: comfortable reads the marks in the English source', () => {
  const doc = fakeDoc({ [C.marker]: {}, [C.sourcePhrase]: source([albyn, termNode('  ', { 'data-term-uid': 'u2' })]) });
  assert.deepEqual(page.readSourceTerms(doc), [{
    text: 'Albyn', uid: 'u1', attrs: [['class', 'term_item empty_term'], ['data-term-uid', 'u1'], ['translation', '']],
  }]);
});

test('readSourceTerms: side-by-side reads the selected row\'s source only', () => {
  const row = { querySelector: s => (s === S.sourceText ? source([albyn]) : null) };
  const cell = { closest: s => (s === S.row ? row : null) };
  const doc = fakeDoc({ [S.marker]: {}, [S.selectedCell]: cell });
  assert.deepEqual(page.readSourceTerms(doc).map(t => t.uid), ['u1']);
});

test('readSourceTerms: nothing to read gives no terms', () => {
  assert.deepEqual(page.readSourceTerms(fakeDoc({})), []);
  assert.deepEqual(page.readSourceTerms(fakeDoc({ [C.marker]: {} })), []);
  assert.deepEqual(page.readSourceTerms(fakeDoc({ [S.marker]: {} })), []);
});

test('the mark selector skips the player\'s own copies', () => {
  assert.match(page.TERM_MARK, /\.term_item/);
  assert.match(page.TERM_MARK, /:not\(\[data-com-motd-copy\]\)/);
});

test('sourceElement: the English source of the current view', () => {
  const phrase = { name: 'source phrase' };
  assert.equal(page.sourceElement(fakeDoc({ [C.marker]: {}, [C.sourcePhrase]: phrase })), phrase);
  const rowSource = { name: 'row source' };
  const row = { querySelector: s => (s === S.sourceText ? rowSource : null) };
  const cell = { closest: s => (s === S.row ? row : null) };
  assert.equal(page.sourceElement(fakeDoc({ [S.marker]: {}, [S.selectedCell]: cell })), rowSource);
  assert.equal(page.sourceElement(fakeDoc({})), null);
});
