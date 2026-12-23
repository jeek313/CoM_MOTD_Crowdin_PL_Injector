'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createPlayerUi } = require('../CoM_MOTD_Crowdin_PL_Injector/src/playerUi.js');
const { fakeDom } = require('./helpers/fakeDom.js');

const STATUS = { message: 'No recording for this line.', tone: 'info' };

test('compact, for Side-by-Side: only the message, and nothing at all without one', () => {
  const ui = createPlayerUi(fakeDom(), {}), part = cls => ui.host.shadowRoot.querySelector(cls);
  const shown = () => ['.pl-text', '.controls', '.status'].map(cls => !part(cls).hidden);
  assert.deepEqual([ui.host.hidden, shown()], [false, [true, true, false]]);
  ui.setCompact(true);
  assert.equal(ui.host.hidden, true);
  assert.match(part('style').textContent, /[^\w.\]]\[hidden\] \{ display: none !important; \}/); // parts have a display of their own
  ui.setStatus(STATUS);
  assert.deepEqual([ui.host.hidden, shown(), part('.status').textContent], [false, [false, false, true], STATUS.message]);
  ui.setStatus(null);
  assert.equal(ui.host.hidden, true);
  ui.setCompact(false);
  assert.deepEqual([ui.host.hidden, shown()], [false, [true, true, false]]);
});

test('compact: an open list of voices closes', () => {
  const ui = createPlayerUi(fakeDom(), {}), part = cls => ui.host.shadowRoot.querySelector(cls);
  ui.setLine({ fileName: 'SVM_1_BYE', voices: [1, 2], voice: 1 });
  part('.voice-btn').click();
  assert.equal(part('.voice-menu').hidden, false);
  ui.setCompact(true);
  assert.equal(part('.voice-menu').hidden, true);
});
