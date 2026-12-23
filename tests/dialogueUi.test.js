'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const dialogueUi = require('../CoM_MOTD_Crowdin_PL_Injector/src/dialogueUi.js');
const crowdinPage = require('../CoM_MOTD_Crowdin_PL_Injector/src/crowdinPage.js');
const { fakeDom } = require('./helpers/fakeDom.js');

const same = name => ({ en: name, cs: name, pl: name });
const line = (n, more = {}) => ({
  kind: 'line', rowId: `main/${n}`, key: `K_${n}`, id: String(n), who: same('Kurt'), en: `en ${n}`, cs: `cs ${n}`, pl: `pl ${n}`, status: 'approved', indent: 0, selected: false, chip: null, note: null, voice: 7, loading: false, ...more,
});
const choice = (n, more = {}) => ({
  kind: 'choice', rowId: `m0.${n}`, optionId: `m0.${n}`, id: `c${n}`, en: `en c${n}`, cs: `cs c${n}`, pl: `pl c${n}`, status: 'approved', indent: 0, selected: false, open: false, summary: '+2 lines', warning: null, gameText: null, ...more,
});
const group = (more = {}) => ({ kind: 'group', rowId: 'm0', id: 'm0', text: 'Marvin can answer', allOpen: false, optionIds: ['m0.0', 'm0.1'], indent: 0, ...more });
const label = (text, more = {}) => ({ kind: 'label', rowId: `label ${text}`, text, indent: 0, ...more });
const viewOf = (rows, more = {}) => ({ id: 'TOPIC', header: { title: 'Kurt', detail: 'Topic “Ano”', place: null }, rows, message: null, needPolish: [], ...more });

/** Crowdin's right panel: two tabs of its own, "File context" open. */
function crowdinPanel(doc) {
  doc.body.replaceChildren();
  const make = (tag, cls, id) => { const el = doc.createElement(tag); if (cls) el.className = cls; if (id) el.id = id; return el; };
  const panel = make('div', '', 'right_panel'), panes = make('div', 'tab-content'), tabs = make('ul', '', 'right-panel-tab-list');
  for (const [name, isActive] of [['terms_tab', false], ['file_context_tab', true]]) {
    const li = make('li', isActive ? 'active' : ''), a = make('a');
    a.setAttribute('data-toggle', 'tab');
    a.setAttribute('href', `#${name}`);
    li.append(a);
    tabs.append(li);
    panes.append(make('div', isActive ? 'tab-pane active' : 'tab-pane', name));
  }
  tabs.append(make('li', 'add-app-btn'));
  panel.append(panes, tabs);
  doc.body.append(panel);
  return crowdinPage.findRightPanel(doc);
}

function setup({ doc = fakeDom(), isOpen = true } = {}) {
  doc.heightOf = el => (/^(row|lab)\b/.test(el.className) ? 20 : el.className === 'hdr' ? 26 : null);
  doc.isPositioned = el => el.className === 'conv';
  const calls = [];
  const handlers = Object.fromEntries(['onLine', 'onPlay', 'onToggle', 'onToggleAll', 'onPlace', 'onNeighbour', 'onVisible', 'onRowsShown', 'onAction', 'onType', 'onSave'].map(name => [name, (...args) => calls.push([name, ...args])]));
  const ui = dialogueUi.create(doc, handlers);
  const panel = crowdinPanel(doc);
  ui.mount(panel);
  doc.runTimers();
  const tab = () => doc.querySelector(`#${dialogueUi.PANE_ID}-tab`), pane = () => doc.querySelector(`#${dialogueUi.PANE_ID}`);
  const open = () => { tab().querySelector('a').click(); doc.runTimers(); };
  if (isOpen) { open(); calls.length = 0; }
  const root = () => pane().children[0].shadowRoot;
  const rowOf = id => root().querySelectorAll('.row').concat(root().querySelectorAll('.lab')).find(r => r.dataset.row === id);
  const press = (...labels) => { for (const l of labels) root().querySelector(`[aria-label="${l}"]`).click(); };
  return { doc, ui, calls, panel, tab, pane, open, root, rowOf, press, q: s => root().querySelector(s), all: s => root().querySelectorAll(s) };
}

test('findRightPanel: both parts, or nothing', () => {
  const doc = fakeDom();
  assert.equal(crowdinPage.findRightPanel(doc), null);
  const { tabs, panes } = crowdinPanel(doc);
  assert.deepEqual([tabs.id, panes.className], ['right-panel-tab-list', 'tab-content']);
});

test('it tells clicks in the section from clicks in Crowdin', () => {
  const { doc, ui, pane } = setup();
  assert.equal(ui.owns(pane().children[0]), true); // events inside come from the element that holds the section
  for (const target of [doc.body, doc, null]) assert.equal(ui.owns(target), false);
});

test('text is shown literally', () => {
  const { ui, rowOf } = setup();
  const nasty = '<b>&amp;\n <img src=x onerror=alert(1)>';
  ui.render(viewOf([line(1, { en: nasty, cs: '<skřetí zvuky>' })]), {});
  const en = rowOf('main/1').querySelector('[lang="en"]');
  assert.equal(en.textContent, nasty);
  assert.equal(en.children.length, 0);
  assert.equal(rowOf('main/1').querySelector('[lang="cs"]').textContent, '<skřetí zvuky>');
});

test('mount twice, or after Crowdin rebuilt its tabs: one icon and one pane', () => {
  const { doc, ui, panel } = setup();
  const count = () => [doc.querySelectorAll(`#${dialogueUi.PANE_ID}-tab`).length, doc.querySelectorAll(`#${dialogueUi.PANE_ID}`).length];
  ui.mount(panel);
  assert.deepEqual(count(), [1, 1]);
  ui.mount(crowdinPanel(doc));
  assert.deepEqual(count(), [1, 1]);
  dialogueUi.create(doc, {}).mount(crowdinPage.findRightPanel(doc)); // the extension was reloaded
  assert.deepEqual(count(), [1, 1]);
});

test('the icon sits before Crowdin\'s "add" button', () => {
  const { panel, tab } = setup();
  assert.equal(panel.tabs.children.at(-2), tab());
});

test('unmount takes both away', () => {
  const { doc, ui, calls } = setup();
  ui.unmount();
  assert.equal(doc.querySelector(`#${dialogueUi.PANE_ID}`), null);
  assert.equal(doc.querySelector(`#${dialogueUi.PANE_ID}-tab`), null);
  assert.deepEqual(calls, [['onVisible', false]]);
});

test('opening another Crowdin tab hides our pane; opening ours hides theirs', () => {
  const { doc, ui, panel, calls, tab, pane, open } = setup({ isOpen: false });
  const isActive = el => el.classList.contains('active');
  const theirs = doc.querySelector('#file_context_tab'), theirTab = panel.tabs.children[1];
  assert.equal(ui.visible, false);
  open();
  assert.deepEqual([isActive(tab()), isActive(pane()), isActive(theirTab), isActive(theirs)], [true, true, false, false]);
  assert.equal(ui.visible, true);
  panel.tabs.children[0].querySelector('a').click();
  assert.deepEqual([isActive(tab()), isActive(pane()), ui.visible], [false, false, false]);
  assert.deepEqual(calls, [['onVisible', true], ['onVisible', false]]);
});

test('a tab that Crowdin opens by itself closes ours at the next look', () => {
  const { ui, panel, pane } = setup();
  panel.tabs.children[0].classList.add('active');
  ui.mount(panel);
  assert.equal(pane().classList.contains('active'), false);
  assert.equal(ui.visible, false);
});

test('the section is open again after a page reload, if it was open', () => {
  const { doc, panel, ui } = setup();
  assert.equal(setup({ doc, isOpen: false }).ui.visible, true);
  ui.unmount();
  const again = setup({ doc, isOpen: false });
  again.panel.tabs.children[0].querySelector('a').click();
  assert.equal(setup({ doc, isOpen: false }).ui.visible, false);
  assert.ok(panel);
});

test('a closed right panel counts as not visible', () => {
  const { doc, ui, calls } = setup();
  doc.querySelector('#right_panel').hidden = true;
  doc.resized();
  assert.equal(ui.visible, false);
  assert.deepEqual(calls, [['onVisible', false]]);
});

test('the last language cannot be turned off', () => {
  const { ui, press, rowOf } = setup();
  ui.render(viewOf([line(1)]), {});
  const shown = () => ['en', 'cs', 'pl'].filter(l => rowOf('main/1').querySelector(`[lang="${l}"]`));
  assert.deepEqual(shown(), ['en', 'cs', 'pl']);
  press('English', 'Polish');
  assert.deepEqual(shown(), ['cs']);
  press('Czech');
  assert.deepEqual(shown(), ['cs']);
  press('English');
  assert.deepEqual(shown(), ['en', 'cs']);
});

test('layout and languages survive a new create()', () => {
  const { doc, press } = setup();
  press('Stacked', 'Polish');
  const { root } = setup({ doc });
  const pressed = l => root().querySelector(`[aria-label="${l}"]`).getAttribute('aria-pressed');
  assert.deepEqual(['Columns', 'Stacked', 'Auto', 'English', 'Czech', 'Polish'].map(pressed), ['false', 'true', 'false', 'true', 'true', 'false']);
});

test('settings that make no sense are ignored', () => {
  const doc = fakeDom();
  doc.defaultView.localStorage.setItem(dialogueUi.SETTINGS_KEY, '{"layout":"grid","langs":{"en":false,"cs":false,"pl":false}}');
  const { root } = setup({ doc });
  assert.equal(root().querySelector('[aria-label="Auto"]').getAttribute('aria-pressed'), 'true');
  assert.equal(root().querySelector('[aria-label="English"]').getAttribute('aria-pressed'), 'true');
  doc.defaultView.localStorage.setItem(dialogueUi.SETTINGS_KEY, 'not json');
  assert.doesNotThrow(() => setup({ doc }));
});

test('Auto: columns from 440 px, stacked below', () => {
  const { doc, ui, pane, press, q } = setup();
  ui.render(viewOf([line(1)]), {});
  const isColumns = width => { pane().width = width; doc.resized(); return q('.section').classList.contains('cols'); };
  assert.deepEqual([isColumns(440), isColumns(439)], [true, false]);
  press('Columns');
  assert.equal(isColumns(300), true);
  press('Stacked');
  assert.equal(isColumns(900), false);
});

test('one language needs no columns', () => {
  const { ui, press, q } = setup();
  ui.render(viewOf([line(1)]), {});
  press('Columns', 'English', 'Polish');
  assert.equal(q('.section').classList.contains('cols'), false);
});

test('mousedown on any control is prevented, and Crowdin doesn\'t see our clicks', () => {
  const { doc, ui, all, tab } = setup();
  ui.render(viewOf([line(1), group(), choice(0)], { header: { title: 'Kurt', detail: '', place: { index: 0, count: 3 } } }), { notice: { message: 'x', actions: [{ id: 'retry', label: 'Try again' }] } });
  const seen = [];
  for (const type of ['mousedown', 'click']) doc.body.addEventListener(type, e => seen.push(e.type));
  const buttons = all('button');
  assert.ok(buttons.length >= 13);
  for (const b of buttons) { assert.equal(b.dispatch('mousedown').defaultPrevented, true, b.getAttribute('aria-label') || b.textContent); assert.equal(b.tabIndex, -1); }
  buttons[0].click();
  assert.deepEqual(seen, []);
  assert.equal(tab().querySelector('a').dispatch('mousedown').defaultPrevented, true);
});

test('a click on a row calls onLine; on a dimmed choice it does not', () => {
  const { ui, rowOf, calls } = setup();
  ui.render(viewOf([line(1), choice(0), choice(1, { id: null, gameText: 'Text ve hře', en: '', cs: '', pl: null, status: null }), line(2, { id: null, en: '', cs: '', pl: null, status: null })]), {});
  for (const id of ['main/1', 'm0.0', 'm0.1', 'main/2']) rowOf(id).querySelector('.go').click();
  assert.deepEqual(calls.filter(c => c[0] === 'onLine'), [['onLine', '1', false], ['onLine', 'c0', false]]);
  assert.ok(rowOf('m0.1').classList.contains('dim'));
  assert.match(rowOf('m0.1').textContent, /Text ve hře/);
  assert.match(rowOf('main/2').textContent, /K_2.*Not found in Crowdin/);
});

test('a line: speaker, chip, note, approval mark', () => {
  const { ui, rowOf } = setup();
  ui.render(viewOf([line(1, { chip: 'Same as choice string', note: 'Marvin uses a bed' }), line(2, { status: 'translated' }), line(3, { status: 'untranslated', cs: '' }), line(4, { who: null })]), {});
  assert.match(rowOf('main/1').textContent, /Marvin uses a bed.*Kurt.*en 1.*Same as choice string/);
  assert.deepEqual([1, 2, 3].map(n => rowOf(`main/${n}`).querySelector('.ok').getAttribute('aria-label')), ['Approved', 'Translated, not approved', 'Not translated']);
  assert.match(rowOf('main/3').textContent, /Not translated/);
  assert.equal(rowOf('main/4').querySelector('.who'), null); // no empty line above the text
});

test('columns: each has the name in its language above the text; stacked: one line above the texts with every different name', () => {
  const { ui, rowOf, press } = setup();
  const wolf = { en: 'Eager Wolf Son', cs: 'Horlivý Vlčí syn', pl: 'Gorliwy Wilczy Syn' };
  ui.render(viewOf([line(1, { who: wolf }), line(2, { who: same('Marvin') }), line(3, { who: { ...wolf, pl: wolf.en } })]), {});
  const cells = n => rowOf(`main/${n}`).querySelectorAll('.cell');
  const inColumns = n => cells(n).map(c => { const [who, text] = c.children; return [who.childNodes[0].textContent, text.textContent]; });
  /** Without what only shows in columns. */
  const stacked = n => cells(n).map(c => c.querySelector('.who')).filter(who => !who.classList.contains('column')).map(who => who.textContent);
  /** What only shows when stacked. */
  const more = n => rowOf(`main/${n}`).querySelectorAll('.more').map(part => part.textContent);
  assert.deepEqual(inColumns(1), [['Eager Wolf Son', 'en 1'], ['Horlivý Vlčí syn', 'cs 1'], ['Gorliwy Wilczy Syn', 'pl 1']]);
  assert.deepEqual(inColumns(2), [['Marvin', 'en 2'], ['Marvin', 'cs 2'], ['Marvin', 'pl 2']]);
  assert.deepEqual([1, 2, 3].map(stacked), [['Eager Wolf Son · Horlivý Vlčí syn · Gorliwy Wilczy Syn'], ['Marvin'], ['Eager Wolf Son · Horlivý Vlčí syn']]);
  assert.deepEqual([1, 2, 3].map(more), [[' · Horlivý Vlčí syn · Gorliwy Wilczy Syn'], [], [' · Horlivý Vlčí syn']]);
  press('English'); // off: Czech is the first one now
  assert.deepEqual([1, 2, 3].map(stacked), [['Horlivý Vlčí syn · Gorliwy Wilczy Syn'], ['Marvin'], ['Horlivý Vlčí syn · Eager Wolf Son']]);
});

test('percentages at the title: "100% · 96%", in words in the tooltip; "…" until they are there', () => {
  const { ui, q } = setup(), at = progress => { ui.render(viewOf([line(1)]), { progress }); return q('.title .pct'); };
  const some = at({ words: 240, translatedWords: 240, approvedWords: 231, translated: 100, approved: 96 });
  assert.equal(some.textContent, '100% · 96%');
  assert.equal(some.title, 'Translated: 240 of 240 words. Approved: 231 of 240.');
  const colours = mark => mark.children.map(c => c.className);
  assert.deepEqual(colours(some), ['translated', 'approved']);
  assert.deepEqual(colours(at({ words: 5, translatedWords: 0, approvedWords: 0, translated: 0, approved: 0 })), ['zero', 'zero']);
  assert.equal(at(undefined).textContent, '…');
  assert.equal(at(null), null);
});

test('previous and next dialogue below the conversation: percentages and opening words', () => {
  const { ui, q, all, calls } = setup();
  const some = { words: 240, translatedWords: 240, approvedWords: 231, translated: 100, approved: 96 };
  const buttons = () => all('.near button');
  ui.render(viewOf([line(1)]), { neighbours: { previous: { text: 'Můžeš mi povědět něco o ostrově?', progress: some }, next: { text: null, progress: undefined } } });
  const [previous, next] = buttons();
  assert.match(previous.textContent, /^‹ Previous Dialogue100% · 96%Můžeš mi povědět něco o ostrově\?$/);
  assert.match(next.textContent, /^…Next Dialogue ›$/);
  assert.deepEqual([previous.title, next.title], ['Můžeš mi povědět něco o ostrově?', '']);
  assert.equal(previous.querySelector('.pct').title, 'Translated: 240 of 240 words. Approved: 231 of 240.');
  previous.click();
  next.click();
  assert.deepEqual(calls, [['onNeighbour', -1], ['onNeighbour', 1]]);
  assert.equal(q('.near').parentNode, q('.conv').parentNode); // it stays while the conversation scrolls

  ui.render(viewOf([line(1)]), { neighbours: { previous: null, next: { text: 'Ahoj', progress: null } } });
  assert.deepEqual(buttons(), [previous, next]); // the same elements: a press isn't lost when texts arrive in the middle of it
  assert.deepEqual([previous.disabled, next.disabled, previous.textContent, next.textContent, previous.title], [true, false, '‹ Previous Dialogue', 'Next Dialogue ›Ahoj', '']);
  for (const neighbours of [null, undefined]) {
    ui.render(viewOf([line(1)]), { neighbours });
    assert.equal(q('.near').hidden, true);
  }
});

/** Drags a heading or button by its middle to a place, given in items of 100 px. */
function dragTo(doc, nodes, from, x) {
  nodes.forEach((n, i) => { n.rect = { left: i * 100, width: 100 }; });
  nodes[from].dispatch('pointerdown', { clientX: from * 100 + 50, button: 0, buttons: 1 });
  doc.body.dispatch('pointermove', { clientX: x, buttons: 1 });
  doc.body.dispatch('pointerup', { clientX: x, buttons: 0 });
  nodes[from].click();
  doc.runTimers();
}
const isLanguage = b => ['EN', 'CS', 'PL'].includes(b.textContent);

test('dropping a heading reorders columns, stacked texts and buttons, and is remembered', () => {
  const { doc, ui, all, rowOf, calls } = setup();
  ui.render(viewOf([line(1)]), {});
  const seen = () => [all('.hdr span').map(s => s.textContent), all('.sw button').filter(isLanguage).map(b => b.textContent), rowOf('main/1').querySelectorAll('[lang]').map(s => s.getAttribute('lang'))];
  assert.deepEqual(seen(), [['EN', 'CS', 'PL'], ['EN', 'CS', 'PL'], ['en', 'cs', 'pl']]);
  dragTo(doc, all('.hdr span'), 2, 120);
  assert.deepEqual(seen(), [['EN', 'PL', 'CS'], ['EN', 'PL', 'CS'], ['en', 'pl', 'cs']]);
  assert.match(rowOf('main/1').querySelector('.cell').textContent, /en 1/);
  dragTo(doc, all('.sw button').filter(isLanguage), 0, 290);
  assert.deepEqual(seen(), [['PL', 'CS', 'EN'], ['PL', 'CS', 'EN'], ['pl', 'cs', 'en']]);
  assert.deepEqual(calls, []);
  const again = setup({ doc });
  again.ui.render(viewOf([line(1)]), {});
  assert.deepEqual(again.all('.hdr span').map(s => s.textContent), ['PL', 'CS', 'EN']);
});

test('dragging a language button does not switch the language off; a click still does', () => {
  const { doc, ui, all, press } = setup();
  ui.render(viewOf([line(1)]), {});
  dragTo(doc, all('.sw button').filter(isLanguage), 1, 20);
  assert.deepEqual(all('.hdr span').map(s => s.textContent), ['CS', 'EN', 'PL']);
  press('Czech');
  assert.deepEqual(all('.hdr span').map(s => s.textContent), ['EN', 'PL']);
});

test('a hidden language keeps its place in the order', () => {
  const { doc, ui, all, press } = setup();
  ui.render(viewOf([line(1)]), {});
  press('Czech'); // the middle one
  dragTo(doc, all('.hdr span'), 1, 20);
  press('Czech');
  assert.deepEqual(all('.hdr span').map(s => s.textContent), ['PL', 'CS', 'EN']);
});

test('settings saved by the version before keep their languages and layout; a broken order gives the usual one', () => {
  const doc = fakeDom();
  for (const order of ['', ',"order":["cs","cs","en"]']) {
    doc.defaultView.localStorage.setItem(dialogueUi.SETTINGS_KEY, `{"layout":"columns","langs":{"en":false,"cs":true,"pl":true},"open":true${order}}`);
    const { ui, all, q } = setup({ doc });
    ui.render(viewOf([line(1)]), {});
    assert.deepEqual([all('.hdr span').map(s => s.textContent), all('.sw button').filter(isLanguage).map(b => b.textContent)], [['CS', 'PL'], ['EN', 'CS', 'PL']]);
    assert.equal(q('[aria-label="Columns"]').getAttribute('aria-pressed'), 'true');
  }
});

test('a choice: chip, arrow, size, warning', () => {
  const { ui, rowOf, calls } = setup();
  ui.render(viewOf([choice(0, { summary: '+4 lines, 4 not approved', warning: 'Czech wording differs from the spoken line' }), choice(1, { open: null, summary: null })]), {});
  assert.match(rowOf('m0.0').textContent, /Choice.*en c0.*\+4 lines, 4 not approved.*Czech wording differs/);
  const arrow = rowOf('m0.0').querySelector('.tw');
  assert.equal(arrow.getAttribute('aria-expanded'), 'false');
  arrow.click();
  assert.deepEqual(calls, [['onToggle', 'm0.0']]);
  assert.equal(rowOf('m0.1').querySelector('.tw'), null);
});

test('a group: expand all, collapse all, or neither', () => {
  const { ui, rowOf, calls } = setup();
  ui.render(viewOf([group()]), {});
  assert.equal(rowOf('m0').querySelector('button').textContent, 'Expand all');
  rowOf('m0').querySelector('button').click();
  ui.render(viewOf([group({ allOpen: true })]), {});
  rowOf('m0').querySelector('button').click();
  assert.deepEqual(calls, [['onToggleAll', 'm0', true], ['onToggleAll', 'm0', false]]);
  ui.render(viewOf([group({ optionIds: [] })]), {});
  assert.equal(rowOf('m0').querySelector('button'), null);
});

test('the header, its message, and the place switcher', () => {
  const { ui, q, press, calls } = setup();
  ui.render(viewOf([line(1)], { header: { title: 'Marvin', detail: 'SCENE', place: { index: 1, count: 16 } }, message: 'Seemingly unused in-game' }), {});
  assert.match(q('.about').textContent, /Seemingly unused in-game.*Marvin.*SCENE.*Place 2 of 16/);
  press('Previous place', 'Next place');
  assert.deepEqual(calls, [['onPlace', -1], ['onPlace', 1]]);
  ui.render({ id: null, header: null, rows: [], message: 'Not part of a conversation', needPolish: [] }, {});
  assert.equal(q('.about').textContent, 'Not part of a conversation');
});

test('a notice with an action and a link; no view at all', () => {
  const { ui, q, calls } = setup();
  ui.render(null, { notice: { message: 'Couldn\'t open **this** line', actions: [{ id: 'retry', label: 'Try again' }], link: { href: 'https://crowdin.com/x#1', label: 'Open it' } } });
  assert.match(q('.notice').textContent, /Couldn't open this line/);
  q('.notice').querySelector('button').click();
  assert.deepEqual(calls, [['onAction', 'retry']]);
  assert.equal(q('.notice').querySelector('a').href, 'https://crowdin.com/x#1');
  ui.render(viewOf([line(1)]), {});
  assert.equal(q('.notice').hidden, true);
});

test('a line being opened, a quiet notice, and tooltips of actions', () => {
  const { ui, rowOf, q } = setup();
  ui.render(viewOf([line(1), line(2)]), { openingId: '2', notice: { message: 'Open the `Data` folder', tone: 'info', actions: [{ id: 'a', label: 'A', title: 'Tip' }] } });
  assert.deepEqual([1, 2].map(n => rowOf(`main/${n}`).getAttribute('aria-busy')), [null, 'true']);
  assert.ok(q('.notice').classList.contains('info'));
  assert.equal(q('.notice').querySelector('code').textContent, 'Data');
  assert.equal(q('.notice').querySelector('button').title, 'Tip');
});

test('playing: the button, the pause sign and the progress', () => {
  const { ui, rowOf, calls } = setup();
  const show = more => ui.render(viewOf([line(1), line(2), line(3)]), { canPlay: key => key !== 'K_3', ...more });
  show();
  const button = n => rowOf(`main/${n}`).querySelector('.p');
  button(1).click();
  assert.deepEqual(calls, [['onPlay', 'K_1', 7]]);
  assert.equal(button(3).disabled, true);
  assert.equal(button(3).title, 'No recording');
  show({ playingKey: 'K_2' });
  assert.deepEqual([1, 2].map(n => button(n).getAttribute('aria-label')), ['Play the Polish recording', 'Pause']);
  ui.setProgress(0.5);
  assert.equal(rowOf('main/2').querySelector('.prog').style.transform, 'scaleX(0.5)');
  assert.notEqual(rowOf('main/1').querySelector('.prog').style.transform, 'scaleX(0.5)');
});

test('Polish is asked for rows that come into view, once, and only while it is shown', () => {
  const { doc, ui, rowOf, press, calls } = setup();
  const rows = [line(1, { pl: undefined }), line(2, { pl: undefined }), line(3), line(4, { id: null, pl: null }), group(), choice(0, { pl: undefined })];
  ui.render(viewOf(rows), {});
  const appear = (...ids) => doc.appear(el => ids.includes(el.dataset.row));
  appear('main/1', 'main/3', 'main/4', 'm0', 'm0.0'); // m0: a heading, which has no string
  appear('main/1');
  assert.deepEqual(calls, [['onRowsShown', ['1', 'c0']]]);
  assert.equal(rowOf('main/1').querySelector('[lang="pl"]').textContent, '…');
  press('Polish');
  calls.length = 0;
  appear('main/2');
  assert.deepEqual(calls, []);
  press('Polish');
  appear('main/2');
  assert.deepEqual(calls, [['onRowsShown', ['2']]]);
});

test('a redraw keeps the clicked row where it was', () => {
  const { ui, q, rowOf } = setup();
  const rows = more => [line(1), choice(0, { open: more }), ...(more ? [line(20, { indent: 1 }), line(21, { indent: 1 })] : []), choice(1), line(2), line(3), line(4), line(5)];
  const list = q('.conv');
  list.height = 100;
  ui.render(viewOf(rows(true)), {});
  list.scrollTop = 40;
  const at = () => rowOf('m0.1').offsetTop - list.scrollTop;
  rowOf('m0.1').querySelector('.go').click();
  const before = [at(), list.scrollTop];
  ui.render(viewOf(rows(false)), {}); // the branch above it closed
  assert.equal(at(), before[0]);
  assert.notEqual(list.scrollTop, before[1]);
});

test('a new conversation shows its selected row; one already in view stays where it is', () => {
  const { ui, q, rowOf } = setup();
  const rows = selected => Array.from({ length: 30 }, (_, i) => line(i, { selected: i === selected }));
  const list = q('.conv');
  list.height = 200;
  const isInView = n => { const top = rowOf(`main/${n}`).offsetTop - list.scrollTop; return top >= 26 && top + 20 <= 200; }; // 26: the column heads cover the top
  ui.render(viewOf(rows(20)), {});
  assert.ok(isInView(20));
  const top = list.scrollTop;
  ui.render(viewOf(rows(21)), {});
  assert.equal(list.scrollTop, top);
  ui.render(viewOf(rows(2)), {});
  assert.ok(isInView(2));
  ui.render(viewOf(rows(1), { id: 'OTHER' }), {});
  assert.ok(isInView(1));
});

test('a row under the column heads is not in view', () => {
  const { ui, q, rowOf } = setup();
  const rows = selected => Array.from({ length: 30 }, (_, i) => line(i, { selected: i === selected }));
  const list = q('.conv');
  list.height = 200;
  ui.render(viewOf(rows(20)), {});
  list.scrollTop = rowOf('main/18').offsetTop - 10;
  ui.render(viewOf(rows(18)), {});
  assert.ok(rowOf('main/18').offsetTop - list.scrollTop >= 26);
});

test('while the texts arrive, a conversation stays at its top; not once the user has scrolled', () => {
  const { doc, ui, q, rowOf } = setup();
  const rows = more => Array.from({ length: 30 }, (_, i) => line(i, { selected: i === 3, ...more }));
  const list = q('.conv');
  list.height = 200;
  doc.heightOf = el => (!/^row\b/.test(el.className) ? null : /…/.test(el.textContent) ? 20 : /delší/.test(el.textContent) ? 45 : 30);
  const top = () => rowOf('main/3').offsetTop - list.scrollTop;
  ui.render(viewOf(rows({ loading: true, en: '', cs: '', pl: undefined, id: null })), {});
  const small = top();
  ui.render(viewOf(rows()), {});
  assert.equal(list.scrollTop, 0);
  assert.ok(top() > small);

  list.dispatch('wheel');
  list.scrollTop = 10;
  const before = top();
  ui.render(viewOf(rows({ cs: 'delší' })), {});
  assert.equal(top(), before);
});

test('rows that did not change are not drawn again', () => {
  const { ui, rowOf } = setup();
  ui.render(viewOf([line(1), line(2)]), {});
  const [first, second] = [rowOf('main/1'), rowOf('main/2')];
  ui.render(viewOf([line(1), label('or'), line(2, { cs: 'nové' })]), {});
  assert.equal(rowOf('main/1'), first);
  assert.notEqual(rowOf('main/2'), second);
  assert.equal(first.parentNode.children.length, 3);
});

test('themes', () => {
  const { ui, pane } = setup();
  ui.setTheme('dark', 'rgb(44, 49, 57)');
  assert.equal(pane().children[0].getAttribute('data-theme'), 'dark');
  assert.equal(pane().children[0].style['--panel'], 'rgb(44, 49, 57)');
});

// ---- the text box ----

const editing = (id, text, more = {}) => ({ editor: { id: String(id), text, isEditable: true, isChanged: false, isBusy: false, message: null, ...more } });
const czech = (rowOf, id) => rowOf(id).querySelector('[data-lang="cs"]');

test('the selected line\'s Czech text is a box, in columns and stacked; others are text', () => {
  const { ui, rowOf, all, press } = setup();
  for (const layout of ['Columns', 'Stacked']) {
    press(layout);
    ui.render(viewOf([line(1), line(2, { selected: true })]), editing(2, 'cs 2'));
    assert.equal(all('textarea').length, 1, layout);
    const box = czech(rowOf, 'main/2').querySelector('textarea');
    assert.deepEqual([box.value, box.getAttribute('lang'), box.getAttribute('aria-label')], ['cs 2', 'cs', 'Czech translation']);
    assert.equal(czech(rowOf, 'main/2').querySelector('span[lang="cs"]').hidden, true);
    assert.equal(czech(rowOf, 'main/1').querySelector('[lang="cs"]').hidden, false);
  }
  press('Czech');
  assert.equal(all('textarea').length, 0);
  press('Czech');
  assert.equal(all('textarea').length, 1);
});

test('not editable, or no string selected: plain text, as before', () => {
  const { ui, rowOf, all } = setup();
  const rows = [line(1, { selected: true })];
  for (const state of [editing(1, 'cs 1', { isEditable: false }), { editor: null }, {}, editing(7, 'another string')]) {
    ui.render(viewOf(rows), editing(1, 'cs 1'));
    assert.equal(all('textarea').length, 1);
    ui.render(viewOf(rows), state);
    assert.equal(all('textarea').length, 0);
    assert.equal(czech(rowOf, 'main/1').querySelector('[lang="cs"]').hidden, false);
  }
});

test('a string that is there twice has the box only in the clicked row', () => {
  const { ui, rowOf, all } = setup();
  const rows = [choice(0, { id: '1', cs: 'cs 1', selected: true }), line(1, { selected: true })];
  const boxIn = () => all('textarea').map(b => b.closest('.row').dataset.row);
  ui.render(viewOf(rows), editing(1, 'cs 1'));
  assert.deepEqual(boxIn(), ['m0.0']);
  rowOf('main/1').querySelector('.go').click();
  ui.render(viewOf(rows), editing(1, 'cs 1'));
  assert.deepEqual(boxIn(), ['main/1']);
  assert.equal(czech(rowOf, 'm0.0').querySelector('[lang="cs"]').hidden, false);
  rowOf('m0.0').querySelector('.tw').click(); // opening the branch isn't a reason to take the box away
  ui.render(viewOf([line(9), ...rows]), editing(1, 'cs 1'));
  assert.equal(boxIn().length, 1);
});

test('typing survives a redraw: same node, same caret, same text', () => {
  const { doc, ui, q, calls } = setup();
  ui.render(viewOf([line(1, { selected: true, pl: undefined }), line(2)]), editing(1, 'cs 1'));
  const box = q('textarea');
  box.focus();
  box.value = 'cs new 1';
  box.setSelectionRange(6, 6);
  box.dispatch('input');
  assert.deepEqual(calls, [['onType', 'cs new 1']]);
  doc.resized(); // a redraw before the controller has answered
  assert.deepEqual([box.value, box.selectionStart], ['cs new 1', 6]);
  ui.render(viewOf([line(0), line(1, { selected: true, pl: 'pl 1' }), line(2)]), editing(1, 'cs new 1', { isChanged: true }));
  assert.equal(q('textarea'), box);
  assert.deepEqual([box.value, box.selectionStart, box.selectionEnd, doc.focused === box], ['cs new 1', 6, 6, true]);
});

test('another text from Crowdin replaces the one in the box; the caret stays as far as it can', () => {
  const { doc, ui, q } = setup();
  ui.render(viewOf([line(1, { selected: true })]), editing(1, 'cs 1'));
  const box = q('textarea');
  box.focus();
  box.setSelectionRange(2, 2);
  ui.render(viewOf([line(1, { selected: true })]), editing(1, 'a suggestion'));
  assert.deepEqual([box.value, box.selectionStart, doc.focused === box], ['a suggestion', 2, true]);
});

test('the box goes to another line: the cursor doesn\'t go with it by itself', () => {
  const { doc, ui, q, rowOf } = setup();
  ui.render(viewOf([line(1, { selected: true }), line(2)]), editing(1, 'cs 1'));
  q('textarea').focus();
  ui.render(viewOf([line(1), line(2, { selected: true })]), editing(2, 'cs 2'));
  assert.equal(q('textarea').closest('.row'), rowOf('main/2'));
  assert.equal(doc.focused, null);
  assert.equal(ui.focusBox(), true);
  assert.deepEqual([doc.focused, q('textarea').selectionStart], [q('textarea'), 4]);
  ui.render(viewOf([line(1)]), {});
  assert.equal(ui.focusBox(), false);
});

test('Ctrl+Enter and "Save" reach onSave; no key reaches Crowdin', () => {
  const { doc, ui, q, calls } = setup(), seen = [];
  const types = ['keydown', 'keypress', 'keyup', 'beforeinput', 'input', 'paste', 'cut', 'copy', 'contextmenu', 'mousedown', 'click'];
  for (const type of types) doc.body.addEventListener(type, e => seen.push(e.type));
  ui.render(viewOf([line(1, { selected: true })]), editing(1, 'cs new', { isChanged: true }));
  const box = q('textarea');
  for (const type of types) assert.equal(box.dispatch(type, { key: 'Enter' }).defaultPrevented, false, type); // the box works as any other
  assert.deepEqual([seen, calls.filter(c => c[0] !== 'onType')], [[], []]);
  assert.equal(box.dispatch('keydown', { key: 'Enter', ctrlKey: true }).defaultPrevented, true);
  assert.equal(box.dispatch('keydown', { key: 'Enter', metaKey: true }).defaultPrevented, true);
  q('.save').click();
  assert.deepEqual(calls.filter(c => c[0] !== 'onType'), [['onSave', 'main/1'], ['onSave', 'main/1'], ['onSave', 'main/1']]);
  assert.equal(q('.save').dispatch('mousedown').defaultPrevented, true); // the cursor stays in the box
});

test('"Save" is there only after a change; messages are under the box', () => {
  const { ui, q } = setup();
  const show = more => { ui.render(viewOf([line(1, { selected: true })]), editing(1, 'cs 1', more)); return [q('.save').hidden, q('.save').textContent, !!q('.save').disabled, q('.problem').hidden, q('.problem').textContent]; };
  assert.deepEqual(show({}), [true, 'Save', false, true, '']);
  assert.deepEqual(show({ isChanged: true }), [false, 'Save', false, true, '']);
  assert.deepEqual(show({ isChanged: true, isBusy: true }), [false, 'Saving…', true, true, '']);
  assert.deepEqual(show({ isChanged: true, message: 'Not yet.' }), [false, 'Save', false, false, 'Not yet.']);
});

test('a click on Czech text asks for the box, elsewhere in the row not', () => {
  const { ui, rowOf, q, calls } = setup();
  ui.render(viewOf([line(1), line(2, { selected: true })]), editing(2, 'cs 2'));
  const text = lang => rowOf('main/1').querySelector(`[lang="${lang}"]`);
  for (const lang of ['cs', 'en', 'pl']) text(lang).dispatch('click');
  assert.deepEqual(calls, [['onLine', '1', true], ['onLine', '1', false], ['onLine', '1', false]]);
  calls.length = 0;
  q('textarea').dispatch('click');
  q('.save').dispatch('click');
  assert.deepEqual(calls, [['onSave', 'main/2']]);
});

test('a locked box keeps its place and the cursor, but takes no text', () => {
  const { doc, ui, q } = setup();
  const rows = viewOf([line(1, { selected: true }), line(2)]);
  ui.render(rows, editing(1, 'cs new'));
  const box = q('textarea');
  assert.deepEqual([box, box.readOnly], [ui.box, false]);
  box.focus();
  ui.render(rows, { ...editing(1, 'cs new', { isLocked: true }), openingId: '2' });
  assert.deepEqual([q('textarea') === box, box.readOnly, doc.focused === box], [true, true, true]);
  ui.render(viewOf([line(1), line(2, { selected: true })]), editing(2, 'cs 2'));
  assert.equal(box.readOnly, false);
});
