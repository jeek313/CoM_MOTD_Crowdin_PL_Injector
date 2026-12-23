'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createDialogueWorld, say, add, stop, call, iff, ret, set, count } = require('./helpers/makeDialogue.js');
const { OP } = require('./helpers/makeDat.js');
const speakers = require('../CoM_MOTD_Crowdin_PL_Injector/src/speakers.js');
const dialogueIndex = require('../CoM_MOTD_Crowdin_PL_Injector/src/dialogueIndex.js');

// Conditions as the game's compiler writes them: the right side first, then the left one, then the comparison.
const number = n => w => w.builder.op(OP.PUSHI, n);
const named = name => w => w.builder.op(OP.PUSHV, w.id(name));
const object = name => w => w.builder.op(OP.PUSHVI, w.id(name));
const symbol = name => w => w.builder.op(OP.PUSHI, w.id(name));
const engine = (name, ...args) => w => { args.forEach(a => a(w)); w.builder.op(OP.BE, w.id(name)); };
const script = (name, ...args) => w => { args.forEach(a => a(w)); w.callFn(name); };
const COMPARE = { '<': OP.LT, '>': OP.GT, '<=': OP.LE, '==': OP.EQ, '!=': OP.NE, '>=': OP.GE };
const compare = (left, sign, right) => w => { right(w); left(w); w.builder.op(COMPARE[sign]); };
const not = c => w => { c(w); w.builder.op(OP.NOT); };
const and = (a, b) => w => { b(w); a(w); w.builder.op(OP.AND); };
const or = (a, b) => w => { b(w); a(w); w.builder.op(OP.OR); };
const guildOf = name => w => { w.builder.op(OP.OBJECT, w.id(name)); w.builder.op(OP.PUSHV, w.id('C_NPC.GUILD')); };

const knows = topic => engine('NPC_KNOWSINFO', object('OTHER'), symbol(topic));
const flag = (name, value) => compare(named(name), '==', number(value));
const itemsOf = (who, item) => engine('NPC_HASITEMS', object(who), symbol(item));
const items = (item, sign, n) => compare(itemsOf('OTHER', item), sign, number(n));
const quest = (name, state) => compare(script('LOG_GETSTATUS', named(name)), '==', named(state));
const guild = name => compare(engine('NPC_GETTRUEGUILD', object('OTHER')), '==', named(name));
const armor = name => script('NPC_HASGUILDARMOREQUIPPED', object('OTHER'), named(name));
const dead = name => engine('NPC_ISDEAD', object(name));
const chapter = (sign, n) => compare(named('KAPITEL'), sign, number(n));
const time = (from, to, minutes = 0) => engine('WLD_ISTIME', number(from), number(minutes), number(to), number(0));
const random = () => compare(engine('HLP_RANDOM', number(100)), '<', number(50));
const lastAmbient = () => compare(script('NPC_GETLASTAMBIENT', object('SELF')), '==', number(1));
const near = () => compare(engine('NPC_GETDISTTOWP', object('SELF'), named('WAYPOINT')), '<', number(500));

const KURT = { npc: 'NONE_701_KURT' };
const line = key => say('other', key);

/** Kurt with a topic that says one thing when the condition holds and another when it doesn't. */
async function bothWays(condition, more = () => {}) {
  const w = createDialogueWorld();
  w.npc('NONE_701_KURT', 'Kurt', 1);
  w.npc('NONE_900_BLAKE', 'Blake', 3);
  w.item('ITMI_GOLD', 'Zlato');
  w.item('ITWR_LETTER', 'Dopis');
  w.constant('WAYPOINT', 'PART1_CITY');
  w.constant('TOPIC_SQ116', 'Nabídka');
  ['LOG_RUNNING', 'LOG_SUCCESS', 'LOG_FAILED'].forEach((name, i) => w.constant(name, i + 1));
  Object.entries({ GIL_NONE: 0, GIL_MIL: 2, GIL_VLK: 3, GIL_DJG: 6, GIL_SLD: 7 }).forEach(([name, value]) => w.constant(name, value));
  ['MIS_SQ116', 'MIS_SQ999', 'KAPITEL', 'KURT_SAIDYES', 'KURT_SAIDNO', 'KURT_MAYBE', 'KURT_COUNT', 'KURT_STAGE', 'KURT_ANSWER', 'FOUND', 'TWICE', 'RESET', 'SHARED']
    .forEach(name => w.variable(name));
  w.topic('DIA_KURT_HELLO', {
    ...KURT, text: 'Ahoj', body: [
      line('DIA_Kurt_Hello_15_01'), count('KURT_COUNT'), set('TWICE', 1), set('KURT_STAGE', 1), set('RESET', 1),
      iff('KAPITEL', [set('KURT_MAYBE', 1)]), add('Ano.', 'DIA_KURT_HELLO_YES'), add('Ne.', 'DIA_KURT_HELLO_NO'),
    ],
  });
  w.fn('DIA_KURT_HELLO_YES', [line('DIA_Kurt_Hello_Yes_15_01'), set('KURT_SAIDYES', 1), set('TWICE', 1), set('KURT_STAGE', 2), stop()]);
  w.fn('DIA_KURT_HELLO_NO', [line('DIA_Kurt_Hello_No_15_01'), set('RESET', 0), call('KURT_LEAVES'), stop()]);
  w.fn('KURT_LEAVES', [set('KURT_SAIDNO', 1)]);
  w.topic('DIA_KURT_SILENT', { ...KURT, important: true, body: [line('DIA_Kurt_Silent_15_01')] });
  w.fn('EVT_CORPSE', [set('FOUND', 1)]);
  more(w);
  w.topic('DIA_KURT_TEST', { ...KURT, text: 'Test', body: [set('KURT_ANSWER', { random: 3 }), iff(condition, [line('DIA_Kurt_Test_15_01')], [line('DIA_Kurt_Test_15_02')])] });
  const file = w.script();
  const index = await dialogueIndex.build(file, await speakers.analyze(file), { notes: { startedByLevel: [] } });
  const [place] = index.places('DIA_Kurt_Test_15_01');
  const [group] = index.conversation(place).steps;
  assert.equal(group.t, 'oneOf');
  return group.options.map(o => o.when && o.when.map(part => (typeof part === 'string' ? part : `“${part.text}”`)).join(''));
}

const CASES = [ // condition, in words, the opposite
  [knows('DIA_KURT_HELLO'), 'after “Ahoj”', 'before “Ahoj”'],
  [not(knows('DIA_KURT_HELLO')), 'before “Ahoj”', 'after “Ahoj”'],
  [compare(knows('DIA_KURT_HELLO'), '==', number(0)), 'before “Ahoj”', 'after “Ahoj”'],
  [knows('DIA_KURT_SILENT'), 'after an earlier conversation with Kurt', 'before an earlier conversation with Kurt'],
  [flag('KURT_SAIDYES', 1), 'after “Ano.”', 'before “Ano.”'],
  [flag('KURT_SAIDYES', 0), 'before “Ano.”', 'after “Ano.”'],
  [named('KURT_SAIDYES'), 'after “Ano.”', 'before “Ano.”'],
  [flag('KURT_SAIDNO', 1), 'after “Ne.”', 'before “Ne.”'], // set by a function the answer calls
  [items('ITMI_GOLD', '>=', 10), 'if you have 10 gold', "if you don't have 10 gold"],
  [items('ITMI_GOLD', '<', 10), "if you don't have 10 gold", 'if you have 10 gold'],
  [compare(itemsOf('HERO', 'ITMI_GOLD'), '>=', named('KURT_COUNT')), 'if you have enough gold', "if you don't have enough gold"],
  [items('ITWR_LETTER', '>=', 1), 'if you have Dopis', "if you don't have Dopis"],
  [items('ITWR_LETTER', '==', 0), "if you don't have Dopis", 'if you have Dopis'],
  [items('ITWR_LETTER', '>', 2), 'if you have 3× Dopis', "if you don't have 3× Dopis"],
  [itemsOf('OTHER', 'ITWR_LETTER'), 'if you have Dopis', "if you don't have Dopis"],
  [quest('MIS_SQ116', 'LOG_SUCCESS'), 'quest “Nabídka” completed', 'quest “Nabídka” not completed'],
  [quest('MIS_SQ116', 'LOG_RUNNING'), 'quest “Nabídka” in progress', 'quest “Nabídka” not in progress'],
  [script('LOG_GETSTATUS', named('MIS_SQ116')), 'quest “Nabídka” started', 'quest “Nabídka” not started'],
  [guild('GIL_MIL'), 'if Marvin is in the city guard', 'if Marvin is not in the city guard'],
  [compare(guildOf('OTHER'), '==', named('GIL_SLD')), 'if Marvin is in Araxos', 'if Marvin is not in Araxos'],
  [guild('GIL_NONE'), 'if Marvin is in no guild', 'if Marvin is in a guild'],
  [armor('GIL_SLD'), 'if Marvin is wearing Araxos armor', "if Marvin isn't wearing Araxos armor"],
  [dead('NONE_900_BLAKE'), 'if Blake is dead', 'if Blake is alive'],
  [chapter('>=', 4), 'from chapter 4', 'before chapter 4'],
  [chapter('>', 3), 'from chapter 4', 'before chapter 4'],
  [chapter('==', 4), 'in chapter 4', 'not in chapter 4'],
  [compare(number(4), '<=', named('KAPITEL')), 'from chapter 4', 'before chapter 4'],
  [time(19, 4), 'between 19:00 and 4:00', 'between 4:00 and 19:00'],
  [time(19, 4, 30), 'between 19:30 and 4:00', 'between 4:00 and 19:30'],
  [random(), 'at random', 'at random'],
  [flag('KURT_ANSWER', 1), 'at random', 'at random'], // a variable that is only ever set at random
  [lastAmbient(), 'a different answer each time', 'a different answer each time'],
  [and(dead('NONE_900_BLAKE'), chapter('==', 4)), 'if Blake is dead and in chapter 4', 'if Blake is alive or not in chapter 4'],
  [or(dead('NONE_900_BLAKE'), chapter('==', 4)), 'if Blake is dead or in chapter 4', 'if Blake is alive and not in chapter 4'],
  [or(flag('KURT_ANSWER', 1), flag('KURT_ANSWER', 2)), 'at random', 'at random'],
  [or(items('ITMI_GOLD', '>=', 10), items('ITWR_LETTER', '>=', 1)), 'if you have 10 gold or you have Dopis', "if you don't have 10 gold and you don't have Dopis"],
  [and(chapter('==', 4), dead('NONE_900_BLAKE')), 'in chapter 4 and if Blake is dead', 'not in chapter 4 or if Blake is alive'],
];
test('conditions in words, and their opposites', async t => {
  for (const [condition, words, opposite] of CASES) {
    await t.test(words, async () => assert.deepEqual(await bothWays(condition), [words, opposite]));
  }
});

const NOTHING = [null, null];
test('a flag set in two places, counted, or set outside conversations has no wording', async () => {
  assert.deepEqual(await bothWays(flag('TWICE', 1)), NOTHING);
  assert.deepEqual(await bothWays(flag('KURT_COUNT', 1)), NOTHING);
  assert.deepEqual(await bothWays(flag('FOUND', 1)), NOTHING);
  assert.deepEqual(await bothWays(flag('SHARED', 1)), NOTHING); // never set
});

test('a flag set by something two answers call has no wording', async () => {
  const more = w => {
    w.topic('DIA_KURT_OTHER', { ...KURT, text: 'Znovu', body: [line('DIA_Kurt_Other_15_01'), call('SHARE')] });
    w.topic('DIA_KURT_THIRD', { ...KURT, text: 'Potřetí', body: [line('DIA_Kurt_Third_15_01'), call('SHARE')] });
    w.fn('SHARE', [set('SHARED', 1)]);
  };
  assert.deepEqual(await bothWays(flag('SHARED', 1), more), NOTHING);
});

test('a flag set only under a condition: "after" is shown, "before" is not', async () => {
  assert.deepEqual(await bothWays(flag('KURT_MAYBE', 1)), ['after “Ahoj”', null]);
  const more = w => w.topic('DIA_KURT_EARLY', { ...KURT, text: 'Dříve', body: [iff('KAPITEL', [line('DIA_Kurt_Early_15_01'), ret()]), set('SHARED', 1)] });
  assert.deepEqual(await bothWays(flag('SHARED', 1), more), ['after “Dříve”', null]);
});

test('a flag that is taken back, or takes several values: "after" is shown, "before" is not', async () => {
  assert.deepEqual(await bothWays(flag('RESET', 1)), ['after “Ahoj”', null]);
  assert.deepEqual(await bothWays(flag('RESET', 0)), [null, 'after “Ahoj”']);
  assert.deepEqual(await bothWays(flag('KURT_STAGE', 2)), ['after “Ano.”', null]);
  assert.deepEqual(await bothWays(flag('KURT_STAGE', 0)), NOTHING);
});

test('a choice offered with different texts isn\'t quoted', async () => {
  const more = w => {
    w.topic('DIA_KURT_OTHER', { ...KURT, text: 'Znovu', body: [line('DIA_Kurt_Other_15_01'), iff('KAPITEL', [add('Jo.', 'SURE')], [add('Jasně.', 'SURE')])] });
    w.fn('SURE', [line('DIA_Kurt_Sure_15_01'), set('SHARED', 1), stop()]);
  };
  assert.deepEqual(await bothWays(flag('SHARED', 1), more), NOTHING);
});

test('one part that can\'t be put in words: nothing is shown', async () => {
  assert.deepEqual(await bothWays(near()), NOTHING);
  assert.deepEqual(await bothWays(and(dead('NONE_900_BLAKE'), near())), NOTHING);
  assert.deepEqual(await bothWays(or(near(), dead('NONE_900_BLAKE'))), NOTHING);
});

test('"and" mixed with "or" could be misread, so it isn\'t shown', async () => {
  const either = or(dead('NONE_900_BLAKE'), chapter('==', 4));
  assert.deepEqual(await bothWays(and(either, knows('DIA_KURT_HELLO'))), NOTHING);
});

test('things that aren\'t about Marvin, or have no name, have no wording', async () => {
  assert.deepEqual(await bothWays(itemsOf('SELF', 'ITWR_LETTER')), NOTHING);
  assert.deepEqual(await bothWays(compare(guildOf('SELF'), '==', named('GIL_MIL'))), NOTHING);
  assert.deepEqual(await bothWays(dead('SELF')), NOTHING);
  assert.deepEqual(await bothWays(dead('RAT_01'), w => w.npc('RAT_01', '', 0)), NOTHING);
  assert.deepEqual(await bothWays(guild('GIL_VLK')), NOTHING);
  assert.deepEqual(await bothWays(quest('MIS_SQ999', 'LOG_SUCCESS')), NOTHING); // a quest without a title
});

test('an earlier conversation with a character without a name', async () => {
  const more = w => {
    w.npc('WISP', '', 0);
    w.topic('DIA_WISP', { npc: 'WISP', important: true, body: [line('DIA_Wisp_15_01')] });
  };
  assert.deepEqual(await bothWays(knows('DIA_WISP'), more), ['after an earlier conversation', 'before an earlier conversation']);
});

test('a condition that reads past the start of the function: nothing, and no error', async () => {
  const broken = w => w.builder.op(OP.AND);
  const w = createDialogueWorld();
  w.npc('NONE_701_KURT', 'Kurt', 1);
  w.topic('DIA_KURT_TEST', { ...KURT, text: 'Test', body: [iff(broken, [line('DIA_Kurt_Test_15_01')], [line('DIA_Kurt_Test_15_02')])] });
  const file = w.script();
  const index = await dialogueIndex.build(file, await speakers.analyze(file), { notes: { startedByLevel: [] } });
  const [group] = index.conversation(index.places('DIA_Kurt_Test_15_01')[0]).steps;
  assert.deepEqual(group.options.map(o => o.when), [null, null]);
});

test('alternatives chosen by the same roll say "at random" once each', async () => {
  const w = createDialogueWorld();
  w.npc('NONE_701_KURT', 'Kurt', 1);
  w.variable('ROLL');
  w.topic('DIA_KURT_TEST', { ...KURT, text: 'Test', body: [
    set('ROLL', { random: 3 }),
    iff(flag('ROLL', 0), [line('DIA_Kurt_Test_15_01')], [iff(flag('ROLL', 1), [iff(not(flag('ROLL', 0)), [line('DIA_Kurt_Test_15_02')])], [line('DIA_Kurt_Test_15_03')])]),
  ] });
  const file = w.script();
  const index = await dialogueIndex.build(file, await speakers.analyze(file), { notes: { startedByLevel: [] } });
  const [group] = index.conversation(index.places('DIA_Kurt_Test_15_01')[0]).steps;
  assert.deepEqual(group.options.map(o => o.when), [['at random'], ['at random'], null]);
});
