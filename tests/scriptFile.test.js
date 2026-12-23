'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildScenario, encode1250 } = require('./helpers/makeDat.js');
const { makeVdf } = require('./helpers/makeVdf.js');
const scriptFile = require('../CoM_MOTD_Crowdin_PL_Injector/src/scriptFile.js');

const bytes = buildScenario().builder.build();
const parse = () => scriptFile.parse(bytes.buffer, 'windows-1250');

test('names, values and lookup', () => {
  const s = parse();
  const hero = s.indexOf('PC_HERO');
  assert.equal(s.name(hero), 'PC_HERO');
  assert.equal(s.indexOf('NO_SUCH_NAME'), -1);
  assert.deepEqual(s.value(s.indexOf('VOICE_CEZARY_ZAK')), [18]);
  assert.equal(s.value(hero), null);
  assert.equal(s.isNamed(hero), true);
  assert.deepEqual(Array.from({ length: s.count }, (_, i) => i).filter(i => !s.isNamed(i) && s.type(i) !== scriptFile.T.STRING), []);
  assert.ok(Array.from({ length: s.count }, (_, i) => i).some(i => !s.isNamed(i)));
  assert.ok(Array.from({ length: s.count }, (_, i) => s.value(i)).some(v => v && v[0] === 'Měšťan'));
});

test('types, flags and parents', () => {
  const s = parse(), { T, F } = scriptFile;
  const albyn = s.indexOf('NONE_2_ALBYN');
  assert.equal(s.type(albyn), T.INSTANCE);
  assert.ok(s.flags(albyn) & F.CONST);
  assert.equal(s.name(s.parent(albyn)), 'NPC_DEFAULT');
  assert.equal(s.isInstance(albyn), true);
  assert.equal(s.isInstance(s.indexOf('SELF')), false); // a variable, not a character
  assert.equal(s.isFunction(s.indexOf('AI_OUTPUT')), false); // the engine's own function
});

test('functions: address, lookup by address, end of the body', () => {
  const s = parse(), fn = s.indexOf('B_FREDRIK_HELPER');
  assert.equal(s.isFunction(fn), true);
  assert.equal(s.functionAt(s.address(fn)), fn);
  assert.equal(s.functionAt(s.address(fn) + 1), -1);
  assert.equal(s.address(s.indexOf('PC_HERO')) >= 0, true);
  assert.equal(s.address(s.indexOf('VOICE_CEZARY_ZAK')), -1);
  const ops = [];
  s.walk(s.address(fn), s.endOf(s.address(fn)), op => ops.push(op));
  assert.equal(ops.at(-1), scriptFile.OP.RSR);
});

test('walk gives each instruction\'s argument and position', () => {
  const s = parse(), { OP } = scriptFile, start = s.address(s.indexOf('B_FREDRIK_HELPER'));
  const seen = [];
  s.walk(start, s.endOf(start), (op, arg, index, at) => seen.push([op, arg, at - start]));
  assert.deepEqual(seen.map(x => x[0]), [OP.PUSHVI, OP.PUSHVI, OP.PUSHV, OP.BE, OP.RSR]);
  assert.deepEqual(seen.map(x => x[2]), [0, 5, 10, 15, 20]);
  assert.equal(seen[3][1], s.indexOf('AI_OUTPUT'));
});

test('a truncated file is an error, not a crash later', () => {
  for (const size of [0, 3, 200, bytes.length - 40]) {
    assert.throws(() => scriptFile.parse(bytes.slice(0, size).buffer), /Not a compiled script file/, `${size} bytes`);
  }
});

// The subtitle file: for each line an object header, a few typed values, the subtitle and the sound's name.
function makeOu(entries) {
  const out = [];
  const text = t => { const b = encode1250(t); out.push(1, b.length & 0xff, b.length >> 8, ...b); };
  for (const [subtitle, name] of entries) {
    text('[% zCEventMessage 0 17]');
    out.push(5, 0, 0);          // a 16-bit number
    out.push(2, 1, 0, 0, 0);    // a 32-bit number
    text(subtitle);
    text(name);
    out.push(6, 9, 9, 9, 9);
    text('[]');
  }
  return Uint8Array.from(out);
}

test('subtitles: the text and the line name of each entry', async () => {
  const m = await scriptFile.parseSubtitles(makeOu([
    ['Říkám ti to.', 'DIA_X_15_01.WAV'],
    ['Věc [vážná] zCEventMessage', 'Dia_Y_03_02.wav'],
  ]).buffer, 'windows-1250');
  assert.equal(m.size, 2);
  assert.equal(m.get('DIA_X_15_01'), 'Říkám ti to.');
  assert.equal(m.get('DIA_Y_03_02'), 'Věc [vážná] zCEventMessage');
});

test('subtitles: a file cut off in the middle keeps what came before', async () => {
  const whole = makeOu([['Jedna.', 'DIA_X_15_01.WAV'], ['Druhá.', 'DIA_X_15_02.WAV']]);
  const m = await scriptFile.parseSubtitles(whole.slice(0, whole.length - 25).buffer, 'windows-1250');
  assert.equal(m.get('DIA_X_15_01'), 'Jedna.');
  assert.equal((await scriptFile.parseSubtitles(new ArrayBuffer(0))).size, 0);
});

test('subtitles: reading a long file gives the page a turn now and then', async () => {
  let t = 0, turns = 0;
  const entries = Array.from({ length: 40 }, (_, i) => [`Věta ${i}.`, `DIA_X_15_${10 + i}.WAV`]);
  const m = await scriptFile.parseSubtitles(makeOu(entries).buffer, 'windows-1250', { sliceMs: 10, now: () => t++, yieldFn: async () => { turns++; } });
  assert.equal(m.size, 40);
  assert.ok(turns >= 3, `${turns} turns`);
});

test('scriptArchives picks the KM_Scripts archives, language-specific ones first', () => {
  const blob = new Blob([]);
  const found = scriptFile.scriptArchives(new Map([['km_scripts.mod', blob], ['km_speech1pl.mod', blob], ['km_scriptscs.mod', blob]]));
  assert.deepEqual(found.map(a => a.name), ['km_scriptscs.mod', 'km_scripts.mod']);
});

test('encodingFor follows the script language', () => {
  assert.equal(scriptFile.encodingFor('km_scriptscs.mod'), 'windows-1250');
  assert.equal(scriptFile.encodingFor('KM_ScriptsPL.mod'), 'windows-1250');
  assert.equal(scriptFile.encodingFor('km_scriptsru.mod'), 'windows-1251');
  assert.equal(scriptFile.encodingFor('km_scriptsen.mod'), 'windows-1252');
});

test('load finds GOTHIC.DAT in the first archive that has it, with its subtitles', async () => {
  const noDat = new Blob([makeVdf([{ name: 'FIGHT.DAT', data: new Uint8Array([1]) }])]);
  const datOnly = new Blob([makeVdf([{ name: 'GOTHIC.DAT', data: bytes }])]);
  const both = new Blob([makeVdf([{ name: 'GOTHIC.DAT', data: bytes }, { name: 'OU.BIN', data: makeOu([['Říkám.', 'DIA_X_15_01.WAV']]) }])]);
  const found = await scriptFile.load([{ name: 'km_scripts.mod', blob: noDat }, { name: 'km_scriptscs.mod', blob: both }]);
  assert.ok(found.script.indexOf('PC_HERO') >= 0);
  assert.equal((await found.subtitles()).get('DIA_X_15_01'), 'Říkám.');
  const without = await scriptFile.load([{ name: 'km_scriptscs.mod', blob: datOnly }]);
  assert.equal(await without.subtitles(), null);
  assert.equal(await scriptFile.load([{ name: 'km_scripts.mod', blob: noDat }]), null);
  assert.equal(await scriptFile.load([]), null);
});

test('lookup: names that share a beginning, a repeated name (the first counts), a name with Czech letters', () => {
  const { createDatBuilder } = require('./helpers/makeDat.js');
  const b = createDatBuilder(), t = b.T;
  const names = Array.from({ length: 300 }, (_, i) => `NAME_${i}`);
  const at = names.map(name => b.sym({ name, type: t.INT, value: [0] }));
  const first = b.sym({ name: 'TWICE', type: t.INT, value: [1] });
  b.sym({ name: 'TWICE', type: t.INT, value: [2] });
  const czech = b.sym({ name: 'M\xeccto', type: t.INT, value: [3] });
  const s = scriptFile.parse(b.build().buffer, 'windows-1250');
  assert.deepEqual(names.map(n => s.indexOf(n)), at);
  assert.equal(s.indexOf('TWICE'), first);
  assert.equal(s.indexOf('Měcto'), czech);
  assert.equal(s.indexOf('NAME_'), -1);
  assert.equal(s.indexOf(''), -1);
});
