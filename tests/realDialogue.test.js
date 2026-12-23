'use strict';
// Conversations of the real Archolos install when present (set COM_GAME_DIR to override the default path).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const scriptFile = require('../CoM_MOTD_Crowdin_PL_Injector/src/scriptFile.js');
const speakers = require('../CoM_MOTD_Crowdin_PL_Injector/src/speakers.js');
const dialogueIndex = require('../CoM_MOTD_Crowdin_PL_Injector/src/dialogueIndex.js');
const conditionText = require('../CoM_MOTD_Crowdin_PL_Injector/src/conditionText.js');
const triggerNotes = require('../CoM_MOTD_Crowdin_PL_Injector/src/triggerNotes.js');

const DEFAULT_DIR = 'D:\\Games\\SteamLibrary\\steamapps\\common\\TheChroniclesOfMyrtana';
const scriptsPath = path.join(process.env.COM_GAME_DIR || DEFAULT_DIR, 'Data', 'KM_ScriptsCS.mod');
const skip = fs.existsSync(scriptsPath) ? false : 'KM_ScriptsCS.mod not found';

let loaded = null;
/** The game's scripts, read once for all tests here. */
function game() {
  loaded ||= (async () => {
    const { script, subtitles } = await scriptFile.load([{ name: 'KM_ScriptsCS.mod', blob: await fs.openAsBlob(scriptsPath) }]);
    return { script, subtitles, people: await speakers.analyze(script) };
  })();
  return loaded;
}

async function stepsFrom(name, npc) {
  const { script, people } = await game();
  const ctx = { script, people, wording: () => null, links: n => ({ names: [], sameAsLine: null, text: n.text }) };
  return dialogueIndex.readSteps(ctx, script.indexOf(name), npc ? script.indexOf(npc) : -1);
}
const linesIn = steps => steps.filter(s => s.t === 'line');

test('real scripts: the molerat cutscene\'s three choices', { skip }, async () => {
  const steps = await stepsFrom('MOLERATGUARDS_CUTSCENECHOICES_INFO');
  assert.deepEqual(steps.map(s => s.t), ['choices']);
  const { options } = steps[0];
  assert.deepEqual(options.map(o => o.links.text), ['Krysokrti jsou ohrožený druh!', 'Nechte toho chudáka na pokoji.', 'Opečme si ho! (Tasit zbraň)']);
  assert.deepEqual(options.map(o => linesIn(o.steps).length), [8, 5, 2]);
  assert.ok(options.every(o => o.steps.at(-1).t === 'end'));
});

test('real scripts: a plain topic', { skip }, async () => {
  const steps = await stepsFrom('DIA_KURT_Q104_JORN_INFO', 'BAU_701_KURT');
  assert.deepEqual(steps.map(s => s.t), ['line', 'line', 'line', 'line', 'topics']);
  assert.deepEqual(steps.slice(0, 2).map(s => [s.key, s.who.name]), [['DIA_Kurt_Q104_Jorn_701_01', 'Kurt'], ['DIA_Kurt_Q104_Jorn_15_02', 'Marvin']]);
});

test('real scripts: branches rejoin, then choices inside the conversation', { skip }, async () => {
  const steps = await stepsFrom('DIA_KURT_SQ116_START_INFO', 'BAU_701_KURT');
  assert.deepEqual(steps.map(s => s.t), ['line', 'line', 'choices', 'line', 'line', 'line', 'line', 'line', 'choices']);
  assert.deepEqual(steps[2].options.map(o => o.steps.map(s => s.key)), [['DIA_Kurt_SQ116_Start_Give_15_01'], ['DIA_Kurt_SQ116_Start_All_15_01']]);
  assert.deepEqual(steps[8].options.map(o => o.links.text), ['Teď nemám čas.', 'Postarám se o to, aby ti to zlato vyplatili.']);
});

let indexed = null;
function gameIndex() {
  indexed ||= (async () => {
    const { script, subtitles, people } = await game();
    const texts = await subtitles();
    const asked = new Map(); // address of each condition that was read -> whether it has words
    const { create } = conditionText;
    conditionText.create = deps => {
      const wording = create(deps);
      return (fn, at, negate) => { const words = wording(fn, at, negate); asked.set(at, asked.get(at) || !!words); return words; };
    };
    const started = Date.now();
    const index = await dialogueIndex.build(script, people, { notes: triggerNotes, subtitles: texts });
    conditionText.create = create;
    return { index, script, asked, ms: Date.now() - started, lines: spokenLines(script) };
  })();
  return indexed;
}

/** Every spoken line in the scripts -> the functions that say it, read independently of the index. */
function spokenLines(script) {
  const { OP, T } = scriptFile, output = script.indexOf('AI_OUTPUT'), lines = new Map();
  for (let fn = 0; fn < script.count; fn++) {
    if (!script.isFunction(fn)) continue;
    let text = -1;
    script.walk(script.address(fn), script.endOf(script.address(fn)), (op, arg) => {
      if (op === OP.BE && arg === output && text >= 0 && script.type(text) === T.STRING) {
        const key = script.value(text)[0].trim().toUpperCase();
        if (key) lines.set(key, (lines.get(key) || new Set()).add(script.name(fn)));
      }
      text = op === OP.PUSHV ? arg : -1;
    });
  }
  return lines;
}
const between = (n, from, to, what) => assert.ok(n >= from && n <= to, `${what}: ${n}`);
const some = (steps, test) => steps.some(s => test(s) || (s.options || []).some(o => some(o.steps, test)));

test('real scripts: the index covers every line', { skip }, async t => {
  const { index, ms, lines } = await gameIndex();
  t.diagnostic(`dialogue index: ${ms} ms, longest slice ${Math.round(index.stats.longestSliceMs)} ms`);
  assert.ok(ms < 15000, `build took ${ms} ms`); // 1 to 1.4 s on an idle computer, 5 s on a busy one
  assert.equal(index.stats.topics, 8583);
  between(index.stats.lines, 38000, 39500, 'lines');
  const count = { conversation: 0, trigger: 0, unused: 0, unknown: 0 };
  for (const key of lines.keys()) {
    count[index.status(key)]++;
    assert.ok(index.places(key).length > 0, `${key} has no place`);
  }
  between(count.unused, 3200, 3700, 'unused lines');
  between(count.unknown, 0, 20, 'unknown lines');
  between(count.trigger, 1500, 2000, 'trigger lines');
  assert.ok(Number.isFinite(count.conversation));
});

test('real scripts: a conversation contains the string it was opened for', { skip }, async () => {
  const { index, lines } = await gameIndex();
  // As a line, or as the text of a choice: scripts sometimes reuse a line's string for one.
  const names = (links, key) => !!links && links.names.includes(key);
  const shows = (c, key) => names(c.topic, key) || some(c.steps, s =>
    (s.t === 'line' && s.key.toUpperCase() === key) || (s.t === 'choices' && s.options.some(o => names(o.links, key))));
  const missing = [...lines.keys()].filter(key => !index.places(key).every(p => shows(index.conversation(p), key)));
  assert.deepEqual(missing, []);
});

test('real scripts: topics with lines that replace each other, and conditions in words', { skip }, async t => {
  const { index, script, asked } = await gameIndex();
  let alternatives = 0, slowest = 0;
  const wordings = new Set();
  const collect = steps => {
    for (const s of steps) for (const o of s.options || []) {
      if (o.when) wordings.add(o.when.filter(p => typeof p === 'string').join('…'));
      collect(o.steps);
    }
  };
  for (let i = 0; i < script.count; i++) {
    if (!script.isInstance(i) || script.parent(i) !== script.indexOf('C_INFO')) continue;
    const place = { id: script.name(i), kind: 'topic', fn: topicFunction(script, i), name: script.name(i) };
    const started = performance.now();
    const { steps } = index.conversation(place);
    slowest = Math.max(slowest, performance.now() - started);
    if (some(steps, s => s.t === 'oneOf' && s.options.length > 1)) alternatives++;
    collect(steps);
  }
  between(alternatives, 1300, 1600, 'topics with alternatives');
  const worded = [...asked.values()].filter(Boolean).length;
  t.diagnostic(`${worded} of ${asked.size} conditions in words; slowest conversation ${Math.round(slowest)} ms`);
  between(asked.size, 8000, 11000, 'conditions that decide something');
  assert.ok(worded >= 4000, `only ${worded} conditions in words`);
  assert.ok(slowest < 500, `reading a conversation took ${Math.round(slowest)} ms`);
  assert.deepEqual([...wordings].filter(w => /undefined|null|NaN|[A-Z]{2,}_[A-Z0-9]/.test(w)), []);
});

function topicFunction(script, topic) {
  const { OP } = scriptFile, field = script.indexOf('C_INFO.INFORMATION');
  let value = -1, fn = -1;
  script.walk(script.address(topic), script.endOf(script.address(topic)), (op, arg) => {
    if (op === OP.PUSHV && arg === field) fn = value;
    value = arg;
  });
  return fn;
}

test('real scripts: every trigger is described, and every description belongs to a function', { skip }, async () => {
  const { index, script, lines } = await gameIndex();
  assert.deepEqual(Object.keys(triggerNotes.functions).filter(name => !script.isFunction(script.indexOf(name))), []);
  assert.deepEqual(triggerNotes.startedByLevel.filter(name => !script.isFunction(script.indexOf(name))), []);
  assert.deepEqual(Object.keys(triggerNotes.lines).filter(key => !lines.has(key)), []);
  const undescribed = new Set();
  for (const key of lines.keys()) {
    if (index.status(key) !== 'trigger') continue;
    for (const p of index.places(key)) if (p.kind === 'trigger' && !(p.name in triggerNotes.functions)) undescribed.add(p.name);
  }
  assert.deepEqual([...undescribed], []);
});

test('real scripts: a topic\'s text, and choices inside the conversation', { skip }, async () => {
  const { index } = await gameIndex();
  const [place] = index.places('DIA_Kurt_SQ116_Start_15_01');
  assert.deepEqual(index.placeByText('Psal jsi o nějakým návrhu.').map(p => p.id), ['DIA_KURT_SQ116_START']);
  const c = index.conversation(place);
  assert.equal(c.npc.name, 'Kurt');
  assert.deepEqual(c.topic, {
    names: ['DIA_KURT_SQ116_START_DESCRIPTION', 'DIA_KURT_SQ116_START_CHOICE'], sameAsLine: 'DIA_KURT_SQ116_START_15_01', text: 'Psal jsi o nějakým návrhu.',
  });
  assert.equal(c.steps.filter(s => s.t === 'choices').length, 2);
  assert.equal(index.questTitle('SQ116'), 'Zlatá horečka');
});
