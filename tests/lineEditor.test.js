'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const lineEditor = require('../CoM_MOTD_Crowdin_PL_Injector/src/lineEditor.js');

const SEVERAL = 'Several strings are selected in Crowdin. Save there, or select only this one.';
const NOT_SAVED = "Crowdin hasn't saved this yet. See its message next to the translation.";

function setup({ saved = { 11: 'Ahoj.', 12: 'Sbohem.' } } = {}) {
  const crowdin = { id: '11', texts: { ...saved }, isEditable: true, outcome: 'pressed', presses: [], listeners: [] }; // `id`: the string that is open there
  const box = {
    read: id => (id === crowdin.id ? { text: crowdin.texts[id], isEditable: crowdin.isEditable } : null),
    write: (id, text) => { if (id !== crowdin.id || !crowdin.isEditable) return false; crowdin.texts[id] = text; return true; },
    save: id => { crowdin.presses.push([id, crowdin.texts[id]]); return crowdin.outcome; },
    onSaved: fn => { crowdin.listeners.push(fn); return () => {}; },
  };
  const waits = [];
  let changes = 0;
  const editor = lineEditor.create({ box, savedText: id => saved[id], onChange: () => { changes++; }, wait: ms => new Promise(done => waits.push({ ms, done })) });
  const settle = async () => { for (let i = 0; i < 6; i++) await new Promise(done => setImmediate(done)); };
  return {
    editor, crowdin, saved, waits, settle,
    get changes() { return changes; },
    /** Lets the waits of this length end. */
    pass: async ms => { for (const w of waits.filter(one => one.ms === ms)) { waits.splice(waits.indexOf(w), 1); w.done(); } await settle(); },
    report: async id => { crowdin.listeners.forEach(fn => fn(id)); await settle(); },
  };
}

test('shows what Crowdin\'s box holds, also a suggestion picked there later', async () => {
  const t = setup();
  assert.equal(t.editor.state, null);
  t.editor.select('11');
  assert.deepEqual(t.editor.state, { id: '11', text: 'Ahoj.', isEditable: true, isChanged: false, isBusy: false, message: null });
  await t.pass(300);
  const { changes } = t;
  await t.pass(300);
  assert.equal(t.changes, changes); // nothing new: nothing to draw
  t.crowdin.texts[11] = 'Nazdar.';
  await t.pass(300);
  assert.deepEqual([t.editor.state.text, t.editor.state.isChanged, t.changes], ['Nazdar.', true, changes + 1]);
});

test('typing goes to Crowdin\'s box of the same string only', () => {
  const t = setup();
  t.editor.select('11');
  t.editor.type('Ahoj!');
  assert.deepEqual([t.crowdin.texts, t.editor.state.text, t.editor.state.isChanged], [{ 11: 'Ahoj!', 12: 'Sbohem.' }, 'Ahoj!', true]);
});

test('the string changed under the user\'s hands: the text goes nowhere', () => {
  const t = setup();
  t.editor.select('11');
  t.crowdin.id = '12';
  t.editor.type('Ahoj!');
  assert.deepEqual(t.crowdin.texts, { 11: 'Ahoj.', 12: 'Sbohem.' });
  assert.deepEqual([t.editor.state.text, t.editor.state.isEditable], ['Ahoj.', false]);
});

test('Crowdin\'s text changed a moment ago: what was typed onto the old one doesn\'t replace it', () => {
  const t = setup();
  t.editor.select('11');
  t.crowdin.texts[11] = 'A suggestion the user picked in Crowdin.';
  t.editor.type('Ahoj!');
  assert.equal(t.crowdin.texts[11], 'A suggestion the user picked in Crowdin.');
  assert.equal(t.editor.state.text, 'A suggestion the user picked in Crowdin.');
  t.editor.type('A suggestion the user picked in Crowdin!');
  assert.equal(t.crowdin.texts[11], 'A suggestion the user picked in Crowdin!');
});

test('a box that isn\'t there yet, or can\'t be edited: nothing is typed; it is taken over when it comes', async () => {
  const t = setup();
  t.crowdin.id = null;
  t.editor.select('11');
  assert.deepEqual([t.editor.state.text, t.editor.state.isEditable, t.editor.state.isChanged], ['Ahoj.', false, false]);
  t.crowdin.id = '11';
  await t.pass(300);
  assert.equal(t.editor.state.isEditable, true);
  t.crowdin.isEditable = false;
  await t.pass(300);
  assert.equal(t.editor.state.isEditable, false);
  t.editor.type('Ahoj!');
  await t.editor.save();
  assert.deepEqual([t.crowdin.texts[11], t.crowdin.presses], ['Ahoj.', []]);
});

test('isChanged compares with the saved Czech text', () => {
  const t = setup({ saved: { 11: 'Ahoj.', 12: null, 13: undefined } }); // 12: not translated; 13: its texts haven't arrived
  t.editor.select('11');
  t.editor.type('Ahoj!');
  assert.equal(t.editor.state.isChanged, true);
  t.editor.type('Ahoj.');
  assert.equal(t.editor.state.isChanged, false);
  t.crowdin.id = '12';
  t.crowdin.texts[12] = '';
  t.editor.select('12');
  assert.equal(t.editor.state.isChanged, false);
  t.editor.type('Sbohem.');
  assert.equal(t.editor.state.isChanged, true);
  t.crowdin.id = '13';
  t.crowdin.texts[13] = 'Něco.';
  t.editor.select('13');
  assert.equal(t.editor.state.isChanged, false);
});

test('selecting the same string again changes nothing; another starts anew; none stops the checks', async () => {
  const t = setup();
  t.editor.select('11');
  t.editor.type('Ahoj!');
  t.editor.select('11');
  assert.equal(t.editor.state.text, 'Ahoj!');
  assert.equal(t.waits.length, 1);
  t.crowdin.id = '12';
  t.editor.select('12');
  assert.deepEqual([t.editor.state.id, t.editor.state.text, t.editor.state.isChanged], ['12', 'Sbohem.', false]);
  await t.pass(300);
  assert.equal(t.waits.length, 1); // the check for the first string has ended
  t.editor.select(null);
  assert.equal(t.editor.state, null);
  await t.pass(300);
  assert.equal(t.waits.length, 0);
});

test('save: presses Crowdin\'s Save, and is done when Crowdin reports the string', async () => {
  const t = setup();
  t.editor.select('11');
  t.editor.type('Ahoj!');
  const saving = t.editor.save();
  assert.equal(t.editor.state.isBusy, true);
  t.editor.save(); // Ctrl+Enter twice
  await t.report('12'); // another string
  assert.equal(t.editor.state.isBusy, true);
  await t.report('11');
  assert.equal(await saving, true);
  assert.deepEqual(t.crowdin.presses, [['11', 'Ahoj!']]);
  assert.deepEqual([t.editor.state.isBusy, t.editor.state.isChanged, t.editor.state.message], [false, false, null]);
  await t.pass(2000);
  assert.equal(t.editor.state.message, null);
});

test('what is typed while Crowdin saves counts as a change afterwards', async () => {
  const t = setup();
  t.editor.select('11');
  t.editor.type('Ahoj!');
  t.editor.save();
  t.editor.type('Ahoj! Jak');
  await t.report('11');
  assert.deepEqual([t.editor.state.text, t.editor.state.isChanged], ['Ahoj! Jak', true]);
});

test('saved in Crowdin\'s own box: nothing is left to save here', async () => {
  const t = setup();
  t.editor.select('11');
  t.crowdin.texts[11] = 'Nazdar.';
  await t.pass(300);
  await t.report('11');
  assert.equal(t.editor.state.isChanged, false);
});

test('saved in Crowdin\'s own box right after typing there: the text is taken over as the saved one', async () => {
  const t = setup();
  t.editor.select('11');
  t.crowdin.texts[11] = 'Nazdar.'; // and Ctrl+Enter before the next look at the box
  await t.report('11');
  assert.deepEqual([t.editor.state.text, t.editor.state.isChanged], ['Nazdar.', false]);
  await t.pass(300);
  assert.equal(t.editor.state.isChanged, false);
  t.editor.type('Ahoj.');
  assert.equal(t.editor.state.isChanged, true);
});

test('save without a change does nothing', async () => {
  const t = setup();
  assert.equal(await t.editor.save(), false);
  t.editor.select('11');
  assert.equal(await t.editor.save(), false);
  assert.deepEqual(t.crowdin.presses, []);
});

test('save: several ticked, or no saved event in 2 s: the message', async () => {
  const t = setup();
  t.editor.select('11');
  t.editor.type('Ahoj!');
  t.crowdin.outcome = 'several';
  assert.equal(await t.editor.save(), false);
  assert.deepEqual([t.editor.state.message, t.editor.state.isBusy], [SEVERAL, false]);
  t.editor.type('Ahoj, ty!');
  assert.equal(t.editor.state.message, null);
  t.crowdin.outcome = 'unavailable';
  assert.equal(await t.editor.save(), false);
  assert.equal(t.editor.state.message, NOT_SAVED);
  t.crowdin.outcome = 'pressed';
  const saving = t.editor.save();
  assert.equal(t.editor.state.message, null);
  await t.pass(2000);
  assert.equal(await saving, false);
  assert.deepEqual([t.editor.state.message, t.editor.state.isBusy, t.editor.state.isChanged], [NOT_SAVED, false, true]);
  await t.report('11'); // the user answered Crowdin's question
  assert.deepEqual([t.editor.state.message, t.editor.state.isChanged], [null, false]);
});

test('Crowdin moves on while saving: the outcome isn\'t written under the next string', async () => {
  const t = setup();
  t.editor.select('11');
  t.editor.type('Ahoj!');
  const saving = t.editor.save();
  t.crowdin.id = '12';
  t.editor.select('12');
  assert.equal(t.editor.state.isBusy, false);
  await t.report('11');
  assert.equal(await saving, true);
  assert.deepEqual([t.editor.state.id, t.editor.state.isChanged, t.editor.state.message], ['12', false, null]);
});

test('Crowdin goes on before it reports the save: the new text stays, and isn\'t shown as the old one', async () => {
  const t = setup();
  t.editor.select('11');
  t.editor.type('Ahoj!');
  const saving = t.editor.save();
  t.crowdin.id = '12';
  await t.pass(300);
  assert.deepEqual([t.editor.state.text, t.editor.state.isBusy], ['Ahoj!', true]);
  await t.report('11');
  assert.equal(await saving, true);
  await t.pass(300);
  assert.deepEqual([t.editor.state.text, t.editor.state.isChanged, t.editor.state.isEditable], ['Ahoj!', false, false]);
});
