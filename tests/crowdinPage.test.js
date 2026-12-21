'use strict';
// DOM selectors are verified live in the Crowdin editor (plan Task 7); this covers the text parsing.
const test = require('node:test');
const assert = require('node:assert/strict');
const page = require('../CoM_MOTD_Crowdin_PL_Injector/src/crowdinPage.js');

test('parseLanguageItem splits text from the trailing language name', () => {
  assert.deepEqual(page.parseLanguageItem('Zgadza się, o co chodzi?\nPolish'), { text: 'Zgadza się, o co chodzi?', language: 'Polish' });
});

test('parseLanguageItem keeps multi-line text and ignores blank lines', () => {
  assert.deepEqual(page.parseLanguageItem('Linia pierwsza\nLinia druga\n\nPolish\n'), { text: 'Linia pierwsza\nLinia druga', language: 'Polish' });
});

test('parseLanguageItem returns null without both parts', () => {
  assert.equal(page.parseLanguageItem('Polish'), null);
  assert.equal(page.parseLanguageItem(''), null);
});

test('pickPolish finds the Polish item', () => {
  assert.equal(page.pickPolish(['Das stimmt.\nGerman', 'Zgadza się.\nPolish']), 'Zgadza się.');
  assert.equal(page.pickPolish(['Das stimmt.\nGerman']), null);
});
