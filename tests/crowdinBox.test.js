'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crowdinBox = require('../CoM_MOTD_Crowdin_PL_Injector/src/crowdinBox.js');
const page = require('../CoM_MOTD_Crowdin_PL_Injector/src/crowdinPage.js');
const { fakeDom } = require('./helpers/fakeDom.js');
const { fakeEditor } = require('./helpers/fakeEditor.js');

function setup(view, { answers = {}, texts = { 11: 'Ahoj.', 12: 'Sbohem.' } } = {}) {
  const doc = fakeDom(), editor = fakeEditor(doc, view, { ...texts }), calls = [];
  const bridge = { call: async method => { calls.push(method); if (!(method in answers)) throw new Error('no answer'); return answers[method]; } };
  const section = doc.createElement('div'); // the extension's own
  doc.body.append(section);
  return { doc, editor, calls, section, box: crowdinBox.create({ doc, page, bridge, isOwn: target => target === section }) };
}
const savedEvent = (doc, detail) => doc.documentElement.dispatch('com-motd-pl:saved', { detail });

for (const view of ['comfortable', 'side-by-side']) {
  test(`${view}: read() gives the text of the open string only`, () => {
    const { box, editor } = setup(view);
    assert.deepEqual([box.read('11'), box.read('12'), box.read('99')], [{ text: 'Ahoj.', isEditable: true }, null, null]);
    editor.select('12');
    assert.deepEqual([box.read('11'), box.read('12')], [null, { text: 'Sbohem.', isEditable: true }]);
  });

  test(`${view}: write() fills the box of that string and tells Crowdin`, () => {
    const { box, editor } = setup(view);
    assert.equal(box.write('11', 'Nazdar.'), true);
    assert.deepEqual([editor.boxOf('11').value, editor.heard, editor.button.disabled], ['Nazdar.', ['11'], false]);
    assert.equal(box.write('11', 'Nazdar.'), true);
    assert.deepEqual(editor.heard, ['11']); // it's there already: nothing to tell
  });

  test(`${view}: write() to a string that isn't open changes nothing and says so`, () => {
    const { box, editor } = setup(view);
    assert.equal(box.write('12', 'Nazdar.'), false);
    editor.select('12');
    assert.equal(box.write('11', 'Nazdar.'), false);
    assert.deepEqual([editor.boxOf('12').value, editor.heard, editor.saved], ['Sbohem.', [], []]);
  });

  test(`${view}: save() presses Crowdin's Save once`, () => {
    const { box, editor } = setup(view);
    box.write('11', 'Nazdar.');
    assert.equal(box.save('11'), 'pressed');
    assert.deepEqual(editor.saved, [['11', 'Nazdar.']]);
  });

  test(`${view}: save() without an enabled button, or for a string that isn't open: "unavailable"`, () => {
    const { box, editor } = setup(view);
    assert.equal(box.save('11'), 'unavailable'); // nothing has changed
    box.write('11', 'Nazdar.');
    assert.equal(box.save('12'), 'unavailable');
    editor.button.remove();
    assert.equal(box.save('11'), 'unavailable');
    assert.deepEqual(editor.saved, []);
  });

  test(`${view}: a read-only or disabled box is not editable`, () => {
    for (const lock of ['readOnly', 'disabled']) {
      const { box, editor } = setup(view);
      editor.boxOf('11')[lock] = true;
      assert.deepEqual(box.read('11'), { text: 'Ahoj.', isEditable: false });
      assert.equal(box.write('11', 'Nazdar.'), false);
      assert.equal(editor.boxOf('11').value, 'Ahoj.');
    }
  });
}

test('save() with other strings ticked presses nothing: "several"', () => {
  const { box, editor } = setup('side-by-side');
  box.write('11', 'Nazdar.');
  editor.tick('12');
  assert.equal(box.save('11'), 'several');
  editor.tick('11', false); // now it would save the other one only
  assert.equal(box.save('11'), 'several');
  editor.tick('12', false);
  assert.equal(box.save('11'), 'unavailable');
  assert.deepEqual(editor.saved, []);
  editor.tick('11');
  assert.equal(box.save('11'), 'pressed');
});

test('tickedIds: the ticked rows of Side-by-Side, none in the normal view', () => {
  const { doc, editor } = setup('side-by-side');
  assert.deepEqual(page.tickedIds(doc), ['11']);
  editor.tick('12');
  assert.deepEqual(page.tickedIds(doc), ['11', '12']);
  assert.deepEqual(page.tickedIds(setup('comfortable').doc), []);
});

test('onSaved: hears what Crowdin has saved, until it is stopped; the page is asked once', async () => {
  const { doc, box, calls } = setup('comfortable', { answers: { watchSaves: true } }), first = [], second = [];
  assert.deepEqual(calls, []);
  const stop = box.onSaved(id => first.push(id));
  box.onSaved(id => second.push(id));
  assert.deepEqual(calls, ['watchSaves']);
  savedEvent(doc, '"11"');
  for (const other of [undefined, null, 'x', '{}', '11', { id: '11' }]) savedEvent(doc, other); // only an ID as JSON text
  stop();
  savedEvent(doc, '"12"');
  assert.deepEqual([first, second], [['11'], ['11', '12']]);
});

test('onSaved: a page that can\'t tell is asked again next time, and nothing breaks', async () => {
  const { box, calls } = setup('comfortable');
  box.onSaved(() => {});
  await new Promise(done => setImmediate(done));
  box.onSaved(() => {});
  await new Promise(done => setImmediate(done));
  box.write('11', 'Nazdar.');
  assert.equal(box.save('11'), 'pressed'); // the last chance to hear of it
  assert.deepEqual(calls, ['watchSaves', 'watchSaves', 'watchSaves']);
});

test('movesOn: Crowdin\'s setting; no answer counts as no', async () => {
  assert.equal(await setup('comfortable', { answers: { movesOn: true } }).box.movesOn(), true);
  assert.equal(await setup('comfortable', { answers: { movesOn: false } }).box.movesOn(), false);
  assert.equal(await setup('comfortable').box.movesOn(), false);
});

for (const view of ['comfortable', 'side-by-side']) {
  test(`${view}: held focus comes back from Crowdin's box, but not from its search field`, () => {
    const { doc, editor, section, box } = setup(view), search = doc.createElement('input');
    doc.body.append(search);
    const hold = box.holdFocus(section, () => assert.fail('nobody has clicked'));
    section.focus();
    editor.boxOf('11').focus();
    assert.equal(doc.focused, section);
    editor.select('12');
    editor.boxOf('12').focus();
    assert.equal(doc.focused, section);
    search.focus();
    assert.equal(doc.focused, search);
    hold.release();
    editor.boxOf('12').focus();
    assert.equal(doc.focused, editor.boxOf('12'));
  });
}

test('a real click in Crowdin lets go', () => {
  const { doc, editor, section, box } = setup('comfortable');
  let taken = 0;
  const hold = box.holdFocus(section, () => { taken++; });
  editor.boxOf('11').dispatch('mousedown', { isTrusted: false }); // a jump's own press
  section.dispatch('mousedown', { isTrusted: true });
  editor.boxOf('11').focus();
  assert.deepEqual([taken, doc.focused], [0, section]);
  editor.boxOf('11').dispatch('mousedown', { isTrusted: true });
  editor.boxOf('11').focus();
  assert.deepEqual([taken, doc.focused], [1, editor.boxOf('11')]);
  editor.boxOf('11').dispatch('mousedown', { isTrusted: true });
  hold.release();
  assert.equal(taken, 1);
});
