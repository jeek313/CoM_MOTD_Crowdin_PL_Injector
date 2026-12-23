'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const sharedLines = require('../CoM_MOTD_Crowdin_PL_Injector/src/sharedLines.js');

const { parse, fits, pick } = sharedLines;

test('parse: whose version of which line a string is', () => {
  assert.deepEqual(parse(' SVM_Common_GOLD_1000 '), { name: 'GOLD_1000', form: 'COMMON' });
  assert.deepEqual(parse('SVM_MaleVariant3_Weather'), { name: 'WEATHER', form: 'MALEVARIANT3' });
  assert.deepEqual(parse('SVM_FemaleVariant1_Weather'), { name: 'WEATHER', form: 'FEMALEVARIANT1' });
  assert.deepEqual(parse('svm_6_dia_mil_givearmorback_03_05'), { name: 'DIA_MIL_GIVEARMORBACK_03_05', form: 6 });
  assert.deepEqual(parse('SVM_Q406_KESSEL_RUNAWAY_V1'), { name: 'Q406_KESSEL_RUNAWAY_V1', form: '' });
  for (const key of ['DIA_Kurt_Hello_15_01', 'SVM_', '', null]) assert.equal(parse(key), null);
});

test('voices of a variant', () => {
  assert.ok(sharedLines.voicesOf('MALEVARIANT1').includes(7));
  assert.ok(sharedLines.voicesOf('FEMALEVARIANT2').includes(16));
  assert.deepEqual(sharedLines.voicesOf('COMMON'), []);
  const all = ['MALEVARIANT1', 'MALEVARIANT2', 'MALEVARIANT3', 'MALEVARIANT4', 'FEMALEVARIANT1', 'FEMALEVARIANT2'].flatMap(sharedLines.voicesOf);
  assert.equal(new Set(all).size, all.length);
  assert.ok(!all.includes(15)); // Marvin
});

const strings = (...keys) => keys.map((key, i) => ({ id: String(i + 1), key }));
const line = (voice, sameWords = voice === null ? [] : [voice]) => ({ t: 'line', key: 'x', shared: 'WEATHER', voice, sameWords });
const picked = (keys, l, selectedId) => (pick(strings(...keys), l, selectedId) || {}).key;

test('pick: the speaker\'s own voice, then the voice\'s variant', () => {
  const all = ['SVM_Common_Weather', 'SVM_MaleVariant1_Weather', 'SVM_MaleVariant2_Weather', 'SVM_7_Weather'];
  assert.equal(picked(all, line(7)), 'SVM_7_Weather');
  assert.equal(picked(all, line(8)), 'SVM_MaleVariant1_Weather');
  assert.equal(picked(all, line(12)), 'SVM_MaleVariant2_Weather');
  assert.equal(picked(all, line(15)), 'SVM_Common_Weather');
});

test('pick: a voice without a string of its own uses the one with the same words in the game', () => {
  assert.equal(picked(['SVM_6_Weather', 'SVM_28_Weather'], line(37, [28, 37, 49])), 'SVM_28_Weather');
  assert.equal(picked(['SVM_MaleVariant1_Weather', 'SVM_FemaleVariant2_Weather'], line(31, [5, 16, 31, 32, 7])), 'SVM_FemaleVariant2_Weather');
});

test('pick: with nothing that fits, any string of the line; without any, nothing', () => {
  assert.equal(picked(['SVM_6_Weather'], line(28)), 'SVM_6_Weather');
  assert.equal(picked([], line(28)), undefined);
});

test('pick: the selected string wins when the speaker may say it', () => {
  const two = ['SVM_16_Weather', 'SVM_34_Weather'];
  assert.equal(picked(two, line(34, [16, 34]), '1'), 'SVM_16_Weather');
  assert.equal(picked(two, line(34, [34]), '1'), 'SVM_34_Weather');
  assert.equal(picked(two, line(null), '2'), 'SVM_34_Weather'); // a character whose voice isn't known
  assert.equal(picked(two, line(null)), 'SVM_16_Weather');
});

test('fits: whether a character may say a string', () => {
  assert.equal(fits('COMMON', line(7)), true);
  assert.equal(fits(7, line(7)), true);
  assert.equal(fits(6, line(7)), false);
  assert.equal(fits(6, line(7, [6, 7])), true);
  assert.equal(fits('MALEVARIANT1', line(7)), true);
  assert.equal(fits('MALEVARIANT3', line(7)), false);
  assert.equal(fits(6, line(null)), true);
});
