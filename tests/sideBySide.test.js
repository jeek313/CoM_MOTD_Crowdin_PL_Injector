'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const sideBySide = require('../CoM_MOTD_Crowdin_PL_Injector/src/sideBySide.js');

const KURT = { name: 'Kurt', instance: 'BAU_701_KURT', nameKey: 'NPCNAME_KURT' }, WOLF = { name: 'Vlk', instance: 'WOLF', nameKey: 'NAME_WOLFSON' };
const SPEAKERS = { DIA_KURT_A_01_01: KURT, DIA_KURT_A_01_02: KURT, DIA_WOLF_B_02_01: WOLF, DIA_KURT_LOST_01_01: KURT, DIA_KURT_BROKEN_01_01: KURT };
const VOICES = [1, 2, 14];
const row = (id, key) => ({ id: String(id), key, node: {}, source: { id } });
const ROWS = [row(1, 'DIA_KURT_A_01_01'), row(2, 'DIA_KURT_A_01_02'), row(3, 'DIA_WOLF_B_02_01'), row(4, 'SVM_COMMON_BYE'), row(5, 'DIA_KURT_LOST_01_01'), row(6, 'DIA_KURT_A_CHOICE'), row(7, 'DIA_KURT_BROKEN_01_01')];
const settle = async () => { for (let i = 0; i < 8; i++) await new Promise(r => setImmediate(r)); };

function setup({ rows = ROWS, isReady = true, lastVoice = null, answer = id => `pl ${id}` } = {}) {
  const calls = [], frames = [], pending = [], recordings = [], states = new Map(), progress = [], named = new Set();
  let handlers = null, voice = lastVoice, isHeld = false, drawn = null;
  const ui = {
    update: next => {
      for (const id of [...(drawn || new Map()).keys()]) if (!next || !next.some(r => r.id === id)) states.delete(id);
      drawn = next && new Map(next.map(r => [r.id, r]));
      return !!next;
    },
    setRow: (id, state) => { if (drawn && drawn.has(id)) states.set(id, state); },
    setProgress: (id, fraction) => progress.push([id, fraction]),
  };
  const listeners = [];
  const engine = {
    playing: false, position: 1, duration: 4,
    load(d) { this.loaded = d; this.playing = false; this.changed(); }, unload() { this.load(null); },
    play() { this.playing = true; this.changed(); }, pause() { if (this.playing) { this.playing = false; this.changed(); } },
    onChange: fn => listeners.push(fn), changed: () => listeners.forEach(fn => fn()),
  };
  const entriesOf = key => (!t.hasFiles ? [] : key === 'SVM_2_HEY' ? [{ voice: 2, name: 'SVM_2_HEY.WAV' }] : key === 'SVM_COMMON_BYE' ? VOICES.map(v => ({ voice: v, name: `SVM_${v}_BYE.WAV` })) : SPEAKERS[key] && !/LOST/.test(key) ? [{ voice: null, name: `${key}.WAV` }] : []);
  const t = { hasFiles: isReady };
  const controller = sideBySide.create({
    createUi: h => { handlers = h; return ui; },
    polishOf: id => { calls.push(['polish', id]); return isHeld ? new Promise((resolve, reject) => pending.push({ id, resolve, reject })) : (async () => answer(id))(); },
    names: { of: p => ({ en: `${p.name} (en)`, cs: p.name, pl: p.name }), load: async people => { const fresh = people.filter(p => !named.has(p)); fresh.forEach(p => named.add(p)); calls.push(['names', ...people.map(p => p.name)]); return fresh.length > 0; } },
    engine,
    resolve: entriesOf,
    isSpoken: key => t.hasFiles && (!!SPEAKERS[key] || key.startsWith('SVM_')),
    speakerOf: key => (t.hasFiles && SPEAKERS[key]) || null,
    voiceTitle: v => (v === 2 ? 'Actor: Kurt' : ''),
    loadAudio: (key, v) => { calls.push(['audio', key, v]); return isHeld ? new Promise(done => recordings.push(done)) : /BROKEN/.test(key) ? Promise.reject(new Error('bad data')) : Promise.resolve({ key, v }); },
    lastVoice: () => voice, saveVoice: v => { voice = v; calls.push(['save', v]); },
    termsIn: source => [{ text: `term ${source.id}`, uid: '1', attrs: [] }],
    onPlay: () => calls.push(['onPlay']),
    frame: fn => frames.push(fn),
  });
  const flush = async () => { for (let i = 0; i < 4; i++) { await settle(); frames.splice(0).forEach(fn => fn()); } };
  const see = async (...ids) => { ids.forEach(id => handlers.onSeen(String(id))); await flush(); };
  controller.setReady(isReady);
  controller.sync(rows);
  return Object.assign(t, {
    controller, engine, calls, handlers, pending, recordings, progress, flush, see,
    hold: () => { isHeld = true; }, state: id => states.get(String(id)), of: kind => calls.filter(c => c[0] === kind).map(c => c.slice(1)),
    press: async id => { handlers.onPlay(String(id)); await flush(); }, answers: fn => { answer = fn; },
  });
}

test('Polish is asked for rows that have been seen, once each, also after Crowdin draws them again', async () => {
  const t = setup();
  await t.flush();
  assert.deepEqual([t.of('polish'), t.state(1).polish], [[], undefined]);
  await t.see(1, 2);
  assert.deepEqual([t.of('polish'), t.state(1).polish, t.state(3).polish], [[['1'], ['2']], 'pl 1', undefined]);
  assert.deepEqual(t.state(1).terms, [{ text: 'term 1', uid: '1', attrs: [] }]);
  t.controller.sync(ROWS.map(r => ({ ...r, node: {} })));
  t.handlers.onHidden('1');
  await t.see(1);
  assert.deepEqual([t.of('polish').length, t.state(1).polish], [2, 'pl 1']);
});

test('four at a time; rows that have left the screen before their turn ask for nothing', async () => {
  const t = setup();
  t.hold();
  await t.see(1, 2, 3, 4, 5, 6);
  assert.deepEqual(t.of('polish').flat(), ['1', '2', '3', '4']);
  t.handlers.onHidden('5');
  t.pending[0].resolve('Tak.');
  await t.flush();
  assert.deepEqual([t.of('polish').flat(), t.state(1).polish], [['1', '2', '3', '4', '6'], 'Tak.']);
});

test('an answer that arrives after the rows were replaced goes only to a row with that string', async () => {
  const t = setup();
  t.hold();
  await t.see(1, 2);
  t.controller.sync([ROWS[1], row(99, 'DIA_KURT_A_01_01')]);
  t.pending.forEach(p => p.resolve(`pl ${p.id}`));
  await t.flush();
  assert.deepEqual([t.state(2).polish, t.state(99).polish, t.state(1)], ['pl 2', undefined, undefined]);
});

test('Polish that failed shows as unavailable; asked for again when the row comes back or the user goes on, not by itself', async () => {
  const t = setup({ answer: () => { throw new Error('500'); } });
  await t.see(1, 2);
  assert.deepEqual([t.state(1).polish, t.of('polish').length], [null, 2]);
  t.controller.sync(ROWS);
  await t.flush();
  assert.equal(t.of('polish').length, 2);
  t.answers(id => (id === '2' ? null : `pl ${id}`));
  t.handlers.onHidden('1');
  await t.see(1);
  assert.deepEqual([t.state(1).polish, t.state(2).polish, t.of('polish').length], ['pl 1', null, 3]);
  t.controller.retry();
  await t.flush();
  assert.equal(t.of('polish').length, 4);
  t.controller.retry(); // string 2 has none: that is an answer
  await t.flush();
  assert.deepEqual([t.state(2).polish, t.of('polish').length], [null, 4]);
});

test('play, pause, another row: one recording at a time, and the row that stops loses its line', async () => {
  const t = setup();
  assert.deepEqual([t.state(1).play, t.state(1).playTitle], ['ready', 'Play the Polish recording']);
  await t.press(1);
  assert.deepEqual([t.of('audio'), t.state(1).play, t.state(1).playTitle, t.engine.playing, t.of('onPlay').length], [[['DIA_KURT_A_01_01', null]], 'playing', 'Pause', true, 1]);
  assert.deepEqual(t.progress.at(-1), ['1', 0.25]);
  await t.press(1);
  assert.deepEqual([t.state(1).play, t.engine.playing, t.progress.at(-1)], ['ready', false, ['1', 0.25]]);
  await t.press(1);
  assert.deepEqual([t.of('audio').length, t.engine.playing], [1, true]); // goes on
  await t.press(2);
  assert.deepEqual([t.state(1).play, t.state(2).play, t.engine.loaded.key], ['ready', 'playing', 'DIA_KURT_A_01_02']);
  assert.deepEqual(t.progress.filter(p => p[0] === '1').at(-1), ['1', 0]);
  t.controller.pause();
  await t.flush();
  assert.equal(t.state(2).play, 'ready');
});

test('a line heard to its end loses its progress line', async () => {
  const t = setup();
  await t.press(1);
  Object.assign(t.engine, { playing: false, position: 0 }); // as playback does at the end
  t.engine.changed();
  await t.flush();
  assert.deepEqual([t.state(1).play, t.progress.at(-1)], ['ready', ['1', 0]]);
});

test('a recording still loading when its row goes away does not start; a playing one stops', async () => {
  const t = setup();
  t.hold();
  await t.press(1);
  t.controller.sync(ROWS.slice(1));
  t.recordings[0]({ key: 'x' });
  await t.flush();
  assert.deepEqual([t.engine.playing, t.engine.loaded || null], [false, null]);
  const u = setup();
  await u.press(1);
  u.controller.sync(ROWS.slice(1));
  assert.deepEqual([u.engine.playing, u.engine.loaded], [false, null]);
});

test('a recording that fails shows why under that row\'s Polish text, until something else is played', async () => {
  const t = setup();
  await t.press(7);
  assert.match(t.state(7).problem, /Couldn't play DIA_KURT_BROKEN_01_01: bad data/);
  assert.deepEqual([t.state(1).problem, t.state(7).play], [null, 'ready']);
  await t.press(1);
  assert.equal(t.state(7).problem, null);
});

test('a shared line: the last voice is offered, picking another plays and remembers it, and there are no names', async () => {
  const t = setup({ lastVoice: 14 });
  assert.deepEqual([t.state(4).names, t.state(4).voices], [null, { list: VOICES, current: 14, titles: { 1: '', 2: 'Actor: Kurt', 14: '' } }]);
  assert.equal(t.state(1).voices, null);
  await t.press(4);
  t.handlers.onVoice('4', 2);
  await t.flush();
  assert.deepEqual([t.of('audio'), t.of('save'), t.state(4).voices.current, t.state(4).play], [[['SVM_COMMON_BYE', 14], ['SVM_COMMON_BYE', 2]], [[2]], 2, 'playing']);
  t.handlers.onVoice('4', 2); // the one that is playing
  await t.flush();
  assert.deepEqual([t.of('audio').length, t.engine.playing], [2, true]);
});

test('one voice\'s own string: the play button says whose voice it is', () => {
  const t = setup({ rows: [row(8, 'SVM_2_HEY')] });
  assert.deepEqual([t.state(8).play, t.state(8).playTitle, t.state(8).names, t.state(8).voices], ['ready', 'Play the Polish recording · Voice 2 · Actor: Kurt', null, null]);
});

test('names above the texts; "No recording" for a spoken line without one; no button for the rest', async () => {
  const t = setup();
  assert.deepEqual(t.state(1).names, { en: 'Kurt (en)', cs: 'Kurt', pl: 'Kurt' });
  assert.deepEqual([t.state(5).play, t.state(5).playTitle, t.state(5).names.cs], ['disabled', 'No recording', 'Kurt']);
  assert.deepEqual([t.state(6).play, t.state(6).names], ['none', null]);
  await t.press(5);
  assert.deepEqual(t.of('audio'), []);
});

test('before setup: Polish works, spoken-looking keys have a greyed button; then everything', async () => {
  const t = setup({ isReady: false });
  await t.see(1);
  assert.deepEqual([t.state(1).polish, t.state(1).play, t.state(1).playTitle], ['pl 1', 'disabled', 'Complete the setup first: select a line to see how']);
  assert.deepEqual([t.state(4).play, t.state(6).play, t.state(1).names], ['disabled', 'none', null]);
  t.hasFiles = true;
  t.controller.setReady(true);
  await t.flush();
  assert.deepEqual([t.state(1).play, t.state(1).names.cs, t.of('names')], ['ready', 'Kurt', [['Kurt']]]);
});

test('names are loaded for the speakers of rows on screen only', async () => {
  const t = setup();
  await t.flush();
  assert.deepEqual(t.of('names'), []);
  await t.see(3, 4, 6);
  assert.deepEqual(t.of('names'), [['Vlk']]);
});

test('sync(null) stops playing and is no longer active', async () => {
  const t = setup();
  assert.equal(t.controller.active, true);
  await t.see(1);
  await t.press(1);
  t.controller.sync(null);
  assert.deepEqual([t.controller.active, t.engine.playing, t.engine.loaded], [false, false, null]);
  t.controller.retry();
  t.controller.setReady(true);
  await t.flush();
  assert.equal(t.of('polish').length, 1);
});
