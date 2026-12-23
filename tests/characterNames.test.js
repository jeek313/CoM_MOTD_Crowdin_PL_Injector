'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const characterNames = require('../CoM_MOTD_Crowdin_PL_Injector/src/characterNames.js');

const person = (name, nameKey, instance = name) => ({ name, instance, isHero: false, nameKey });
const KURT = person('Kurt', 'NPCNAME_KURT'), WOLF = person('Horlivý vlk', 'NAME_WOLFSON'), TEST = person('Agresywny Marvin', null);

function setup({ polish = { 1: 'Kurt', 2: 'Gorliwy Wilczy Syn' }, table = { NPCNAME_KURT: ['1', 'Kurt', 'Kurt'], NAME_WOLFSON: ['2', 'Eager Wolf Son', 'Horlivý Vlčí syn'] } } = {}) {
  const calls = [], known = new Set();
  let failure = null;
  const strings = {
    load: async keys => { calls.push(['load', ...keys]); if (failure) throw failure; keys.forEach(k => known.add(k)); },
    get: key => (known.has(key) && table[key] ? { id: table[key][0], en: table[key][1], cs: table[key][2] } : null),
    polishOf: async id => { calls.push(['polish', id]); return polish[id] ?? null; },
  };
  return { names: characterNames.create({ strings }), calls, fail: err => { failure = err; }, loads: () => calls.filter(c => c[0] === 'load').length };
}
const everywhere = name => ({ en: name, cs: name, pl: name });

test('before loading, and without a string in Crowdin: the game\'s name everywhere', async () => {
  const t = setup({ table: {} });
  assert.deepEqual(t.names.of(KURT), everywhere('Kurt'));
  assert.equal(await t.names.load([KURT]), false);
  assert.deepEqual(t.names.of(KURT), everywhere('Kurt'));
  assert.equal(await t.names.load([TEST, null]), false); // no constant, or nobody
  assert.deepEqual(t.names.of(TEST), everywhere('Agresywny Marvin'));
  assert.deepEqual(t.calls, [['load', 'NPCNAME_KURT']]);
});

test('English, current Czech and Polish from Crowdin', async () => {
  const t = setup();
  assert.equal(await t.names.load([WOLF]), true);
  assert.deepEqual(t.names.of(WOLF), { en: 'Eager Wolf Son', cs: 'Horlivý Vlčí syn', pl: 'Gorliwy Wilczy Syn' });
});

test('a name is asked for once, also for two people who share it; a failure is asked for again', async () => {
  const t = setup(), twin = person('Kurt', 'NPCNAME_KURT', 'KURT_2');
  assert.deepEqual(await Promise.all([t.names.load([KURT, twin]), t.names.load([KURT])]), [true, true]);
  assert.equal(t.loads(), 1);
  assert.equal(await t.names.load([KURT]), false); // nothing new
  assert.equal(t.loads(), 1);
  t.fail(new Error('500'));
  assert.equal(await t.names.load([WOLF]), false);
  t.fail(null);
  assert.equal(await t.names.load([WOLF]), true);
  assert.equal(t.loads(), 3);
});

test('an untranslated or missing Polish name falls back to the game\'s', async () => {
  const t = setup({ polish: {}, table: { NAME_WOLFSON: ['2', 'Eager Wolf Son', ''] } });
  await t.names.load([WOLF]);
  assert.deepEqual(t.names.of(WOLF), { en: 'Eager Wolf Son', cs: 'Horlivý vlk', pl: 'Horlivý vlk' });
});
