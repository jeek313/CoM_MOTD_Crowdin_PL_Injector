'use strict';
// DOM selectors are verified live in the Crowdin editor (plan Task 7); this covers the text parsing.
const test = require('node:test');
const assert = require('node:assert/strict');
const page = require('../CoM_MOTD_Crowdin_PL_Injector/src/crowdinPage.js');
const { fakeDom } = require('./helpers/fakeDom.js');
const { sideBySideList } = require('./helpers/fakeRows.js');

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

// Selecting a string: the events a mouse press or key press would send.
function pressable(name, log, extra = {}) {
  return { dispatchEvent: e => log.push(`${name} ${e.type}${e.key ? ` ${e.key} ${e.keyCode}` : ''}${e.bubbles ? '' : ' (does not bubble)'}`), closest: () => null, ...extra };
}
class FakeEvent { constructor(type, init) { Object.assign(this, { type }, init); } }
const pageWith = (map, url = 'https://crowdin.com/editor/the-chronicles-of-myrtana/15922/en-cs') => ({
  querySelector: s => map[s] || null, location: new URL(url), defaultView: { MouseEvent: FakeEvent, KeyboardEvent: FakeEvent, Event: FakeEvent },
});

test('normal view: mousedown on #phrase_<id>', () => {
  const log = [];
  assert.equal(page.pressRow(pageWith({ '#phrase_7': pressable('row', log) }), '7'), true);
  assert.deepEqual(log, ['row mousedown']);
});

test('Side-by-Side: mousedown, mouseup, click on the row\'s translation cell', () => {
  const log = [], cell = pressable('cell', log);
  const row = { querySelector: s => (s === S.cell ? cell : null) };
  assert.equal(page.pressRow(pageWith({ '#phrase_7': pressable('phrase', log, { closest: s => (s === S.row ? row : null) }) }), '7'), true);
  assert.deepEqual(log, ['cell mousedown', 'cell mouseup', 'cell click']);
});

test('a string that is not in the list is not pressed', () => {
  assert.equal(page.pressRow(pageWith({}), '7'), false);
  assert.equal(page.pressRow(pageWith({}), '7"], x'), false);
});

test('openFileId: the file in the address, none in "All Strings"', () => {
  const at = path => page.openFileId(pageWith({}, `https://crowdin.com${path}`));
  assert.equal(at('/editor/the-chronicles-of-myrtana/15922/en-cs?view=side-by-side'), '15922');
  assert.equal(at('/translate/the-chronicles-of-myrtana/15922/en-cs#5'), '15922');
  assert.equal(at('/editor/the-chronicles-of-myrtana/all/en-cs'), null);
});

test('searchById: fills Crowdin\'s search and presses Enter in it', () => {
  const log = [], bar = pressable('bar', log, { value: 'old' });
  assert.equal(page.searchById(pageWith({ '#editor_search_bar': bar }), '7'), true);
  assert.equal(bar.value, '7');
  assert.deepEqual(log, ['bar input', 'bar keydown Enter 13', 'bar keypress Enter 13', 'bar keyup Enter 13']);
  assert.equal(page.searchById(pageWith({}), '7'), false);
});

test('showStrings: opens the closed tab of the left panel, and goes back to the one that was open', () => {
  const log = [], tabs = page.SELECTORS.leftPanel;
  const back = page.showStrings(pageWith({ [tabs.openTab]: pressable('files', log), [tabs.closedTab]: pressable('strings', log) }));
  assert.deepEqual(log, ['strings click']);
  back();
  assert.deepEqual(log, ['strings click', 'files click']);
  assert.equal(page.showStrings(pageWith({})), null); // Side-by-Side has no tabs
});

test('stringUrl: a normal link to a string', () => {
  assert.equal(page.stringUrl({ id: '561600', fileId: '15922' }), 'https://crowdin.com/editor/the-chronicles-of-myrtana/15922/en-cs#561600');
});

test('firstRowId: the first string of the list', () => {
  assert.equal(page.firstRowId(pageWith({ [S.phrase]: { id: 'phrase_12' } })), '12');
  assert.equal(page.firstRowId(pageWith({})), null);
});

test('readRows: every row of the Side-by-Side list with its parts', () => {
  const doc = fakeDom(), { row } = sideBySideList(doc, [{ id: '11', key: ' DIA_KURT_01_01 ' }, '12']);
  const rows = page.readRows(doc);
  assert.deepEqual(rows.map(r => [r.id, r.key]), [['11', 'DIA_KURT_01_01'], ['12', 'KEY_12']]);
  const [first] = rows;
  assert.equal(first.node, row('11'));
  assert.deepEqual([first.source.className, first.translation.classList.contains('phrase-right'), first.sourceText.textContent], ['phrase-left', true, 'en 11']);
});

test('readRows: null in the normal and Multilingual views, and when a row lacks one of its parts', () => {
  const doc = fakeDom();
  assert.equal(page.readRows(doc), null);
  const { row, list, show } = sideBySideList(doc, ['11', '12']);
  row('12').querySelector('.phrase-right').remove();
  assert.equal(page.readRows(doc), null);
  show(['11']);
  list.children[0].classList.remove('side-by-side--bilingual');
  assert.equal(page.readRows(doc), null);
  show(['11']);
  assert.equal(page.readRows(doc).length, 1);
  const normal = doc.createElement('div');
  normal.id = 'translation_container';
  doc.body.append(normal);
  assert.equal(page.readRows(doc), null);
});

test('readListFrame: what scrolls, and the headings if they are there', () => {
  const doc = fakeDom(), { scroller, title } = sideBySideList(doc, ['11']);
  assert.deepEqual(page.readListFrame(doc), { scroller, heading: title, source: title.children[0], translation: title.children[1] });
  title.children[1].remove();
  assert.deepEqual(page.readListFrame(doc), { scroller, heading: null, source: null, translation: null });
  scroller.remove();
  assert.equal(page.readListFrame(doc), null);
});

test('termsIn: the glossary terms marked in an element', () => {
  const doc = fakeDom(), mark = doc.createElement('span'), copy = doc.createElement('span'), box = doc.createElement('div');
  mark.className = copy.className = 'term_item';
  for (const el of [mark, copy]) { el.setAttribute('data-term-uid', '7'); el.append('Kurt'); }
  copy.setAttribute('data-com-motd-copy', '');
  box.append('Ask ', mark, copy);
  assert.deepEqual(page.termsIn(box).map(t => [t.text, t.uid]), [['Kurt', '7']]);
  assert.deepEqual(page.termsIn(null), []);
});
