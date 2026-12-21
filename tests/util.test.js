'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const util = require('../CoM_MOTD_Crowdin_PL_Injector/src/util.js');

test('latest guard: older tokens stop being current', () => {
  const g = util.createLatestGuard();
  const a = g.next();
  const b = g.next();
  assert.equal(g.isCurrent(a), false);
  assert.equal(g.isCurrent(b), true);
});

test('formatTime', () => {
  assert.equal(util.formatTime(0), '0:00');
  assert.equal(util.formatTime(3.19), '0:03');
  assert.equal(util.formatTime(75), '1:15');
  assert.equal(util.formatTime(NaN), '0:00');
});

test('isDarkColor', () => {
  assert.equal(util.isDarkColor('rgb(255, 255, 255)'), false);
  assert.equal(util.isDarkColor('rgb(30, 30, 30)'), true);
  assert.equal(util.isDarkColor('rgba(20, 22, 25, 1)'), true);
  assert.equal(util.isDarkColor('transparent'), false);
});

test('debounce runs once after the last call', async () => {
  let calls = 0;
  const d = util.debounce(() => { calls++; }, 20);
  d(); d(); d();
  await new Promise(r => setTimeout(r, 60));
  assert.equal(calls, 1);
});
