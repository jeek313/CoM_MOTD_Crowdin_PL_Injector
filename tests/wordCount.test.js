'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { count, progress } = require('../CoM_MOTD_Crowdin_PL_Injector/src/wordCount.js');

test('a word is anything between spaces with a letter or digit in it', () => {
  for (const [text, n] of [['Oh, wait a moment.', 4], ['Well - no...', 2], ['...', 0], ['', 0], ['10 gold!', 2], ['a\nb\u00a0c', 3], ["don't", 1], ['<sound> Hm?', 2], ['Škoda žít', 2]]) assert.equal(count(text), n, text);
});

test('percentages are rounded down, and approved counts as translated', () => {
  const s = (words, status) => ({ en: 'w '.repeat(words), status });
  assert.deepEqual(progress([s(199, 'approved'), s(1, 'translated')]), { words: 200, translatedWords: 200, approvedWords: 199, translated: 100, approved: 99 });
  assert.deepEqual(progress([s(2, 'translated'), s(1, 'untranslated')]), { words: 3, translatedWords: 2, approvedWords: 0, translated: 66, approved: 0 });
  assert.equal(progress([{ en: '...', status: 'approved' }]), null);
  assert.equal(progress([]), null);
});
