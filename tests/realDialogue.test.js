'use strict';
// Conversations of the real Archolos install when present (set COM_GAME_DIR to override the default path).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const scriptFile = require('../CoM_MOTD_Crowdin_PL_Injector/src/scriptFile.js');
const speakers = require('../CoM_MOTD_Crowdin_PL_Injector/src/speakers.js');
const dialogueIndex = require('../CoM_MOTD_Crowdin_PL_Injector/src/dialogueIndex.js');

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
