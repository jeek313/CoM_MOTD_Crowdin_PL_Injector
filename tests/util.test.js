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
  assert.equal(util.isDarkColor('color(srgb 0.172549 0.192157 0.223529)'), true); // how Chrome gives a mixed colour
  assert.equal(util.isDarkColor('color(srgb 0.96 0.97 0.98)'), false);
});

test('backgroundOf: the first solid colour behind an element, past see-through ones', () => {
  const node = (backgroundColor, parentElement = null) => ({ nodeType: 1, backgroundColor, parentElement });
  const styleOf = n => n, body = node('rgb(33, 37, 43)');
  for (const seeThrough of ['rgba(0, 0, 0, 0)', 'transparent', '', 'color(srgb 0.172549 0.192157 0.223529 / 0.5)', 'rgba(255, 255, 255, 0.08)', 'rgb(255 255 255 / 0)']) {
    assert.equal(util.backgroundOf(node(seeThrough, node('rgba(0, 0, 0, 0)', body)), styleOf), 'rgb(33, 37, 43)', seeThrough);
  }
  for (const solid of ['rgb(1, 2, 3)', 'rgba(1, 2, 3, 1)', 'color(srgb 0.1 0.2 0.3)']) assert.equal(util.backgroundOf(node(solid, body), styleOf), solid);
  assert.equal(util.backgroundOf(node('transparent'), styleOf), '');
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

// Disk sizes the way Windows shows them (1024-based, labelled GB/MB).
test('formatSize: GB with one decimal, MB whole', () => {
  assert.equal(util.formatSize(2_690_000_000), '2.5 GB');
  assert.equal(util.formatSize(48_366_405), '46 MB');
  assert.equal(util.formatSize(1_073_741_824), '1.0 GB');
  assert.equal(util.formatSize(10), '1 MB');
});

// Long work is split so that the page can react in between.
test('createPacer: says when a slice is long, and measures the longest', async () => {
  let t = 0, turns = 0;
  const pace = util.createPacer({ sliceMs: 10, now: () => t, yieldFn: async () => { turns++; t += 100; } });
  t = 9;
  assert.equal(pace.isLong(), false);
  t = 12;
  assert.equal(pace.isLong(), true);
  await pace.pause();
  assert.equal(turns, 1);
  assert.equal(pace.isLong(), false); // the time while paused doesn't count
  t += 7;
  assert.equal(pace.longestSliceMs(), 12);
  t += 13;
  assert.equal(pace.longestSliceMs(), 20); // the slice still running counts too
});
