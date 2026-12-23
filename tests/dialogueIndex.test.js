'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createDialogueWorld, say, sayShared, add, clear, stop, call, next, iff, ret, set, pass } = require('./helpers/makeDialogue.js');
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
/** Each condition has its own letter, in the order they are asked for. */
const lettered = () => {
  const seen = [];
  return { wording: (fn, at, negate) => { if (!seen.includes(at)) seen.push(at); return [`${negate ? 'not ' : ''}${'xyz'[seen.indexOf(at)]}`]; } };
};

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
  assert.deepEqual((await stepsOf(body, more, lettered()))[0].options[0].when.toSorted(), [' and ', 'x', 'y']);
  assert.deepEqual((await stepsOf(body, more, named))[0].options[0].when, ['x']); // said once
  let asked = 0;
  assert.equal((await stepsOf(body, more, { wording: () => (asked++ ? ['x'] : null) }))[0].options[0].when, null);
  assert.equal((await stepsOf(body, more, { wording: (fn, at) => (asked++ % 2 ? ['x', ' or ', 'y'] : ['z']) }))[0].options[0].when, null); // "x or y and z" can be misread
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
  const nested = await stepsOf([iff('X', [iff('Y', [line('01')])])], undefined, lettered());
  assert.deepEqual(shape(nested), [{ oneOf: [['01']] }, 'topics']);
  assert.deepEqual(nested[0].options[0].when.toSorted(), [' and ', 'x', 'y']);
});

test('a shop\'s long menu, offered again after every answer, is read once', async () => {
  const goods = Array.from({ length: 60 }, (_, i) => `SELL_${i}`);
  let asked = 0;
  const steps = await stepsOf([call('MENU')], w => {
    w.fn('MENU', [clear(), ...goods.map(name => iff('X', [add(name, name)]))]);
    goods.forEach((name, i) => w.fn(name, [say('other', `DIA_Kurt_Sell_15_${10 + i}`), call('MENU')]));
  }, { wording: () => { asked++; return ['x']; } });
  assert.equal(steps[0].options.length, 60);
  assert.ok(steps[0].options.every(o => o.when[0] === 'x'));
  assert.deepEqual(shape(steps[0].options[7].steps), ['17', 'back']);
  assert.ok(asked <= 180, `${asked} conditions read for 60`);
});

test('an if without lines or choices leaves nothing behind', async () => {
  assert.deepEqual(await shapeOf([line('01'), iff('X', [set('Y', 1), call('GIVE_XP')], [set('Y', 2)]), line('02')]), ['01', '02', 'topics']);
});

test('what follows the last line and says nothing doesn\'t hide the endings', async () => {
  assert.deepEqual(await shapeOf([iff('X', [line('01'), stop()], [line('02')]), call('GIVE_XP'), set('Y', 1)]),
    [{ oneOf: [['01', 'end'], ['02', 'topics']] }]);
});

test('clearing another topic\'s choices leaves this one\'s', async () => {
  const more = w => {
    w.topic('DIA_OTHER', { npc: 'NONE_800_JORN', text: 'Hej', body: [call('MENU')] });
    w.fn('MENU', [add('Ano', 'YES', 'DIA_KURT'), add('Ano', 'YES', 'DIA_OTHER'), add('Ne', 'YES', 'DIA_OTHER'), add(null, 'YES', 'DIA_KURT'), clear('DIA_OTHER')]);
    w.fn('YES', [stop()]);
  };
  assert.deepEqual(await shapeOf([call('MENU')], more), [{ choices: { Ano: ['end'], '?': ['end'] } }]);
  assert.deepEqual(await shapeOf([call('MENU'), clear('DIA_KURT')], more), ['topics']);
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

test('a line many characters share: who says it here, in which voice', async () => {
  const steps = await stepsOf([sayShared('self', 'NoLearn'), sayShared('other', 'Marvin_Wait', 'B_SAY_OVERLAY'), sayShared('NONE_800_JORN', 'Help'), call('B_TEACH')], w => {
    w.parameter('B_TEACH.SLF');
    w.fn('B_TEACH', [sayShared('B_TEACH.SLF', 'NoLearn')]); // the character it is called for
  });
  assert.deepEqual(steps.slice(0, 4).map(s => [s.t, s.key, s.shared, s.who.name, s.voice]), [
    ['line', 'SVM_1_NOLEARN', 'NOLEARN', 'Kurt', 1], ['line', 'SVM_15_MARVIN_WAIT', 'MARVIN_WAIT', 'Marvin', 15],
    ['line', 'SVM_3_HELP', 'HELP', 'Jorn', 3], ['line', 'SVM_1_NOLEARN', 'NOLEARN', 'Kurt', 1],
  ]);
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

// ---- The index: where a line is used, and what starts it ----

const NOTES = { functions: {}, lines: {}, startedByLevel: [] };
/** @param fill  adds to a world that has Kurt, Jorn and two variables */
async function indexOf(fill, opts = {}) {
  const w = createDialogueWorld();
  w.npc('NONE_701_KURT', 'Kurt', 1);
  w.npc('NONE_800_JORN', 'Jorn', 3);
  w.variable('X');
  fill(w);
  const script = w.script();
  return dialogueIndex.build(script, await speakers.analyze(script), { notes: NOTES, ...opts });
}
const KURT = { npc: 'NONE_701_KURT' };
const ids = places => places.map(p => p.id);
const hello = [say('other', 'DIA_Kurt_Hello_15_01')];

test('a line in a topic has one place: the topic', async () => {
  const index = await indexOf(w => w.topic('DIA_KURT_HELLO', { ...KURT, text: 'Ahoj', body: [say('other', 'DIA_Kurt_Hello_15_01'), say('self', 'DIA_Kurt_Hello_01_02')] }));
  const [place, ...more] = index.places('dia_kurt_hello_01_02 ');
  assert.equal(more.length, 0);
  assert.deepEqual([place.id, place.kind, place.name], ['DIA_KURT_HELLO', 'topic', 'DIA_KURT_HELLO']);
  assert.equal(index.status('DIA_Kurt_Hello_01_02'), 'conversation');
  const c = index.conversation(place);
  assert.deepEqual(c.place, place);
  assert.equal(c.npc.name, 'Kurt');
  assert.equal(c.npcStarts, false);
  assert.equal(c.topic.text, 'Ahoj');
  assert.deepEqual(shape(c.steps), ['01', '02', 'topics']);
  assert.deepEqual([index.stats.topics, index.stats.lines], [1, 2]);
});

test('a line in a choice branch, however deep, belongs to the topic that offers it', async () => {
  const index = await indexOf(w => {
    w.topic('DIA_KURT_HELLO', { ...KURT, text: 'Ahoj', body: [add('Ano', 'YES')] });
    w.fn('YES', [call('GO')]);
    w.fn('GO', [add('Opravdu', 'REALLY')]);
    w.fn('REALLY', [say('other', 'DIA_Kurt_Really_15_01')]);
  });
  assert.deepEqual(ids(index.places('DIA_Kurt_Really_15_01')), ['DIA_KURT_HELLO']);
});

test('a helper used by three topics gives three places, in the order of the script', async () => {
  const index = await indexOf(w => {
    for (const name of ['DIA_KURT_C', 'DIA_KURT_A', 'DIA_KURT_B']) w.topic(name, { ...KURT, text: 'Ahoj', body: [call('B_HELPER')] });
    w.fn('B_HELPER', [say('self', 'DIA_Kurt_NoTime_01_01')]);
  });
  assert.deepEqual(ids(index.places('DIA_Kurt_NoTime_01_01')), ['DIA_KURT_C', 'DIA_KURT_A', 'DIA_KURT_B']);
});

test('a choice is found by its constant, <branch>_Choice and <line>_Choice', async () => {
  const index = await indexOf(w => {
    w.constant('DIA_KURT_BYNAME', 'Možná');
    w.constant('DIALOG_SVM_COMMON_NO', 'Ne');
    w.topic('DIA_KURT_HELLO', { ...KURT, text: 'Ahoj', body: [
      add({ constant: 'DIA_KURT_BYNAME' }, 'MAYBE'), add('Ano', 'DIA_KURT_HELLO_YES'), add({ constant: 'DIALOG_SVM_COMMON_NO' }, 'NO')] });
    w.fn('MAYBE', [stop()]);
    w.fn('NO', [stop()]);
    w.fn('DIA_KURT_HELLO_YES', [say('self', 'DIA_Kurt_Other_01_01'), say('other', 'DIA_Kurt_Agree_15_02')]);
  });
  for (const key of ['DIA_Kurt_ByName', 'DIA_Kurt_Hello_Yes_Choice', 'DIA_Kurt_Agree_Choice', 'SVM_Common_No']) {
    assert.deepEqual(ids(index.places(key)), ['DIA_KURT_HELLO'], key);
    assert.equal(index.status(key), 'conversation', key);
  }
  assert.deepEqual(index.places('DIA_Kurt_Other_Choice'), []);
  const [choices] = index.conversation(index.places('DIA_Kurt_ByName')[0]).steps;
  assert.deepEqual(choices.options.map(o => o.links.names),
    [['DIA_KURT_BYNAME'], ['DIA_KURT_HELLO_YES_CHOICE', 'DIA_KURT_AGREE_CHOICE'], ['SVM_COMMON_NO']]);
});

test('a topic\'s text is found as <topic>_Description, then <topic>_Choice', async () => {
  const index = await indexOf(w => w.topic('DIA_KURT_HELLO', { ...KURT, text: 'Ahoj', body: hello }));
  for (const key of ['DIA_Kurt_Hello_Description', 'DIA_Kurt_Hello_Choice']) assert.deepEqual(ids(index.places(key)), ['DIA_KURT_HELLO'], key);
  assert.deepEqual(index.conversation(index.places('DIA_Kurt_Hello_Choice')[0]).topic.names, ['DIA_KURT_HELLO_DESCRIPTION', 'DIA_KURT_HELLO_CHOICE']);
});

test('links: names in order, and Marvin\'s line with the same text', async () => {
  const subtitles = new Map([['DIA_X_15_01', 'Ano.'], ['DIA_KURT_HELLO_15_01', 'Zdravím.'], ['DIA_KURT_HELLO_01_02', 'Ahoj']]);
  const index = await indexOf(w => {
    w.topic('DIA_KURT_HELLO', { ...KURT, text: 'Ahoj', body: [...hello, say('self', 'DIA_Kurt_Hello_01_02'), add('Ano.', 'DIA_X_YES')] });
    w.fn('DIA_X_YES', [say('other', 'DIA_X_15_01')]);
  }, { subtitles });
  const c = index.conversation(index.places('DIA_X_15_01')[0]);
  assert.deepEqual(c.steps.at(-1).options[0].links, { names: ['DIA_X_YES_CHOICE', 'DIA_X_CHOICE'], sameAsLine: 'DIA_X_15_01', text: 'Ano.' });
  assert.equal(c.topic.sameAsLine, null); // the same text, but said by Kurt
});

test('the topic of a character who speaks first: npcStarts, no topic text', async () => {
  const index = await indexOf(w => w.topic('DIA_KURT_HEY', { ...KURT, text: 'KONEC', important: true, body: [say('self', 'DIA_Kurt_Hey_01_01')] }));
  const c = index.conversation(index.places('DIA_Kurt_Hey_01_01')[0]);
  assert.deepEqual([c.npcStarts, c.topic], [true, null]);
});

test('a topic\'s text built at run time has no links', async () => {
  const index = await indexOf(w => w.topic('DIA_KURT_PAY', { ...KURT, text: null, body: [say('self', 'DIA_Kurt_Pay_01_01')] }));
  assert.equal(index.conversation(index.places('DIA_Kurt_Pay_01_01')[0]).topic, null);
});

test('unused: functions named UNUSED, and dialogue functions nothing starts', async () => {
  const index = await indexOf(w => {
    w.fn('B_KURT_UNUSED', [say('self', 'DIA_Kurt_A_01_01')]);
    w.fn('DIA_KURT_OLD_INFO', [say('self', 'DIA_Kurt_B_01_01'), say('other', 'DIA_Kurt_B_15_02')]);
    w.fn('TRIA_KURT_OLD', [say('self', 'DIA_Kurt_C_01_01')]);
    w.fn('FINALBOARD_KURT', [say('self', 'DIA_Kurt_D_01_01')]);
    w.fn('SOMETHING_ELSE', [say('self', 'DIA_Kurt_E_01_01')]);
  });
  for (const n of ['A', 'B', 'C', 'D']) assert.equal(index.status(`DIA_Kurt_${n}_01_01`), 'unused', n);
  assert.equal(index.status('DIA_Kurt_E_01_01'), 'unknown');
  const [place] = index.places('DIA_Kurt_B_15_02');
  assert.deepEqual([place.kind, place.name], ['trigger', 'DIA_KURT_OLD_INFO']);
  assert.deepEqual(shape(index.conversation(place).steps), ['01', '02', 'topics']);
});

test('a line said both in an unused and a used function is not unused', async () => {
  const index = await indexOf(w => {
    w.fn('DIA_KURT_OLD_INFO', hello);
    w.topic('DIA_KURT_NEW', { ...KURT, text: 'Ahoj', body: hello });
  });
  assert.equal(index.status('DIA_Kurt_Hello_15_01'), 'conversation');
  assert.deepEqual(ids(index.places('DIA_Kurt_Hello_15_01')), ['DIA_KURT_NEW']);
});

/** The status of lines DIA_1, DIA_2… said by functions that a started function refers to in different ways. */
async function startedBy(fill, opts) {
  const index = await indexOf(fill, opts);
  return key => index.status(key);
}

test('started: called, passed on, in an object\'s data, or named in a text', async () => {
  const status = await startedBy(w => {
    w.fn('ZS_ROUTINE', [call('F_CALLED'), pass({ fn: 'F_PASSED' }), pass({ text: 'EVT_BED' }), pass({ text: 'Evt_Named' }), pass({ text: 'Jen věta EVT_TEXT' })]);
    w.item('ITEM', 'Věc', 'F_USED');
    w.fn('F_CALLED', [say('self', 'L_CALLED_01_01')]);
    w.fn('F_PASSED', [say('self', 'L_PASSED_01_01')]);
    w.fn('F_USED', [say('self', 'L_USED_01_01')]);
    w.fn('EVT_BED_S1', [say('self', 'L_BED_01_01')]);
    w.fn('EVT_NAMED', [say('self', 'L_NAMED_01_01')]);
    w.fn('EVT_TEXT', [say('self', 'L_TEXT_01_01')]);
    w.fn('F_FROM_UNSTARTED', [say('self', 'L_FROM_01_01')]);
    w.fn('F_UNSTARTED', [call('F_FROM_UNSTARTED')]);
  });
  for (const n of ['CALLED', 'PASSED', 'USED', 'BED', 'NAMED']) assert.equal(status(`L_${n}_01_01`), 'trigger', n);
  assert.equal(status('L_TEXT_01_01'), 'unknown');
  assert.equal(status('L_FROM_01_01'), 'unknown');
});

test('started: <cutscene>_START and _FINISH when a started function uses the cutscene', async () => {
  const status = await startedBy(w => {
    for (const name of ['SCENE', 'MADE', 'LOST']) {
      if (name === 'MADE') w.objectVariable(name); else w.item(name, 'Scéna');
      w.fn(`${name}_START`, [say('self', `L_${name}_01_01`)]);
      w.fn(`${name}_FINISH`, [say('self', `L_${name}_01_02`)]);
    }
    w.fn('ZS_ROUTINE', [pass({ instance: 'SCENE' }), pass({ instance: 'MADE' })]);
  });
  assert.deepEqual(['L_SCENE_01_01', 'L_SCENE_01_02', 'L_MADE_01_01', 'L_LOST_01_01'].map(status), ['trigger', 'trigger', 'trigger', 'unknown']);
});

test('started: everything KM_PERFRAME calls, routines, engine functions, and functions the level starts', async () => {
  const status = await startedBy(w => {
    w.fn('KM_PERFRAME', [call('MANAGER')]);
    w.fn('MANAGER', [iff('X', [call('EVENT')])]);
    w.fn('EVENT', [say('other', 'L_EVENT_15_01')]);
    w.fn('ZS_TALK', [say('self', 'L_ZS_01_01')]);
    w.fn('B_THING', [say('self', 'L_B_01_01')]);
    w.fn('CHAIR_S1', [say('other', 'L_CHAIR_15_01')]);
    w.fn('LEVEL_ONLY', [say('other', 'L_LEVEL_15_01')]);
  }, { notes: { ...NOTES, startedByLevel: ['LEVEL_ONLY', 'NOT_IN_THIS_GAME'] } });
  for (const key of ['L_EVENT_15_01', 'L_ZS_01_01', 'L_B_01_01', 'L_CHAIR_15_01', 'L_LEVEL_15_01']) assert.equal(status(key), 'trigger', key);
});

test('a trigger\'s place is the outermost function that itself says something', async () => {
  const index = await indexOf(w => {
    w.fn('KM_PERFRAME', [call('SCENE'), call('OTHER_SCENE')]);
    w.fn('SCENE', [say('other', 'L_SCENE_15_01'), call('MIDDLE')]);
    w.fn('MIDDLE', [call('SAYS')]);
    w.fn('SAYS', [say('other', 'L_SAYS_15_01')]);
    w.fn('OTHER_SCENE', [call('SAYS'), call('OTHER_SCENE')]);
  });
  assert.deepEqual(ids(index.places('L_SAYS_15_01')), ['SCENE']);
  const c = index.conversation(index.places('L_SAYS_15_01')[0]);
  assert.deepEqual([c.npc, c.npcStarts, c.topic], [null, false, null]);
  assert.equal(c.steps[0].who.name, 'Marvin');
});

test('menus that lead to each other belong to the topic they start from, or else to the first of them', async () => {
  const menus = (w, a, b) => {
    w.fn(a, [say('self', `L_${a}_01_01`), clear(), add('Dál', b)]);
    w.fn(b, [say('self', `L_${b}_01_01`), clear(), add('Zpátky', a), add('Konec', 'BYE')]);
  };
  const index = await indexOf(w => {
    w.topic('DIA_KURT_HELLO', { ...KURT, text: 'Ahoj', body: [call('ONE')] });
    menus(w, 'ONE', 'TWO');
    menus(w, 'THREE', 'FOUR');
    w.fn('BYE', [say('self', 'L_BYE_01_01'), stop()]);
    w.fn('ZS_ROUTINE', [call('THREE')]);
  });
  for (const key of ['L_ONE_01_01', 'L_TWO_01_01']) assert.deepEqual(ids(index.places(key)), ['DIA_KURT_HELLO'], key);
  for (const key of ['L_THREE_01_01', 'L_FOUR_01_01']) assert.deepEqual(ids(index.places(key)), ['THREE'], key);
  assert.deepEqual(ids(index.places('L_BYE_01_01')), ['DIA_KURT_HELLO', 'THREE']);
});

test('a line after a choice that is taken away at once opens on its own, with no known trigger', async () => {
  const index = await indexOf(w => {
    w.topic('DIA_KURT_HELLO', { ...KURT, text: 'Ahoj', body: [...hello, add('Ano', 'YES'), clear()] });
    w.fn('YES', [say('other', 'DIA_Kurt_Yes_15_01'), stop()]);
  });
  assert.equal(index.status('DIA_Kurt_Yes_15_01'), 'unknown');
  const [place, ...more] = index.places('DIA_Kurt_Yes_15_01');
  assert.deepEqual([place.id, place.kind, more.length], ['YES', 'trigger', 0]);
  assert.deepEqual(shape(index.conversation(place).steps), ['01', 'end']);
  assert.equal(index.status('DIA_Kurt_Hello_15_01'), 'conversation');
});

test('a shared line is found from any of its strings in Crowdin', async () => {
  const index = await indexOf(w => {
    w.topic('DIA_KURT_HELLO', { ...KURT, text: 'Ahoj', body: [...hello, sayShared('self', 'Weather')] });
    w.fn('ZS_WATCH', [sayShared('NONE_800_JORN', 'Weather')]);
  });
  for (const key of ['SVM_Common_Weather', 'SVM_Weather']) assert.deepEqual(ids(index.places(key)), ['DIA_KURT_HELLO', 'ZS_WATCH'], key);
  assert.deepEqual(ids(index.places('SVM_1_Weather')), ['DIA_KURT_HELLO']); // Kurt's voice
  assert.deepEqual(ids(index.places('SVM_3_Weather')), ['ZS_WATCH']);       // Jorn's
  assert.deepEqual(ids(index.places('SVM_99_Weather')), ['DIA_KURT_HELLO', 'ZS_WATCH']); // nobody's here: every place that has the line
  assert.equal(index.status('SVM_1_Weather'), 'conversation');
  assert.equal(index.status('SVM_3_Weather'), 'trigger');
  assert.equal(index.status('SVM_1_Never_03_04'), 'other');
});

test('voices that say a shared line with the same words share its string', async () => {
  const subtitles = new Map([['SVM_1_WEATHER', 'Prší.'], ['SVM_6_WEATHER', 'Prší.'], ['SVM_3_WEATHER', 'Leje.'], ['SVM_1_NEVER', 'Nic.']]);
  const index = await indexOf(w => {
    w.topic('DIA_KURT_HELLO', { ...KURT, text: 'Ahoj', body: [sayShared('self', 'Weather')] });
    w.topic('DIA_JORN_HELLO', { npc: 'NONE_800_JORN', text: 'Ahoj', body: [sayShared('self', 'Weather')] });
  }, { subtitles });
  const [place, ...more] = index.places('SVM_6_Weather');
  assert.deepEqual([place.id, more.length], ['DIA_KURT_HELLO', 0]);
  assert.deepEqual(index.conversation(place).steps[0].sameWords, [1, 6]);
});

test('Marvin\'s shared line with the text of the choice; it doesn\'t name the choice\'s string', async () => {
  const index = await indexOf(w => {
    w.topic('DIA_KURT_HELLO', { ...KURT, text: 'Ahoj', body: [...hello, add('Počkej.', 'YES')] });
    w.fn('YES', [sayShared('other', 'Marvin_Wait'), say('other', 'DIA_Kurt_Wait_15_01'), stop()]);
  }, { subtitles: new Map([['SVM_15_MARVIN_WAIT', 'Počkej.'], ['DIA_KURT_WAIT_15_01', 'Tak co?']]) });
  const { options } = index.conversation(index.places('DIA_Kurt_Wait_15_01')[0]).steps.find(s => s.t === 'choices');
  assert.deepEqual(options[0].links, { names: ['YES_CHOICE', 'DIA_KURT_WAIT_CHOICE'], sameAsLine: 'SVM_15_MARVIN_WAIT', text: 'Počkej.' });
});

test('amounts of gold are said by a function of their own, not in the conversations that use it', async () => {
  const index = await indexOf(w => {
    w.parameter('B_SAY_GOLD.SLF');
    w.fn('B_SAY_GOLD', [sayShared('B_SAY_GOLD.SLF', 'Gold_50'), sayShared('B_SAY_GOLD.SLF', 'Gold_100')]);
    w.topic('DIA_KURT_HELLO', { ...KURT, text: 'Ahoj', body: [...hello, call('B_SAY_GOLD')] });
  });
  assert.deepEqual(shape(index.conversation(index.places('DIA_Kurt_Hello_15_01')[0]).steps), ['01', 'topics']);
  assert.deepEqual(ids(index.places('SVM_Common_GOLD_100')), ['B_SAY_GOLD']);
  assert.equal(index.status('SVM_Common_GOLD_100'), 'trigger');
});

test("remarks about Marvin's crimes are a conversation of their own, not a part of every one that may start with them", async () => {
  const index = await indexOf(w => {
    w.parameter('DIA_AMBIENT_NEWS_INFO.SLF');
    w.fn('DIA_AMBIENT_NEWS_INFO', [sayShared('DIA_AMBIENT_NEWS_INFO.SLF', 'THEFT_CRIME'), sayShared('DIA_AMBIENT_NEWS_INFO.SLF', 'CITY_CRIME')]);
    w.topic('DIA_KURT_HELLO', { ...KURT, text: 'Ahoj', body: [call('DIA_AMBIENT_NEWS_INFO'), ...hello] });
  });
  assert.deepEqual(shape(index.conversation(index.places('DIA_Kurt_Hello_15_01')[0]).steps), ['01', 'topics']);
  assert.deepEqual(ids(index.places('SVM_MaleVariant1_THEFT_CRIME')), ['DIA_AMBIENT_NEWS_INFO']);
});

test('a string with very many places is found without reading them all, and only once', async () => {
  const script = (() => {
    const w = createDialogueWorld();
    w.npc('NONE_701_KURT', 'Kurt', 1);
    w.constant('DIALOG_BACK', 'Zpět');
    for (let i = 0; i < 400; i++) {
      w.topic(`DIA_KURT_${i}`, { ...KURT, text: 'Ahoj', body: [say('self', `DIA_Kurt_${i}_01_01`), add({ constant: 'DIALOG_BACK' }, `BACK_${i}`)] });
      w.fn(`BACK_${i}`, [clear()]);
    }
    return w.script();
  })();
  const index = await dialogueIndex.build(script, await speakers.analyze(script), { notes: NOTES });
  let walks = 0;
  const { walk } = script;
  script.walk = (...args) => { walks++; return walk(...args); };
  assert.equal(index.status('DIALOG_BACK'), 'conversation');
  const places = index.places('DIALOG_BACK');
  assert.equal(places.length, 400);
  assert.ok(walks < 20, `${walks} functions read`);
  assert.equal(index.places('DIALOG_BACK'), places);
});

test('missing, unplaced and other strings', async () => {
  const index = await indexOf(w => w.topic('DIA_KURT_HELLO', { ...KURT, text: 'Ahoj', body: hello }));
  assert.deepEqual(['DIA_New_Line_15_01', 'DIA_New_Choice', 'DIA_New_Description', 'ITFO_APPLE_Name', '', null].map(index.status),
    ['missing', 'unplaced', 'unplaced', 'other', 'other', 'other']);
  assert.deepEqual(index.places('ITFO_APPLE_Name'), []);
});

test('placeByText finds a choice or topic by exactly the game\'s text', async () => {
  const index = await indexOf(w => {
    w.topic('DIA_KURT_HELLO', { ...KURT, text: 'Ahoj', body: [add('Ano, platí.', 'YES'), add(null, 'NO')] });
    w.fn('YES', [stop()]);
    w.fn('NO', [stop()]);
  });
  assert.deepEqual(ids(index.placeByText('Ano, platí.')), ['DIA_KURT_HELLO']);
  assert.deepEqual(ids(index.placeByText('Ahoj')), ['DIA_KURT_HELLO']);
  assert.deepEqual(index.placeByText('Ano'), []);
});

test('quest titles by code', async () => {
  const index = await indexOf(w => w.constant('TOPIC_SQ116', 'Zlatá horečka'));
  assert.equal(index.questTitle('SQ116'), 'Zlatá horečka');
  assert.equal(index.questTitle('SQ999'), null);
});

test('building gives the page a turn before a slice gets long', async () => {
  let t = 0, turns = 0;
  const index = await indexOf(w => {
    for (let i = 0; i < 300; i++) w.topic(`DIA_KURT_${i}`, { ...KURT, text: 'Ahoj', body: [say('self', `DIA_Kurt_${i}_01_01`)] });
  }, { sliceMs: 30, now: () => (t += 1), yieldFn: async () => { turns++; } });
  assert.ok(turns > 5, `${turns} turns`);
  assert.ok(index.stats.longestSliceMs <= 40, `${index.stats.longestSliceMs} ms`);
});

test('scripts without conversations give an empty index', async () => {
  const { createDatBuilder } = require('./helpers/makeDat.js');
  const script = require('../CoM_MOTD_Crowdin_PL_Injector/src/scriptFile.js').parse(createDatBuilder().build().buffer);
  const index = await dialogueIndex.build(script, await speakers.analyze(script), { notes: NOTES });
  assert.equal(index.stats.topics, 0);
  assert.equal(index.status('DIA_X_15_01'), 'missing');
});

// ---- A character's conversations ----

/** The place before and after a topic, by name. */
const around = (index, name, kind = 'topic') => { const s = index.siblings({ id: name, kind, fn: -1, name }); return s && [s.previous && s.previous.id, s.next && s.next.id]; };
const said = name => ({ text: 'Ahoj', body: [say('self', `${name}_01_01`)] });

test('siblings: the same character\'s conversations in script order, without silent ones', async () => {
  const index = await indexOf(w => {
    w.topic('DIA_KURT_A', { ...KURT, ...said('DIA_Kurt_A') });
    w.topic('DIA_JORN_A', { npc: 'NONE_800_JORN', ...said('DIA_Jorn_A') });
    w.topic('DIA_KURT_EXIT', { ...KURT, text: 'KONEC', body: [stop()] });
    w.topic('DIA_KURT_B', { ...KURT, text: 'Ahoj', body: [add('Ano', 'YES'), add('Ne', 'NO')] });
    w.fn('YES', [say('other', 'DIA_Kurt_B_Yes_15_01')]);
    w.topic('DIA_KURT_C', { ...KURT, ...said('DIA_Kurt_C') });
  });
  assert.deepEqual(around(index, 'DIA_KURT_A'), [null, 'DIA_KURT_B']);
  assert.deepEqual(around(index, 'DIA_KURT_B'), ['DIA_KURT_A', 'DIA_KURT_C']);
  assert.deepEqual(around(index, 'DIA_KURT_C'), ['DIA_KURT_B', null]);
  assert.deepEqual(index.siblings(index.places('DIA_Kurt_A_01_01')[0]).next, index.places('DIA_Kurt_B_Yes_15_01')[0]);
});

test('siblings: one person under two script names', async () => {
  const index = await indexOf(w => {
    w.constant('NPCNAME_RUPERT', 'Rupert');
    w.npc('NONE_7_RUPERT', { constant: 'NPCNAME_RUPERT' }, 2);
    w.npc('NONE_100007_RUPERT', { constant: 'NPCNAME_RUPERT' }, 2);
    w.topic('DIA_RUPERT_A', { npc: 'NONE_7_RUPERT', ...said('DIA_Rupert_A') });
    w.topic('DIA_RUPERT_CITY', { npc: 'NONE_100007_RUPERT', ...said('DIA_Rupert_City') });
  });
  assert.deepEqual(around(index, 'DIA_RUPERT_A'), [null, 'DIA_RUPERT_CITY']);
  assert.deepEqual(around(index, 'DIA_RUPERT_CITY'), ['DIA_RUPERT_A', null]);
});

test('siblings: a general name does not join people', async () => {
  const index = await indexOf(w => {
    w.constant('NAME_HOBO', 'Tulák');
    for (const n of [1, 2]) {
      w.npc(`HOBO_${n}`, { constant: 'NAME_HOBO' }, 2);
      w.topic(`DIA_HOBO_${n}`, { npc: `HOBO_${n}`, ...said(`DIA_Hobo_${n}`) });
    }
  });
  assert.deepEqual([around(index, 'DIA_HOBO_1'), around(index, 'DIA_HOBO_2')], [null, null]);
});

test('siblings: null for something that is not a topic, and for a character with one conversation', async () => {
  const index = await indexOf(w => {
    w.topic('DIA_KURT_A', { ...KURT, ...said('DIA_Kurt_A') });
    w.topic('DIA_KURT_EXIT', { ...KURT, text: 'KONEC', body: [stop()] });
    w.fn('B_EVENT', [say('other', 'DIA_Event_15_01')]);
  });
  assert.equal(around(index, 'DIA_KURT_A'), null);
  assert.equal(around(index, 'B_EVENT', 'trigger'), null);
  assert.equal(around(index, 'DIA_NOBODY'), null);
});
