'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const dialogueView = require('../CoM_MOTD_Crowdin_PL_Injector/src/dialogueView.js');
const { resolve } = require('../CoM_MOTD_Crowdin_PL_Injector/src/crowdinStrings.js');

const { sameText } = dialogueView;
const MARVIN = { name: 'Marvin', instance: 'PC_HERO', isHero: true };
const KURT = { name: 'Kurt', instance: 'BAU_701_KURT', isHero: false };
const line = (key, who = KURT, voice = 7) => ({ t: 'line', key, who, voice });
const marvin = key => line(key, MARVIN, 15);
const links = (names, { sameAsLine = null, text = 'Text ve hře' } = {}) => ({ names, sameAsLine, text });
const option = (id, name, steps, when = null) => ({ id, links: name && links([name]), when, steps });
const choices = (...options) => ({ t: 'choices', id: 'm0', options: options.map((o, i) => ({ ...o, id: o.id || `m0.${i}` })) });
const oneOf = (...options) => ({ t: 'oneOf', options: options.map(([when, ...steps]) => ({ when, steps })) });
const END = { t: 'end' }, TOPICS = { t: 'topics' }, BACK = { t: 'back' };
const TOPIC = { id: 'DIA_KURT_HELLO', kind: 'topic', fn: 1, name: 'DIA_KURT_HELLO' };
const conversation = (steps, more = {}) => ({ place: TOPIC, npc: KURT, npcStarts: false, topic: null, steps, ...more });

/** Crowdin's strings by key. A number is the ID; same ID, same string. */
function crowdin(table) {
  const strings = new Map(Object.entries(table).map(([key, [id, en, cs, status = 'approved']]) => [key.toUpperCase(), { id: String(id), key, fileId: '1', en, cs, status }]));
  return key => strings.get(key.toUpperCase()) || null;
}
function build(steps, { table = {}, conv = {}, ...input } = {}) {
  const get = crowdin(table);
  return dialogueView.build({
    conversation: conversation(steps, conv), status: 'conversation', get: step => get(step.key), resolve: l => resolve(l, get), polish: () => undefined, selectedId: null,
    toggled: new Map(), places: { index: 0, count: 1 }, questTitle: () => null, ...input,
  });
}
/** Rows in short: labels as text, lines as keys, choices as "> name"; two spaces per level. */
const short = view => view.rows.map(r => '  '.repeat(r.indent) + (r.kind === 'line' ? `${r.who.cs}: ${r.key}` : r.kind === 'choice' ? `> ${r.cs || r.gameText}` : `[${r.text}]`));

// Two answers, then the conversation goes on. The first choice shares its string with the spoken line; the second has its own.
const TWO = [
  line('Q'),
  choices(option(null, 'YES', [marvin('YES'), line('YES_2'), line('YES_3')]), option(null, 'NO_CHOICE', [marvin('NO'), line('NO_2')])),
  line('AFTER'),
  TOPICS,
];
const TWO_TABLE = {
  Q: [1, 'Q', 'Otázka'], YES: [2, 'Yes', 'Ano'], YES_2: [3, 'Good', 'Dobře', 'translated'], YES_3: [4, 'Fine', '', 'untranslated'],
  NO_CHOICE: [5, 'No (leave)', 'Ne (odejít)'], NO: [6, 'No', 'Ne'], NO_2: [7, 'Pity', 'Škoda'], AFTER: [8, 'So', 'Tak'],
};
const two = more => build(TWO, { table: TWO_TABLE, ...more });
const choiceRows = view => view.rows.filter(r => r.kind === 'choice');

test('a line: speaker, texts, status, voice and note', () => {
  const [row] = build([marvin('DIA_Marvin_CantSleepRightNow_15_00')], {
    table: { DIA_Marvin_CantSleepRightNow_15_00: [9, 'No time to sleep!', 'Není čas na spánek!', 'translated'] }, polish: id => (id === '9' ? 'Nie czas na sen!' : undefined),
  }).rows;
  const { note, rowId, ...rest } = row;
  assert.deepEqual(rest, {
    kind: 'line', key: 'DIA_Marvin_CantSleepRightNow_15_00', id: '9', who: { en: 'Marvin', cs: 'Marvin', pl: 'Marvin' }, en: 'No time to sleep!', cs: 'Není čas na spánek!', pl: 'Nie czas na sen!',
    status: 'translated', indent: 0, selected: false, chip: null, voice: 15, loading: false,
  });
  assert.equal(typeof rowId, 'string');
});

test('before the texts arrive: structure and speakers, lines marked as loading, the game\'s text for choices', () => {
  const early = build([choices({ links: links(['NOWHERE'], { sameAsLine: 'YES' }), when: null, steps: [marvin('YES')] })], { isLoading: true, selectedKey: 'YES' });
  assert.deepEqual(early.rows.filter(r => r.selected).map(r => r.kind), ['choice', 'line']); // the same string, before it is known
  const view = build(TWO, { isLoading: true, selectedKey: 'yes' });
  assert.deepEqual(short(view), ['Kurt: Q', '[Marvin can answer]', '> Text ve hře', '  Marvin: YES', '  Kurt: YES_2', '  Kurt: YES_3', '> Text ve hře', '[After either answer]', 'Kurt: AFTER', '[Back to Kurt\'s other topics]']);
  assert.equal(view.rows[0].loading, true);
  assert.equal(view.rows[0].id, null);
  assert.equal(view.rows[0].status, null);
  assert.deepEqual(view.rows.filter(r => r.selected).map(r => r.key || r.optionId), ['m0.0', 'YES']);
});

test('a line that Crowdin does not have, once the texts are there', () => {
  const [row] = build([line('GONE')]).rows;
  assert.equal(row.id, null);
  assert.equal(row.loading, false);
});

test('only the branch with the selected string is open at first', () => {
  assert.deepEqual(choiceRows(two()).map(r => r.open), [false, false]);
  assert.deepEqual(choiceRows(two({ selectedId: '7' })).map(r => r.open), [false, true]);
  assert.deepEqual(choiceRows(two({ selectedId: '5' })).map(r => r.open), [false, true]); // the choice itself
  assert.deepEqual(short(two({ selectedId: '7' })), [
    'Kurt: Q', '[Marvin can answer]', '> Ano', '> Ne (odejít)', '  Marvin: NO', '  Kurt: NO_2', '[After either answer]', 'Kurt: AFTER', '[Back to Kurt\'s other topics]']);
});

test('a branch is open when the selected string is in a branch of it', () => {
  const inner = { t: 'choices', id: 'm1', options: [option('m1.0', 'A', [marvin('A')]), option('m1.1', 'B', [marvin('B')])] };
  const view = build([choices(option(null, 'X', [marvin('X'), inner]), option(null, 'Y', [marvin('Y')]))], { table: { B: [5, 'b', 'b'] }, selectedId: '5' });
  assert.deepEqual(choiceRows(view).map(r => [r.optionId, r.open, r.indent]), [['m0.0', true, 0], ['m1.0', false, 1], ['m1.1', true, 1], ['m0.1', false, 0]]);
});

test('the user\'s own opening and closing wins over that', () => {
  assert.deepEqual(choiceRows(two({ selectedId: '7', toggled: new Map([['m0.0', true], ['m0.1', false]]) })).map(r => r.open), [true, false]);
});

test('a group knows its choices, and whether all are open', () => {
  const group = view => { const { text, allOpen, optionIds } = view.rows.find(r => r.kind === 'group'); return [text, allOpen, optionIds]; };
  assert.deepEqual(group(two({ selectedId: '7' })), ['Marvin can answer', false, ['m0.0', 'm0.1']]);
  assert.deepEqual(group(two({ toggled: new Map([['m0.0', true], ['m0.1', true]]) })), ['Marvin can answer', true, ['m0.0', 'm0.1']]);
});

test('a closed branch: "+4 lines, 4 not approved"; all approved: "+4 lines"; one: "+1 line"', () => {
  assert.deepEqual(choiceRows(two()).map(r => r.summary), ['+3 lines, 2 not approved', '+2 lines']);
  assert.equal(choiceRows(two({ selectedId: '2' }))[0].summary, null); // open
  const one = build([choices(option(null, 'A', [marvin('A')]), option(null, 'B', [marvin('B'), line('B_2')]))]);
  assert.deepEqual(choiceRows(one).map(r => r.summary), ['+1 line', '+2 lines']);
});

test('a closed branch counts what is inside its own choices too, but not one string twice', () => {
  const inner = { t: 'choices', id: 'm1', options: [option('m1.0', 'A', [marvin('A')]), option('m1.1', 'B_CHOICE', [marvin('B')])] };
  const table = { X: [1, 'x', 'x'], A: [2, 'a', 'a', 'translated'], B: [3, 'b', 'b'], B_CHOICE: [4, 'b', 'b', 'translated'] };
  const view = build([choices(option(null, 'X', [marvin('X'), inner]), option(null, 'Y', [marvin('Y')]))], { table });
  assert.equal(choiceRows(view)[0].summary, '+4 lines, 2 not approved');
});

test('a branch without lines has no arrow, and says what happens instead', () => {
  const view = build([choices(option(null, 'A', [marvin('A')]), option(null, 'B', [END]), option(null, 'C', [BACK]))]);
  assert.deepEqual(choiceRows(view).map(r => [r.open, r.summary]), [[false, '+1 line'], [null, 'conversation ends'], [null, 'back to the choices above']]);
  assert.deepEqual(view.rows[0].optionIds, ['m0.0']);
});

test('an open branch starts with the spoken line; same string: chip "Same as choice string"', () => {
  const rows = two({ selectedId: '2' }).rows;
  const at = rows.findIndex(r => r.optionId === 'm0.0');
  assert.deepEqual([rows[at].id, rows[at + 1].id, rows[at + 1].who.cs, rows[at + 1].chip], ['2', '2', 'Marvin', 'Same as choice string']);
  assert.equal(rows[at + 2].chip, null);
});

test('choice and line are two strings: two ids, no chip', () => {
  const rows = two({ selectedId: '6' }).rows;
  const at = rows.findIndex(r => r.optionId === 'm0.1');
  assert.deepEqual([rows[at].id, rows[at].selected, rows[at + 1].id, rows[at + 1].selected, rows[at + 1].chip], ['5', false, '6', true, null]);
});

test('the selected string marks both the choice and its spoken line', () => {
  assert.deepEqual(two({ selectedId: '2' }).rows.filter(r => r.selected).map(r => r.kind), ['choice', 'line']);
});

test('a lone choice has no arrow and its line is not indented', () => {
  const view = build([line('Q'), choices(option(null, 'YES', [marvin('YES'), line('YES_2'), END]))], { table: TWO_TABLE });
  assert.deepEqual(short(view), ['Kurt: Q', '> Ano', 'Marvin: YES', 'Kurt: YES_2', '[Conversation ends]']);
  const [choice] = choiceRows(view);
  assert.deepEqual([choice.open, choice.summary], [null, null]);
  assert.equal(view.rows[2].chip, 'Same as choice string');
});

test('the choice that starts a topic: no arrow, its line below it', () => {
  const view = build([marvin('YES'), line('YES_2'), TOPICS], { table: TWO_TABLE, conv: { topic: links(['YES']) } });
  assert.deepEqual(short(view), ['> Ano', 'Marvin: YES', 'Kurt: YES_2', '[Back to Kurt\'s other topics]']);
  assert.equal(view.rows[0].open, null);
  assert.equal(view.rows[1].chip, 'Same as choice string');
});

test('labels: "Marvin can answer", "After either answer", "Conversation ends", "Back to Kurt\'s other topics", "Back to the choices above"', () => {
  const answer = (name, end) => option(null, name, [marvin(name), end]);
  const all = new Map([['m0.0', true], ['m0.1', true], ['m0.2', true]]);
  assert.deepEqual(short(build([choices(answer('A', END), answer('B', TOPICS), answer('C', BACK))], { toggled: all })).filter(t => t.includes('[')),
    ['[Marvin can answer]', '  [Conversation ends]', '  [Back to Kurt\'s other topics]', '  [Back to the choices above]']);
  assert.ok(short(two()).includes('[After either answer]'));
  const three = build([choices(option(null, 'A', [marvin('A')]), option(null, 'B', [marvin('B')]), option(null, 'C', [marvin('C')])), line('D')]);
  assert.ok(short(three).includes('[After any answer]'));
});

test('outside a topic there are no other topics to go back to', () => {
  const trigger = { place: { id: 'SCENE', kind: 'trigger', fn: 1, name: 'SCENE' }, npc: null };
  assert.deepEqual(short(build([line('A'), TOPICS], { conv: trigger })), ['Kurt: A']);
  assert.deepEqual(short(build([line('A'), END], { conv: trigger })), ['Kurt: A']); // a remark is not a conversation
  const withChoices = build([choices(option(null, 'YES', [marvin('YES'), END]), option(null, 'NO_CHOICE', [END]))], { conv: trigger, toggled: new Map([['m0.0', true]]) });
  assert.deepEqual(short(withChoices), ['[Marvin can answer]', '> Text ve hře', '  Marvin: YES', '  [Conversation ends]', '> Text ve hře']);
});

const GOLD = ['if you have 10 gold'];
test('one of these: "One of these, depending on the game", then a condition or "or" between', () => {
  assert.deepEqual(short(build([line('Q'), oneOf([GOLD, line('A')], [null, line('B')], [['if ', 'Blake is dead'], line('C')]), line('D')])), [
    'Kurt: Q', '[One of these, depending on the game]', '  [If you have 10 gold]', '  Kurt: A', '  [or]', '  Kurt: B', '  [or if Blake is dead]', '  Kurt: C', 'Kurt: D']);
});

test('a single conditional group: its condition, else "Only sometimes, depending on the game"', () => {
  assert.deepEqual(short(build([oneOf([GOLD, line('A')]), oneOf([null, line('B')]), line('C')])), [
    '[If you have 10 gold]', '  Kurt: A', '[Only sometimes, depending on the game]', '  Kurt: B', 'Kurt: C']);
});

test('"a different answer each time" once for the group', () => {
  const each = ['a different answer each time'], random = ['at random'];
  assert.deepEqual(short(build([oneOf([each, line('A')], [each, line('B')], [null, line('C')])])), [
    '[One of these, a different answer each time]', '  Kurt: A', '  [or]', '  Kurt: B', '  [or]', '  Kurt: C']);
  assert.deepEqual(short(build([oneOf([random, line('A')], [random, line('B')])])), ['[One of these, at random]', '  Kurt: A', '  [or]', '  Kurt: B']);
  assert.deepEqual(short(build([oneOf([random, line('A')], [GOLD, line('B')])])), [
    '[One of these, depending on the game]', '  [At random]', '  Kurt: A', '  [or if you have 10 gold]', '  Kurt: B']);
});

test('a condition on a choice shows above the choice', () => {
  const view = build([choices(option(null, 'YES', [marvin('YES')], GOLD), option(null, 'NO_CHOICE', [marvin('NO')]))], { table: TWO_TABLE });
  assert.deepEqual(short(view), ['[Marvin can answer]', '[If you have 10 gold]', '> Ano', '> Ne (odejít)']);
});

test('a linked text in a condition is Crowdin\'s current Czech, else the game\'s', () => {
  const get = crowdin(TWO_TABLE), after = names => ['after ', links(names)];
  assert.equal(dialogueView.wording(after(['YES']), l => resolve(l, get)), 'after “Ano”');
  assert.equal(dialogueView.wording(after(['X']), l => resolve(l, get)), 'after “Text ve hře”');
  assert.equal(dialogueView.wording(after(['YES_3']), l => resolve(l, get)), 'after “Text ve hře”'); // not translated yet
});

test('indent stops growing at four levels', () => {
  const nest = depth => (depth ? [marvin(`L${depth}`), { t: 'choices', id: `n${depth}`, options: [option(`n${depth}.0`, 'A', nest(depth - 1)), option(`n${depth}.1`, 'B', [marvin('B')])] }] : [marvin('L0')]);
  const toggled = new Map([6, 5, 4, 3, 2, 1].map(d => [`n${d}.0`, true]));
  const view = build(nest(6), { toggled });
  assert.deepEqual(view.rows.filter(r => /^L/.test(r.key)).map(r => r.indent), [0, 1, 2, 3, 4, 4, 4]);
});

test('two different characters with one name are numbered', () => {
  const guard = n => ({ name: 'Zvědavý strážný', instance: `MOLERATGUARD_0${n}`, isHero: false });
  const view = build([line('A', guard(1)), oneOf([null, line('B', guard(2))]), line('C', guard(1)), line('D'), TOPICS], { conv: { npc: guard(2) } });
  assert.deepEqual(view.rows.filter(r => r.kind === 'line').map(r => r.who.cs), ['Zvědavý strážný 1', 'Zvědavý strážný 2', 'Zvědavý strážný 1', 'Kurt']);
  assert.equal(view.header.title, 'Zvědavý strážný 2');
  assert.equal(view.rows.at(-1).text, 'Back to Zvědavý strážný 2\'s other topics');
});

test('a line whose speaker is unknown has no name', () => {
  assert.equal(build([line('A', null, null)]).rows[0].who, null);
});

const IN_ENGLISH = { 'Zvědavý strážný': { en: 'Curious Guard', cs: 'Zvědavý strážný', pl: 'Ciekawski strażnik' }, 'Horlivý vlk': { en: 'Eager Wolf Son', cs: 'Horlivý Vlčí syn', pl: 'Gorliwy Wilczy Syn' } };
const names = person => IN_ENGLISH[person.name] || { en: person.name, cs: person.name, pl: person.name };

test('names in each language, numbered the same everywhere', () => {
  const guard = n => ({ name: 'Zvědavý strážný', instance: `MOLERATGUARD_0${n}`, isHero: false });
  const { rows } = build([line('A', guard(1)), line('B', guard(2)), marvin('C')], { names });
  assert.deepEqual(rows.filter(r => r.kind === 'line').map(r => r.who), [
    { en: 'Curious Guard 1', cs: 'Zvědavý strážný 1', pl: 'Ciekawski strażnik 1' }, { en: 'Curious Guard 2', cs: 'Zvědavý strážný 2', pl: 'Ciekawski strażnik 2' }, { en: 'Marvin', cs: 'Marvin', pl: 'Marvin' }]);
});

test('the header and labels use the English name', () => {
  const wolf = { name: 'Horlivý vlk', instance: 'DJG_12350', isHero: false };
  const view = build([line('A', wolf), TOPICS], { names, conv: { npc: wolf, npcStarts: true } });
  assert.equal(view.header.title, 'Eager Wolf Son starts this conversation');
  assert.equal(view.rows.at(-1).text, 'Back to Eager Wolf Son\'s other topics');
  assert.equal(build([line('A', wolf)], { names, conv: { npc: wolf } }).header.title, 'Eager Wolf Son');
});

test('header: "Kurt" with the topic, or "Kurt starts this conversation", or the trigger and its quest', () => {
  const header = (conv, more) => { const { title, detail } = build([line('A')], { table: TWO_TABLE, conv, ...more }).header; return [title, detail]; };
  assert.deepEqual(header({ topic: links(['YES']) }), ['Kurt', 'Topic “Ano”']);
  assert.deepEqual(header({ npcStarts: true }), ['Kurt starts this conversation', '']);
  assert.deepEqual(header({}), ['Kurt', '']); // the topic's text is made up in the game
  assert.deepEqual(header({ npc: null }), ['Conversation', '']);
  const scene = { place: { id: 'KQ406_SCENE_CUTSCENE', kind: 'trigger', fn: 1, name: 'KQ406_SCENE_CUTSCENE' }, npc: null };
  assert.deepEqual(header(scene, { questTitle: code => (code === 'KQ406' ? 'Beze stopy' : null) }), ['Cutscene', 'Quest “Beze stopy” · KQ406_SCENE_CUTSCENE']);
  assert.deepEqual(header(scene), ['Cutscene', 'KQ406_SCENE_CUTSCENE']);
});

test('header: which of several places this is', () => {
  assert.equal(two().header.place, null);
  assert.deepEqual(two({ places: { index: 4, count: 16 } }).header.place, { index: 4, count: 16 });
});

test('messages per status', () => {
  const of = status => { const v = two({ status }); return [v.message, v.rows.length > 0]; };
  assert.deepEqual(of('conversation'), [null, true]);
  assert.deepEqual(of('trigger'), [null, true]);
  assert.deepEqual(of('unused'), ['Seemingly unused in-game', true]);
  assert.deepEqual(of('unknown'), ['Trigger not found', true]);
  assert.deepEqual(of('unplaced'), ['Couldn\'t place this choice', false]);
  assert.deepEqual(of('missing'), ['Not in your game\'s scripts', false]);
  assert.deepEqual(of('other'), ['Not part of a conversation', false]);
  const none = two({ status: 'other', conversation: null });
  assert.deepEqual(none, { id: null, header: null, rows: [], message: 'Not part of a conversation', needPolish: [] });
});

test('an unlinked choice shows the game\'s text', () => {
  const [linked, unlinked, builtLater] = choiceRows(build([choices(
    option(null, 'YES', [marvin('YES')]), option(null, 'NOWHERE', [marvin('NO')]), option(null, null, [marvin('NO_2')]))], { table: TWO_TABLE }));
  assert.deepEqual([linked.id, linked.gameText], ['2', null]);
  assert.deepEqual([unlinked.id, unlinked.gameText, unlinked.cs, unlinked.status], [null, 'Text ve hře', '', null]);
  assert.equal(builtLater.gameText, '(text put together by the game)');
});

test('a choice linked through the spoken line with the same text', () => {
  const steps = [choices({ links: links(['NOWHERE'], { sameAsLine: 'YES' }), when: null, steps: [marvin('YES')] })];
  const rows = build(steps, { table: TWO_TABLE }).rows;
  assert.deepEqual([rows[0].id, rows[1].id, rows[1].chip], ['2', '2', 'Same as choice string']);
});

test('sameText: brackets, punctuation and case don\'t count', () => {
  assert.ok(sameText("Let's roast it! (Draw your weapon)", "let's roast it"));
  assert.ok(sameText('Dej mi to. [Zaplatit]', 'dej mi to'));
  assert.ok(!sameText('Opečme si ho!', 'Tak si ho opečeme.'));
  assert.ok(!sameText('Žár', 'Zar'));
  assert.ok(!sameText('...', '(...)')); // nothing to compare
});

const WARNING = 'Czech wording differs from the spoken line';
/** One choice with its own string, and Marvin's line after it. */
function pair({ en = ["Let's roast it! (Draw your weapon)", "Let's roast it!"], cs = ['Opečme si ho! (Tasit zbraň)', 'Upečme si ho!'], pl = ['Upieczmy go sobie! (Wyciągnij broń)', 'Upieczmy go sobie!'], ...more } = {}) {
  const table = { C_CHOICE: [1, en[0], cs[0]], C: [2, en[1], cs[1]] };
  const view = build([choices(option(null, 'C_CHOICE', [marvin('C')]), option(null, 'D', [marvin('D')]))], { table, polish: id => pl[id - 1], ...more });
  return [choiceRows(view)[0].warning, view.needPolish];
}

test('warning "Czech wording differs from the spoken line" only if English and Polish match and Czech does not', () => {
  assert.deepEqual(pair(), [WARNING, []]);
  assert.deepEqual(pair({ cs: ['Upečme si ho! (Tasit zbraň)', 'Upečme si ho!'] }), [null, []]);
  assert.deepEqual(pair({ pl: ['Upieczmy go sobie!', 'No to go upieczmy!'] }), [null, []]);
});

test('no warning while Polish is unknown; its ids are in needPolish', () => {
  assert.deepEqual(pair({ pl: [] }), [null, ['1', '2']]);
  assert.deepEqual(pair({ pl: ['Upieczmy go sobie!'] }), [null, ['2']]);
  assert.deepEqual(pair({ pl: [null, null] }), [null, []]); // asked, and there is none
});

test('no warning when English differs, and needPolish stays empty', () => {
  assert.deepEqual(pair({ en: ['Roast it', 'Well, let\'s roast it!'], pl: [] }), [null, []]);
});

test('no warning when a text is not translated yet', () => {
  assert.deepEqual(pair({ cs: ['', 'Upečme si ho!'], pl: [] }), [null, []]);
});

test('no warning when one of several spoken lines has the same words', () => {
  const table = { C_CHOICE: [1, 'Bye', 'Sbohem'], C1: [2, 'Bye', 'Nashle'], C2: [3, 'Bye', 'Sbohem'] };
  const view = build([choices(option(null, 'C_CHOICE', [oneOf([null, marvin('C1')], [null, marvin('C2')])]), option(null, 'D', [marvin('D')]))], { table, polish: () => 'Pa' });
  assert.equal(choiceRows(view)[0].warning, null);
});

test('a line many characters share is marked from any string its speaker may say', () => {
  const shared = (voice, sameWords, who = KURT) => ({ t: 'line', key: voice === null ? 'SVM_WEATHER' : `SVM_${voice}_WEATHER`, shared: 'WEATHER', voice, sameWords, who });
  const selected = (step, selectedKey) => build([step], { selectedKey }).rows[0].selected; // before the texts are there
  assert.equal(selected(shared(1, [1, 6]), 'SVM_6_Weather'), true);
  assert.equal(selected(shared(1, [1]), 'SVM_6_Weather'), false);
  assert.equal(selected(shared(1, [1]), 'SVM_Common_Weather'), true);
  assert.equal(selected(shared(1, [1]), 'SVM_1_Goodbye'), false);
  assert.equal(selected(shared(null, [], null), 'SVM_16_Weather'), true);
});

test('a shared line plays in its speaker\'s voice, or in that of its string when the speaker isn\'t known', () => {
  const string = { id: '5', key: 'SVM_16_Weather', fileId: '2', en: 'Rain', cs: 'Prší', status: 'approved' };
  const step = { t: 'line', shared: 'WEATHER', sameWords: [] };
  const keyOf = more => build([{ ...step, ...more }], { get: () => string }).rows[0].key;
  assert.equal(keyOf({ key: 'SVM_31_WEATHER', voice: 31, who: KURT }), 'SVM_31_WEATHER');
  assert.equal(keyOf({ key: 'SVM_WEATHER', voice: null, who: null }), 'SVM_16_Weather');
});

test('one menu under two alternatives: every row has an id of its own', () => {
  const menu = () => choices(option(null, 'A_CHOICE', [marvin('A_1')], ['if you have 5 gold']), option(null, 'B_CHOICE', [marvin('B_1')]));
  const view = build([oneOf([null, line('X_1'), menu()], [null, line('X_2'), menu()])], { toggled: new Map([['m0.0', true], ['m0.1', true]]) });
  const rowIds = view.rows.map(r => r.rowId);
  assert.equal(new Set(rowIds).size, rowIds.length, rowIds.join(' '));
  assert.deepEqual(view.rows.filter(r => r.kind === 'choice').map(r => r.optionId), ['m0.0', 'm0.1', 'm0.0', 'm0.1']);
});

test('rows have ids that stay the same when a branch opens', () => {
  const closed = two().rows.map(r => r.rowId), open = two({ selectedId: '7' }).rows.map(r => r.rowId);
  assert.equal(new Set(open).size, open.length);
  assert.ok(closed.every(id => open.includes(id)));
});
