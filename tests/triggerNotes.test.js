'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const triggerNotes = require('../CoM_MOTD_Crowdin_PL_Injector/src/triggerNotes.js');

const noTitle = () => null;

test('a described function: its text, quest and name', () => {
  assert.deepEqual(triggerNotes.header('EVENTSMANAGER_FAQ001', noTitle),
    { text: 'Remarks while looking for the missing messenger', quest: null, name: 'EVENTSMANAGER_FAQ001' });
  assert.deepEqual(triggerNotes.header('KQ406_FinishCutscene_Start', code => (code === 'KQ406' ? 'Loď v přístavu' : null)),
    { text: 'Cutscene: Grayson finds Anskar alive', quest: 'Loď v přístavu', name: 'KQ406_FINISHCUTSCENE_START' });
});

test('general headers for functions without a description', () => {
  const text = name => triggerNotes.header(name, noTitle).text;
  assert.equal(text('NEW_CUTSCENE_X'), 'Cutscene');
  assert.equal(text('NEW_THING_START'), 'Cutscene');
  assert.equal(text('NEW_BED_S1'), 'Not in a conversation: said while using an object');
  assert.equal(text('ZS_NEW'), 'Not in a conversation: part of a character\'s routine');
  assert.equal(text('NEW_THING'), 'Not in a conversation');
  assert.equal(text('constructor'), 'Not in a conversation');
});

test('the quest code is found anywhere in the name, but not inside a longer word', () => {
  const code = name => { let found = null; triggerNotes.header(name, c => { found = c; return null; }); return found; };
  assert.equal(code('EVT_SQ512_ROOSE_STING'), 'SQ512');
  assert.equal(code('Q308EXECUTION'), 'Q308');
  assert.equal(code('EVENTSMANAGER_SQ407'), 'SQ407');
  assert.equal(code('XSQ4071'), null);
});

test('a note for a single line, whatever its case', () => {
  assert.equal(triggerNotes.lineNote('dia_marvin_mg103_start_15_01'), 'A flash of light at the start of the lesson');
  assert.equal(triggerNotes.lineNote('DIA_Kurt_Q104_Jorn_701_01'), null);
  assert.equal(triggerNotes.lineNote('toString'), null);
});
