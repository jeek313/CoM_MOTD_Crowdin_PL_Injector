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

// A line's length rounds up, so a 0.96 s line doesn't read "0:00 / 0:00" (as if nothing had loaded).
test('formatTime can round up, for lengths', () => {
  assert.equal(util.formatTime(0.96, { up: true }), '0:01');
  assert.equal(util.formatTime(3.19, { up: true }), '0:04');
  assert.equal(util.formatTime(3, { up: true }), '0:03');
  assert.equal(util.formatTime(0, { up: true }), '0:00');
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

test('textStyle keeps the font and colour of a computed style', () => {
  const computed = {
    fontFamily: 'Roboto, Arial, sans-serif', fontSize: '15px', fontWeight: '400', fontStyle: 'normal',
    lineHeight: '22px', letterSpacing: 'normal', color: 'rgba(38, 50, 56, 0.87)', backgroundColor: 'white', margin: '4px',
  };
  assert.deepEqual(util.textStyle(computed), {
    fontFamily: 'Roboto, Arial, sans-serif', fontSize: '15px', fontWeight: '400', fontStyle: 'normal',
    lineHeight: '22px', letterSpacing: 'normal', color: 'rgba(38, 50, 56, 0.87)',
  });
  assert.equal(util.textStyle(null), null);
});

// Status messages mark button names **bold** and paths `code`; the player turns them into styled text.
test('markup splits text into plain, bold and code pieces', () => {
  assert.deepEqual(util.markup('Click **Check again** in `C:\\Games`.'), [
    { text: 'Click ' }, { text: 'Check again', bold: true }, { text: ' in ' }, { text: 'C:\\Games', code: true }, { text: '.' },
  ]);
  assert.deepEqual(util.markup('plain'), [{ text: 'plain' }]);
  assert.deepEqual(util.markup(''), []);
  assert.deepEqual(util.markup('a * b ** c ` d'), [{ text: 'a * b ** c ` d' }]); // unpaired marks stay text
});
