'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const sideBySideUi = require('../CoM_MOTD_Crowdin_PL_Injector/src/sideBySideUi.js');
const crowdinPage = require('../CoM_MOTD_Crowdin_PL_Injector/src/crowdinPage.js');
const { fakeDom } = require('./helpers/fakeDom.js');
const { sideBySideList } = require('./helpers/fakeRows.js');

const WOLF = { en: 'Eager Wolf Son', cs: 'Horlivý Vlčí syn', pl: 'Gorliwy Wilczy Syn' };
const state = (more = {}) => ({ play: 'ready', playTitle: 'Play the Polish recording', names: WOLF, polish: 'O, zaczekaj momencik.', terms: [], voices: null, problem: null, ...more });

function setup(rows = ['11', '12'], { doc = fakeDom(), states = true } = {}) {
  const page = sideBySideList(doc, rows), calls = [], reached = [];
  for (const type of ['mousedown', 'mouseup', 'click', 'pointerdown']) doc.body.addEventListener(type, () => reached.push(type));
  const handlers = Object.fromEntries(['onPlay', 'onVoice', 'onSeen', 'onHidden'].map(name => [name, (...args) => calls.push([name, ...args])]));
  const ui = sideBySideUi.create(doc, handlers);
  const update = () => ui.update(crowdinPage.readRows(doc));
  update();
  if (states) for (const r of rows) ui.setRow(typeof r === 'object' ? r.id : r, state());
  const q = (id, selector) => page.row(id).querySelector(selector);
  return { doc, ui, calls, reached, update, q, ...page };
}
const columns = node => node.children.map(c => c.className.split(' ')[0]);

test('each row gets a play cell, a Polish cell and three names; Crowdin\'s halves stay the same nodes in the same place', () => {
  const doc = fakeDom(), before = sideBySideList(doc, ['11']).row('11'), halves = before.children;
  const calls = {}, ui = sideBySideUi.create(doc, calls);
  ui.update(crowdinPage.readRows(doc));
  ui.setRow('11', state());
  assert.deepEqual(columns(before), ['com-motd-play-cell', 'phrase-left', 'phrase-right', 'com-motd-polish', 'com-motd-progress']);
  assert.deepEqual(before.children.slice(1, 3), halves);
  const [left, right] = halves, names = before.querySelectorAll('.com-motd-name');
  assert.deepEqual(names.map(n => n.textContent), ['Eager Wolf Son', 'Horlivý Vlčí syn', 'Gorliwy Wilczy Syn']);
  assert.equal(left.querySelector('.com-motd-name').nextElementSibling.classList.contains('source-string-container'), true);
  assert.equal(right.children[0], names[1]);
  assert.equal(before.querySelector('.com-motd-polish').children[0], names[2]);
  assert.equal(before.querySelector('.com-motd-text').textContent, 'O, zaczekaj momencik.');
});

test('no names: no empty lines above the texts', () => {
  const { ui, row } = setup(['11']);
  ui.setRow('11', state({ names: null }));
  assert.ok(row('11').querySelectorAll('.com-motd-name').every(n => n.hidden && n.textContent === ''));
});

test('update() again adds nothing twice, and puts back what Crowdin removed', () => {
  const t = setup(), count = () => t.doc.querySelectorAll('.com-motd-play-cell, .com-motd-polish, .com-motd-name, .com-motd-progress, .com-motd-heading').length;
  const all = count();
  t.update();
  assert.equal(count(), all);
  for (const s of ['.com-motd-name', '.com-motd-polish', '.com-motd-play-cell']) t.q('11', s).remove();
  t.title.querySelector('.com-motd-heading').remove();
  t.update();
  assert.equal(count(), all);
  assert.deepEqual([t.q('11', '.com-motd-text').textContent, columns(t.row('11'))[0]], ['O, zaczekaj momencik.', 'com-motd-play-cell']);
  t.show(['12', '11']); // Crowdin draws the list again: other elements, the same strings
  t.update();
  assert.deepEqual([count(), t.q('11', '.com-motd-text').textContent], [all, 'O, zaczekaj momencik.']);
});

test('update(null) takes everything away', () => {
  const t = setup();
  assert.deepEqual([t.ui.update(crowdinPage.readRows(t.doc)), t.ui.update(null)], [true, false]); // whether the rows are drawn
  t.update();
  for (const id of ['11', '12']) t.ui.setRow(id, state());
  const isOurs = el => /com-motd/.test(`${el.className} ${el.id} ${Object.keys(el.attributes).join(' ')}`);
  const ours = () => t.doc.documentElement.querySelectorAll('*').filter(isOurs);
  assert.ok(ours().length > 5);
  t.ui.update(null);
  assert.deepEqual(ours(), []);
  assert.deepEqual(columns(t.row('11')), ['phrase-left', 'phrase-right']);
  t.ui.setRow('11', state()); // nothing to draw in
  t.update();
  assert.equal(t.q('11', '.com-motd-text').textContent, '…'); // as new
});

test('pressing play reaches onPlay, and neither Crowdin nor the focus', () => {
  const { q, calls, reached } = setup(), play = q('11', '.com-motd-play');
  assert.deepEqual([play.tabIndex, play.getAttribute('aria-label')], [-1, 'Play']);
  assert.equal(play.dispatch('mousedown').defaultPrevented, true);
  for (const type of ['pointerdown', 'mouseup']) play.dispatch(type);
  play.click();
  assert.deepEqual([calls, reached], [[['onPlay', '11']], []]);
  q('11', '.com-motd-play-cell').dispatch('mousedown'); // beside the button
  assert.deepEqual(reached, []);
  q('11', '.com-motd-text').dispatch('mousedown'); // the Polish text selects the row, like Crowdin's own cells
  assert.deepEqual(reached, ['mousedown']);
});

test('play, pause and the progress line', () => {
  const { ui, q } = setup(), play = q('11', '.com-motd-play'), bar = q('11', '.com-motd-progress');
  ui.setRow('11', state({ play: 'playing', playTitle: 'Pause' }));
  assert.equal(q('11', '.com-motd-play'), play); // the same button: a press isn't lost
  assert.deepEqual([play.getAttribute('aria-label'), play.title, play.classList.contains('on')], ['Pause', 'Pause', true]);
  ui.setProgress('11', 0.25);
  assert.equal(bar.style.transform, 'scaleX(0.25)');
  ui.setProgress('99', 0.5); // a row that is gone
});

test('Polish: "…" while loading, "Polish text unavailable" for null, marks for terms, "<" and line breaks literally', () => {
  const { ui, q } = setup(['11']), text = () => q('11', '.com-motd-text');
  ui.setRow('11', state({ polish: undefined }));
  assert.deepEqual([text().textContent, text().classList.contains('dim')], ['…', true]);
  ui.setRow('11', state({ polish: null }));
  assert.deepEqual([text().textContent, text().classList.contains('dim')], ['Polish text unavailable', true]);
  const terms = [{ text: 'Albyn', uid: '7', attrs: [['class', 'term_item'], ['data-term-uid', '7']] }];
  ui.setRow('11', state({ polish: '<b>Albyn</b>\nTak', terms }));
  assert.deepEqual([text().textContent, text().classList.contains('dim'), text().querySelectorAll('b').length], ['<b>Albyn</b>\nTak', false, 0]);
  const mark = text().querySelector('.term_item');
  assert.deepEqual([mark.textContent, mark.hasAttribute('data-com-motd-copy')], ['Albyn', true]);
  ui.setRow('11', state({ polish: '<b>Albyn</b>\nTak', terms, play: 'playing' }));
  assert.equal(text().querySelector('.term_item'), mark); // unchanged: what is selected in it stays selected
});

test('no button for a string that isn\'t spoken; greyed with "No recording"', () => {
  const { ui, q, calls } = setup(['11']), play = () => q('11', '.com-motd-play');
  ui.setRow('11', state({ play: 'none' }));
  assert.equal(play().hidden, true);
  ui.setRow('11', state({ play: 'disabled', playTitle: 'No recording' }));
  assert.deepEqual([play().hidden, play().disabled, play().title], [false, true, 'No recording']);
  play().click();
  assert.deepEqual(calls, []);
});

test('the voice button says "Voice 1 (1/11) ▾" and lists all voices with their titles; picking one reaches onVoice', () => {
  const { doc, ui, q, calls, reached } = setup(['11', '12']);
  const list = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 14], voices = { list, current: 1, titles: { 2: 'Actor · Kurt, Jorn' } };
  ui.setRow('11', state({ names: null, voices }));
  const button = q('11', '.com-motd-voice'), menu = q('11', '.com-motd-voices');
  assert.deepEqual([button.textContent, menu.hidden], ['Voice 1 (1/11) ▾', true]);
  button.click();
  assert.deepEqual([menu.hidden, menu.children.map(b => b.textContent).join(), menu.children[1].title, menu.children[0].classList.contains('current')], [false, list.join(), 'Actor · Kurt, Jorn', true]);
  menu.children[10].click();
  assert.deepEqual([calls, menu.hidden, reached], [[['onVoice', '11', 14]], true, []]);
  ui.setRow('11', state({ names: null, voices: { ...voices, current: 14 } }));
  assert.equal(button.textContent, 'Voice 14 (11/11) ▾');
  button.click();
  doc.body.dispatch('mousedown'); // anywhere else
  assert.equal(menu.hidden, true);
  ui.setRow('11', state());
  assert.equal(button.hidden, true);
});

test('a problem shows under the Polish text', () => {
  const { ui, q } = setup(['11']);
  assert.equal(q('11', '.com-motd-problem').hidden, true);
  ui.setRow('11', state({ problem: 'Couldn\'t play X' }));
  assert.deepEqual([q('11', '.com-motd-problem').hidden, q('11', '.com-motd-problem').textContent], [false, 'Couldn\'t play X']);
});

/** Drags a heading by its middle; the three are 100 px wide, in the order English, Polish, Czech. */
function drag(t, from, x) {
  const order = lang => Number(t.scroller.style[`--com-motd-${lang}`]);
  const heads = { en: t.title.querySelector('.phrase-left'), pl: t.title.querySelector('.com-motd-heading'), cs: t.title.querySelector('.phrase-right') };
  for (const [lang, node] of Object.entries(heads)) node.rect = { left: (order(lang) - 1) * 100, width: 100 };
  heads[from].dispatch('pointerdown', { clientX: heads[from].rect.left + 50, button: 0, buttons: 1 });
  t.doc.body.dispatch('pointermove', { clientX: x, buttons: 1 });
  t.doc.body.dispatch('pointerup', { clientX: x, buttons: 0 });
  t.doc.runTimers();
}
const orderIn = scroller => ['en', 'pl', 'cs'].sort((a, b) => scroller.style[`--com-motd-${a}`] - scroller.style[`--com-motd-${b}`]);

test('the headings have "Polish", and dragging one sets the order for list and headings', () => {
  const t = setup();
  assert.deepEqual(columns(t.title), ['com-motd-play-heading', 'phrase-left', 'phrase-right', 'com-motd-heading']);
  assert.equal(t.title.querySelector('.com-motd-heading').textContent, 'Polish');
  assert.equal(t.scroller.hasAttribute('data-com-motd-side-by-side'), true);
  assert.equal(t.title.querySelector('.com-motd-heading').children[0].className, 'mini-container proofread-phrases-header__translation'); // looks like the one for translations
  drag(t, 'cs', 20);
  assert.deepEqual(orderIn(t.scroller), ['cs', 'en', 'pl']);
  assert.deepEqual(columns(t.title), ['com-motd-play-heading', 'phrase-left', 'phrase-right', 'com-motd-heading']); // nothing of Crowdin's moves in the page
});

// Crowdin's page is watched for changed classes, also by us: writing one again would start the next look at the page, and so on without end.
test('looking at the same page again writes no class', () => {
  const t = setup(), proto = Object.getPrototypeOf(t.title), own = Object.getOwnPropertyDescriptor(proto, 'className'), written = [];
  Object.defineProperty(proto, 'className', { ...own, set(value) { written.push(value); own.set.call(this, value); } });
  try { t.update(); } finally { Object.defineProperty(proto, 'className', own); }
  assert.deepEqual(written, []);
});

test('the order is remembered; the default is English, Polish, Czech', () => {
  const t = setup();
  assert.deepEqual(orderIn(t.scroller), ['en', 'pl', 'cs']);
  drag(t, 'pl', 290);
  assert.deepEqual(orderIn(t.scroller), ['en', 'cs', 'pl']);
  t.ui.update(null);
  assert.deepEqual(orderIn(setup(['11'], { doc: t.doc }).scroller), ['en', 'cs', 'pl']);
  for (const saved of ['not json', '{"order":["en","pl"]}']) {
    const doc = fakeDom();
    doc.defaultView.localStorage.setItem(sideBySideUi.SETTINGS_KEY, saved);
    assert.deepEqual(orderIn(setup(['11'], { doc }).scroller), ['en', 'pl', 'cs']);
  }
});

test('headings that Crowdin draws again can be dragged; without headings the rows still work', () => {
  const t = setup();
  const fresh = ['phrase-left', 'phrase-right'].map(cls => { const el = t.doc.createElement('div'); el.className = cls; return el; });
  t.title.replaceChildren(...fresh);
  t.update();
  drag(t, 'cs', 20);
  assert.deepEqual(orderIn(t.scroller), ['cs', 'en', 'pl']);
  t.title.remove();
  t.update();
  assert.equal(t.q('11', '.com-motd-text').textContent, 'O, zaczekaj momencik.');
});

test('rows reach onSeen once scrolling has rested for 300 ms, those scrolled past do not; leaving the screen reaches onHidden', () => {
  const t = setup(['11', '12', '13']), of = id => el => el === t.row(id);
  t.doc.appear(of('12'));
  t.doc.appear(of('11'));
  assert.deepEqual([t.calls, t.doc.waits()], [[], [300]]); // one wait, which starts again whenever a row comes or goes
  t.doc.disappear(of('12'));
  assert.deepEqual([t.calls, t.doc.waits()], [[], [300]]);
  t.doc.runTimers();
  assert.deepEqual(t.calls, [['onSeen', '11']]);
  t.doc.disappear(of('11'));
  assert.deepEqual(t.calls, [['onSeen', '11'], ['onHidden', '11']]);
  t.doc.appear(of('11'));
  t.doc.runTimers();
  t.show(['13']); // another page
  t.update();
  assert.deepEqual(t.calls.slice(2), [['onSeen', '11'], ['onHidden', '11']]);
  t.doc.appear(of('13'));
  t.ui.update(null);
  t.doc.runTimers();
  assert.equal(t.calls.length, 4);
});

test('what an earlier start of the extension left is taken away', () => {
  const t = setup(['11']);
  sideBySideUi.create(t.doc, {});
  assert.equal(t.doc.querySelectorAll('.com-motd-play-cell, .com-motd-polish, .com-motd-name, .com-motd-progress, .com-motd-heading, #com-motd-pl-side-by-side').length, 0);
});

test('a row Crowdin draws again while it is on screen is seen again', () => {
  const t = setup(['11']);
  t.doc.appear(el => el === t.row('11'));
  t.doc.runTimers();
  t.show(['11']);
  t.update();
  t.doc.appear(el => el === t.row('11'));
  t.doc.runTimers();
  assert.deepEqual(t.calls, [['onSeen', '11'], ['onHidden', '11'], ['onSeen', '11']]);
});

test('theme, and the English text\'s look for the Polish text', () => {
  const t = setup(['11']);
  t.ui.setTheme('dark');
  assert.equal(t.scroller.dataset.comMotdSideBySide, 'dark');
  t.ui.setTextStyle({ fontFamily: 'Roboto', fontSize: '15px', color: 'rgb(1, 2, 3)' });
  const css = () => t.doc.querySelector('#com-motd-pl-side-by-side').textContent;
  assert.match(css(), /font-size: 15px; color: rgb\(1, 2, 3\)/);
  t.ui.update(null);
  t.update();
  assert.equal(t.scroller.dataset.comMotdSideBySide, 'dark');
  assert.match(css(), /font-size: 15px/);
  t.ui.setTextStyle(null);
  assert.doesNotMatch(css(), /font-size: 15px/);
});
