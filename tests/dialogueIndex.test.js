'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createDialogueWorld, say, add, clear, stop, call, next, iff, ret, set } = require('./helpers/makeDialogue.js');
const speakers = require('../CoM_MOTD_Crowdin_PL_Injector/src/speakers.js');
const dialogueIndex = require('../CoM_MOTD_Crowdin_PL_Injector/src/dialogueIndex.js');

/** Two characters, a variable to test, and one topic of Kurt's. */
function kurtWorld(body, more = () => {}) {
  const w = createDialogueWorld();
  w.npc('NONE_701_KURT', 'Kurt', 1);
  w.npc('NONE_800_JORN', 'Jorn', 3);
  w.variable('X');
  w.variable('Y');
  more(w);
  w.topic('DIA_KURT', { npc: 'NONE_701_KURT', text: 'Ahoj', body });
  return w;
}

async function stepsOf(body, more, ctx = {}) {
  const script = kurtWorld(body, more).script();
  const people = await speakers.analyze(script);
  return dialogueIndex.readSteps({
    script, people,
    wording: () => null,
    links: node => (node.text === null ? null : { names: [], sameAsLine: null, text: node.text }),
    ...ctx,
  }, script.indexOf('DIA_KURT_INFO'), script.indexOf('NONE_701_KURT'));
}

/** Steps in short: a line is its last number, an ending its name. */
function shape(steps) {
  return steps.map(s => {
    if (s.t === 'line') return s.key.split('_').pop();
    if (s.t === 'choices') return { choices: Object.fromEntries(s.options.map(o => [o.links ? o.links.text : '?', shape(o.steps)])) };
    if (s.t === 'oneOf') return { oneOf: s.options.map(o => shape(o.steps)) };
    return s.t;
  });
}
const line = n => say(Number(n) % 2 ? 'other' : 'self', `DIA_Kurt_${Number(n) % 2 ? 15 : 1}_${n}`);
const shapeOf = async (body, more) => shape(await stepsOf(body, more));

test('lines in order, then the end', async () => {
  assert.deepEqual(await shapeOf([line('01'), line('02'), stop()]), ['01', '02', 'end']);
});

test('no stop and no choices: back to the topics', async () => {
  assert.deepEqual(await shapeOf([line('01')]), ['01', 'topics']);
});

test('who speaks: the topic\'s character, Marvin, or a named character, with their voice', async () => {
  const steps = await stepsOf([say('self', 'DIA_A_01_01'), say('other', 'DIA_A_15_02'), say('NONE_800_JORN', 'DIA_A_03_03')]);
  assert.deepEqual(steps.slice(0, 3).map(s => [s.key, s.who.name, s.who.isHero, s.voice]), [
    ['DIA_A_01_01', 'Kurt', false, 1], ['DIA_A_15_02', 'Marvin', true, 15], ['DIA_A_03_03', 'Jorn', false, 3],
  ]);
});

test('choices keep the order of the script', async () => {
  assert.deepEqual(await shapeOf([line('01'), clear(), add('Ano', 'YES'), add('Ne', 'NO')], w => {
    w.fn('YES', [line('03'), stop()]);
    w.fn('NO', [line('05'), clear()]);
  }), ['01', { choices: { Ano: ['03', 'end'], Ne: ['05', 'topics'] } }]);
});

test('a choice whose text is built at run time has no links', async () => {
  const steps = await stepsOf([add(null, 'YES')], w => w.fn('YES', [stop()]));
  assert.equal(steps[0].options[0].links, null);
  assert.deepEqual(shape(steps[0].options[0].steps), ['end']);
});

test('if with lines on both sides: one of these', async () => {
  assert.deepEqual(await shapeOf([line('01'), iff('X', [line('02')], [line('03')]), line('04')]),
    ['01', { oneOf: [['02'], ['03']] }, '04', 'topics']);
});

test('if without else: said only sometimes', async () => {
  assert.deepEqual(await shapeOf([iff('X', [line('02')])]), [{ oneOf: [['02']] }, 'topics']);
});

test('only the else side speaks: said only sometimes', async () => {
  assert.deepEqual(await shapeOf([iff('X', [], [line('02')]), line('03')]), [{ oneOf: [['02']] }, '03', 'topics']);
});

test('else-if chains are one flat group of three', async () => {
  assert.deepEqual(await shapeOf([iff('X', [line('01')], [iff('Y', [line('02')], [line('03')])]), line('04')]),
    [{ oneOf: [['01'], ['02'], ['03']] }, '04', 'topics']);
});

test('an early return makes the rest the other side; a shared ending shows once', async () => {
  assert.deepEqual(await shapeOf([iff('X', [line('01'), ret()]), line('02')]), [{ oneOf: [['01'], ['02']] }, 'topics']);
});

test('alternatives that end differently each show their own ending', async () => {
  assert.deepEqual(await shapeOf([iff('X', [line('01'), stop()], [line('02')])]),
    [{ oneOf: [['01', 'end'], ['02', 'topics']] }]);
  assert.deepEqual(await shapeOf([iff('X', [line('01'), stop()], [iff('Y', [line('02')], [line('03')])])]),
    [{ oneOf: [['01', 'end'], ['02', 'topics'], ['03', 'topics']] }]);
});

test('alternatives that go on with the same lines rejoin there', async () => {
  const both = w => { w.fn('GO', [line('08'), add('Ano', 'YES')]); w.fn('YES', [stop()]); };
  assert.deepEqual(await shapeOf([iff('X', [line('01'), call('GO')], [iff('Y', [line('02'), call('GO')], [line('03'), call('GO')])])], both),
    [{ oneOf: [['01'], ['02'], ['03']] }, '08', { choices: { Ano: ['end'] } }]);
  assert.deepEqual(await shapeOf([iff('X', [line('01'), line('04')], [line('04')]), line('05')]), [{ oneOf: [['01']] }, '04', '05', 'topics']);
  assert.deepEqual(await shapeOf([iff('X', [line('04'), stop()], [line('04'), stop()])]), ['04', 'end']);
});

test('a line that ends the conversation only sometimes', async () => {
  assert.deepEqual(await shapeOf([iff('X', [line('01'), stop()])]), [{ oneOf: [['01', 'end']] }, 'topics']);
  assert.deepEqual(await shapeOf([iff('X', [line('01'), stop(), ret()]), add('Ano', 'YES')], w => w.fn('YES', [stop()])),
    [{ oneOf: [['01', 'end']] }, { choices: { Ano: ['end'] } }]);
});

test('alternatives with choices of their own', async () => {
  assert.deepEqual(await shapeOf([iff('X', [line('01'), add('Ano', 'YES')], [line('02'), add('Ne', 'NO')])], w => {
    w.fn('YES', [stop()]);
    w.fn('NO', [stop()]);
  }), [{ oneOf: [['01', { choices: { Ano: ['end'] } }], ['02', { choices: { Ne: ['end'] } }]] }]);
});

const named = { wording: (fn, at, negate) => [negate ? 'not x' : 'x'] };

test('an if around a choice puts its condition on the choice, not a group', async () => {
  const steps = await stepsOf([line('01'), iff('X', [add('Ano', 'YES')], [add('Snad', 'NO')]), add('Ne', 'NO')], w => {
    w.fn('YES', [stop()]);
    w.fn('NO', [stop()]);
  }, named);
  assert.deepEqual(shape(steps), ['01', { choices: { Ano: ['end'], Snad: ['end'], Ne: ['end'] } }]);
  assert.deepEqual(steps[1].options.map(o => o.when), [['x'], ['not x'], null]);
});

test('a choice under two ifs has both conditions, or none when one can\'t be put in words', async () => {
  const body = [iff('X', [iff('Y', [add('Ano', 'YES')])])], more = w => w.fn('YES', [stop()]);
  assert.deepEqual((await stepsOf(body, more, named))[0].options[0].when, ['x', ' and ', 'x']);
  let asked = 0;
  assert.equal((await stepsOf(body, more, { wording: () => (asked++ ? ['x'] : null) }))[0].options[0].when, null);
  assert.equal((await stepsOf(body, more, { wording: () => ['x or y'] }))[0].options[0].when, null); // "x or y and x" can be misread
});

test('a choice offered on both sides has no condition', async () => {
  const steps = await stepsOf([iff('X', [add('Ano', 'YES')], [add('Ano', 'YES')])], w => w.fn('YES', [stop()]), named);
  assert.deepEqual(steps[0].options.map(o => o.when), [null]);
});

test('alternatives carry their conditions; the last of three only says "or"', async () => {
  const two = await stepsOf([iff('X', [line('01')], [line('02')])], undefined, named);
  assert.deepEqual(two[0].options.map(o => o.when), [['x'], ['not x']]);
  const three = await stepsOf([iff('X', [line('01')], [iff('Y', [line('02')], [line('03')])])], undefined, named);
  assert.deepEqual(three[0].options.map(o => o.when), [['x'], ['x'], null]);
  const nested = await stepsOf([iff('X', [iff('Y', [line('01')])])], undefined, named);
  assert.deepEqual(shape(nested), [{ oneOf: [['01']] }, 'topics']);
  assert.deepEqual(nested[0].options[0].when, ['x', ' and ', 'x']);
});

test('an if without lines or choices leaves nothing behind', async () => {
  assert.deepEqual(await shapeOf([line('01'), iff('X', [set('Y', 1), call('GIVE_XP')], [set('Y', 2)]), line('02')]), ['01', '02', 'topics']);
});

test('what follows the last line and says nothing doesn\'t hide the endings', async () => {
  assert.deepEqual(await shapeOf([iff('X', [line('01'), stop()], [line('02')]), call('GIVE_XP'), set('Y', 1)]),
    [{ oneOf: [['01', 'end'], ['02', 'topics']] }]);
});

test('two adds of one function with different texts are two options', async () => {
  assert.deepEqual(await shapeOf([add('Co se stalo?', 'ASK'), add('Tak co?', 'ASK')], w => w.fn('ASK', [iff('X', [line('01')], [line('03')]), stop()])),
    [{ choices: { 'Co se stalo?': [{ oneOf: [['01'], ['03']] }, 'end'], 'Tak co?': [{ oneOf: [['01'], ['03']] }, 'end'] } }]);
});

test('a branch that does not clear the menu goes back to the choices', async () => {
  assert.deepEqual(await shapeOf([add('Kdo jsi?', 'WHO'), add('Zpět', 'BACK')], w => {
    w.fn('WHO', [line('01'), line('02')]);
    w.fn('BACK', [clear()]);
  }), [{ choices: { 'Kdo jsi?': ['01', '02', 'back'], Zpět: ['topics'] } }]);
});

test('a menu written out again is the same menu', async () => {
  assert.deepEqual(await shapeOf([add('Kdo jsi?', 'WHO'), add('Zpět', 'BACK')], w => {
    w.fn('WHO', [line('01'), clear(), add('Zpět', 'BACK'), add('Kdo jsi?', 'WHO')]);
    w.fn('BACK', [clear()]);
  }), [{ choices: { 'Kdo jsi?': ['01', 'back'], Zpět: ['topics'] } }]);
});

test('a menu left with some of the choices already shown is back to them; a new choice shows the menu', async () => {
  const fns = w => {
    w.fn('WHO', [line('01'), clear(), add('Kde?', 'WHERE'), add('Zpět', 'BACK')]);
    w.fn('WHERE', [line('03'), clear(), add('Proč?', 'WHY'), add('Zpět', 'BACK')]);
    w.fn('WHY', [line('05'), stop()]);
    w.fn('BACK', [clear()]);
  };
  assert.deepEqual(await shapeOf([add('Kdo?', 'WHO'), add('Kde?', 'WHERE'), add('Zpět', 'BACK')], fns), [{
    choices: {
      'Kdo?': ['01', 'back'],
      'Kde?': ['03', { choices: { 'Proč?': ['05', 'end'], Zpět: ['topics'] } }],
      Zpět: ['topics'],
    },
  }]);
});

test('two menus that lead to each other end in back', async () => {
  assert.deepEqual(await shapeOf([call('FIRST')], w => {
    w.fn('FIRST', [clear(), add('Dál', 'SECOND'), add('Konec', 'BYE')]);
    w.fn('SECOND', [line('01'), clear(), add('Zpátky', 'FIRST'), add('Konec', 'BYE')]);
    w.fn('BYE', [stop()]);
  }), [{ choices: { Dál: ['01', { choices: { Zpátky: ['back'], Konec: ['end'] } }], Konec: ['end'] } }]);
});

test('a menu that grows with every answer still ends', async () => {
  const steps = await stepsOf([add('A', 'FA')], w => {
    w.fn('FA', [line('01'), add('B', 'FB')]);
    w.fn('FB', [line('03'), add('A', 'FA'), add('C', 'FC')]);
    w.fn('FC', [line('05'), add('A', 'FA')]);
  });
  assert.ok(JSON.stringify(steps).length < 5000);
});

test('branches that end with the same lines rejoin after the choices', async () => {
  assert.deepEqual(await shapeOf([add('A', 'FA'), add('B', 'FB')], w => {
    w.fn('FA', [line('02'), call('TOGETHER')]);
    w.fn('FB', [line('03'), call('TOGETHER')]);
    w.fn('TOGETHER', [line('09'), stop()]);
  }), [{ choices: { A: ['02'], B: ['03'] } }, '09', 'end']);
});

test('branches that lead to the same new choices rejoin there', async () => {
  assert.deepEqual(await shapeOf([add('A', 'FA'), add('B', 'FB')], w => {
    w.fn('FA', [line('02'), clear(), add('C', 'FC')]);
    w.fn('FB', [line('03'), clear(), add('C', 'FC')]);
    w.fn('FC', [line('05'), stop()]);
  }), [{ choices: { A: ['02'], B: ['03'] } }, { choices: { C: ['05', 'end'] } }]);
});

test('a branch keeps Marvin\'s own answer even when another one starts the same way', async () => {
  assert.deepEqual(await shapeOf([add('A', 'FA'), add('B', 'FA'), add('C', 'FC')], w => {
    w.fn('FA', [line('01'), line('02'), stop()]);
    w.fn('FC', [line('02'), stop()]);
  }), [{ choices: { A: ['01'], B: ['01'], C: [] } }, '02', 'end']);
});

test('branches that only share their ending keep it', async () => {
  assert.deepEqual(await shapeOf([add('A', 'FA'), add('B', 'FB')], w => {
    w.fn('FA', [line('02'), stop()]);
    w.fn('FB', [line('03'), stop()]);
  }), [{ choices: { A: ['02', 'end'], B: ['03', 'end'] } }]);
});

test('a helper function is read in place; one that calls itself is read once', async () => {
  assert.deepEqual(await shapeOf([line('01'), call('HELPER'), line('03')], w => w.fn('HELPER', [line('02')])), ['01', '02', '03', 'topics']);
  assert.deepEqual(await shapeOf([call('LOOP'), line('03')], w => w.fn('LOOP', [line('02'), call('LOOP')])), ['02', '03', 'topics']);
});

test('next() changes who "self" is until the function ends', async () => {
  const steps = await stepsOf([
    say('self', 'DIA_A_01_01'), next('NONE_800_JORN'), say('self', 'DIA_A_03_02'), add('Ano', 'YES'),
  ], w => w.fn('YES', [call('SWITCH'), say('self', 'DIA_A_01_05'), stop()]) && w.fn('SWITCH', [next('NONE_800_JORN'), say('self', 'DIA_A_03_04')]));
  assert.deepEqual(steps.slice(0, 2).map(s => s.who.name), ['Kurt', 'Jorn']);
  assert.deepEqual(steps[2].options[0].steps.slice(0, 2).map(s => s.who.name), ['Jorn', 'Kurt']);
});

test('choices and their options have ids that differ within a conversation', async () => {
  const steps = await stepsOf([add('A', 'FA'), add('B', 'FB')], w => {
    w.fn('FA', [clear(), add('A', 'FB')]);
    w.fn('FB', [stop()]);
  });
  const ids = [];
  JSON.stringify(steps, (k, v) => { if (k === 'id') ids.push(v); return v; });
  assert.equal(ids.length, 5);
  assert.equal(new Set(ids).size, 5);
});
