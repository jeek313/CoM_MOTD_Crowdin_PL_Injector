'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const dialogue = require('../CoM_MOTD_Crowdin_PL_Injector/src/dialogue.js');

const KURT = { name: 'Kurt', instance: 'BAU_701_KURT', isHero: false }, MARVIN = { name: 'Marvin', instance: 'PC_HERO', isHero: true };
const line = (key, who = KURT, voice = 1) => ({ t: 'line', key, who, voice });
const place = name => ({ id: name, kind: 'topic', fn: 1, name });
const links = (text, ...names) => ({ names, sameAsLine: null, text });

/** Kurt's topic: a line, then two answers with a line each. */
const TOPIC = {
  place: place('DIA_KURT_A'), npc: KURT, npcStarts: true, topic: null,
  steps: [line('DIA_KURT_A_01_01'), {
    t: 'choices', id: 'm0', options: [
      { id: 'm0.0', links: links('Ano.', 'DIA_KURT_A_YES_CHOICE'), when: null, steps: [line('DIA_KURT_A_YES_15_01', MARVIN, 15), line('DIA_KURT_A_YES_01_02')] },
      { id: 'm0.1', links: links('Teď ne.', 'DIA_KURT_A_NO_CHOICE'), when: null, steps: [line('DIA_KURT_A_NO_15_01', MARVIN, 15)] },
    ],
  }, line('DIA_KURT_A_01_09')],
};
const other = (name, ...keys) => ({ place: place(name), npc: KURT, npcStarts: true, topic: null, steps: keys.map(k => line(k)) });
const SHARED = Array.from({ length: 6 }, (_, i) => other(`DIA_SHOP_${i + 1}`, `DIA_SHOP_${i + 1}_01_01`, 'DIA_SHARED_01_01', 'DIA_SHARED_01_02'));

/** @param rows  lists of conversations that follow each other */
function fakeIndex(conversations = [TOPIC, ...SHARED, other('DIA_KURT_B', 'DIA_KURT_B_01_01')], rows = []) {
  const linesOf = steps => steps.flatMap(s => (s.t === 'line' ? [s.key] : s.options.flatMap(o => [...o.links.names, ...linesOf(o.steps)])));
  const places = key => conversations.filter(c => linesOf(c.steps).includes(key.toUpperCase())).map(c => c.place);
  return {
    status: key => (places(key).length ? 'conversation' : /_CHOICE$/i.test(key) ? 'unplaced' : 'other'),
    places,
    conversation: p => conversations.find(c => c.place.id === p.id),
    placeByText: text => (text === 'Teď ne.' ? [TOPIC.place] : []),
    questTitle: () => null,
    siblings: p => {
      const row = rows.find(r => r.some(c => c.place.id === p.id)) || [], at = row.findIndex(c => c.place.id === p.id);
      const placeAt = i => (row[i] ? row[i].place : null);
      return row.length > 1 ? { previous: placeAt(at - 1), next: placeAt(at + 1) } : null;
    },
  };
}

const settle = async () => { for (let i = 0; i < 12; i++) await new Promise(r => setImmediate(r)); };

function setup({ index = fakeIndex(), isVisible = true, missing = [], texts = {}, loadNames = async () => false, czech = async () => {}, polish = async id => `pl ${id}` } = {}) {
  const known = new Map(), calls = [], renders = [], pending = [], frames = [], timers = [];
  let handlers = null, isManual = false, onFail = null;
  const idOf = key => `id:${key}`;
  const stringOf = key => ({ id: idOf(key), key, fileId: 'f1', en: `en ${key}`, cs: `cs ${key}`, status: 'approved', ...texts[key] });
  const everyKey = ['DIA_KURT_A_01_01', 'DIA_KURT_A_YES_CHOICE', 'DIA_KURT_A_YES_15_01', 'DIA_KURT_A_YES_01_02', 'DIA_KURT_A_NO_CHOICE', 'DIA_KURT_A_NO_15_01', 'DIA_KURT_A_01_09', 'DIA_KURT_B_01_01',
    'DIA_SHARED_01_01', 'DIA_SHARED_01_02', 'SVM_COMMON_BYE', ...SHARED.map((_, i) => `DIA_SHOP_${i + 1}_01_01`), 'DIA_LATER_CHOICE', 'DIA_KURT_C_DESCRIPTION', 'DIA_KURT_C_15_01', 'DIA_KURT_D_01_02'].filter(k => !missing.includes(k));
  const wait = (list, value) => new Promise((resolve, reject) => { const settleIt = { resolve: () => resolve(value && value()), reject }; if (isManual) list.push(settleIt); else settleIt.resolve(); });
  const strings = {
    load: (prefixes, { force = false } = {}) => {
      calls.push(['load', ...prefixes, ...(force ? ['again'] : [])]);
      return wait(pending, () => { for (const k of everyKey) if (prefixes.some(p => (p[0] === '$' ? k.includes(p.slice(1)) : k.startsWith(p.toUpperCase())))) known.set(k, stringOf(k)); });
    },
    refresh: async id => { calls.push(['refresh', id]); },
    findCzech: async text => { calls.push(['findCzech', text]); await czech(); return known.size ? [{ ...stringOf('DIA_ELSEWHERE_CHOICE'), cs: text }] : []; },
    polishOf: async id => { calls.push(['polish', id]); return polish(id); },
    get: key => known.get(key.toUpperCase()) || null,
    cancel: () => calls.push(['cancel']),
    getLine: line => known.get((line.shared ? `SVM_COMMON_${line.shared}` : line.key).toUpperCase()) || null,
    byId: id => [...known.values()].find(s => s.id === id) || null,
  };
  const ui = { render: (view, state) => renders.push({ view, state }), setProgress: f => calls.push(['progress', f]), focusBox: () => { calls.push(['focusBox']); return true; }, box: 'the box' };
  const crowdin = { id: null, isEditable: true, texts: {}, presses: [], reads: 0, listeners: [], isMovingOn: true, hold: null }; // Crowdin's own box; `id`: the string that is open
  const box = {
    read: id => { crowdin.reads++; return id === crowdin.id ? { text: crowdin.texts[id] ?? stringOf(id.slice(3)).cs, isEditable: crowdin.isEditable } : null; },
    write: (id, text) => { if (id !== crowdin.id) return false; crowdin.texts[id] = text; return true; },
    save: id => { crowdin.presses.push([id, crowdin.texts[id]]); return 'pressed'; },
    onSaved: fn => { crowdin.listeners.push(fn); },
    movesOn: async () => crowdin.isMovingOn,
    holdFocus: (node, onTaken) => { crowdin.hold = { node, isHeld: true, take() { this.isHeld = false; onTaken(); } }; const { hold } = crowdin; return { release: () => { hold.isHeld = false; } }; },
  };
  const listeners = [];
  const engine = {
    playing: false, position: 1, duration: 4, loaded: null,
    load(d) { this.loaded = d; this.playing = false; this.changed(); }, unload() { this.load(null); },
    play() { this.playing = true; this.changed(); }, pause() { if (this.playing) { this.playing = false; this.changed(); } },
    onChange: fn => listeners.push(fn), changed: () => listeners.forEach(fn => fn()),
  };
  const jumps = [];
  const names = {
    of: person => ({ en: `${person.name} (en)`, cs: person.name, pl: person.name }),
    load: people => { calls.push(['names', ...new Set(people.filter(Boolean).map(p => p.name))]); return loadNames(); },
  };
  const section = dialogue.create({
    names,
    createUi: h => { handlers = h; return ui; },
    createJump: fail => { onFail = fail; return (string, how = {}) => new Promise(done => jumps.push({ string, how, done })); },
    strings, engine, box,
    hasRecording: () => true,
    loadAudio: async (key, voice) => { calls.push(['audio', key, voice]); if (key === 'DIA_KURT_A_01_09') throw new Error('broken'); return { key }; },
    onPlay: () => calls.push(['onPlay']),
    onAction: id => calls.push(['action', id]),
    frame: fn => frames.push(fn),
    wait: ms => new Promise(done => timers.push({ ms, done })),
  });
  section.setIndex(index);
  const flush = async () => { for (let i = 0; i < 4; i++) { frames.splice(0).forEach(fn => fn()); await settle(); } };
  const select = async key => { crowdin.id = idOf(key); section.setString({ key, stringId: idOf(key) }); await flush(); };
  if (isVisible) handlers.onVisible(true);
  return {
    section, crowdin, handlers, calls, renders, pending, engine, jumps, select, flush, known, idOf,
    /** Lets time pass: all waits end, or those of at most `most` milliseconds. */
    timers: async (most = Infinity) => { const due = timers.filter(w => w.ms <= most); for (const w of due) { timers.splice(timers.indexOf(w), 1); w.done(); } await flush(); },
    manual: () => { isManual = true; }, fail: url => onFail(url),
    last: () => renders.at(-1), rows: () => renders.at(-1).view.rows, row: key => renders.at(-1).view.rows.find(r => r.key === key),
    report: async id => { crowdin.listeners.forEach(fn => fn(id)); await flush(); },
    focused: () => calls.filter(c => c[0] === 'focusBox').length,
    requests: () => calls.filter(c => ['load', 'refresh', 'findCzech', 'polish'].includes(c[0])),
    named: () => calls.filter(c => c[0] === 'names').map(c => c.slice(1)),
  };
}

test('nothing is requested while the section is closed; opening it loads', async () => {
  const t = setup({ isVisible: false });
  await t.select('DIA_KURT_A_01_01');
  await t.select('DIA_KURT_B_01_01');
  await t.timers();
  assert.deepEqual([t.requests(), t.renders], [[], []]);
  t.handlers.onVisible(true);
  await t.flush();
  assert.deepEqual(t.requests(), [['load', 'DIA_KURT_B', 'again']]);
  assert.equal(t.row('DIA_KURT_B_01_01').cs, 'cs DIA_KURT_B_01_01');
});

test('names are loaded for everyone in the conversation, and drawn when they arrive', async () => {
  let arrive = null;
  const t = setup({ loadNames: () => new Promise(done => { arrive = done; }) });
  await t.select('DIA_KURT_A_01_01');
  assert.deepEqual(t.named(), [['Kurt', 'Marvin']]);
  assert.equal(t.row('DIA_KURT_A_01_01').who.en, 'Kurt (en)');
  const drawn = t.renders.length, first = arrive;
  first(true);
  await t.flush();
  assert.equal(t.renders.length, drawn + 1);
  await t.select('DIA_KURT_A_01_09');
  arrive(false); // nothing new: nothing to draw
  const before = t.renders.length;
  await t.flush();
  assert.equal(t.renders.length, before);
});

test('names that arrive for a conversation no longer shown draw nothing', async () => {
  const arrive = [];
  const t = setup({ loadNames: () => new Promise(done => { arrive.push(done); }) });
  await t.select('DIA_KURT_A_01_01');
  await t.select('DIA_KURT_B_01_01');
  const drawn = t.renders.length;
  arrive[0](true);
  await t.flush();
  assert.equal(t.renders.length, drawn);
  arrive[1](true);
  await t.flush();
  assert.equal(t.renders.length, drawn + 1);
});

test('no names are requested while the section is closed', async () => {
  const t = setup({ isVisible: false });
  await t.select('DIA_KURT_A_01_01');
  assert.deepEqual(t.named(), []);
});

test('structure and speakers show before the texts', async () => {
  const t = setup();
  t.manual();
  await t.select('DIA_KURT_A_01_01');
  const first = t.row('DIA_KURT_A_01_01');
  assert.deepEqual([first.who.cs, first.loading, first.selected, first.cs], ['Kurt', true, true, '']);
  t.pending.forEach(p => p.resolve());
  await t.flush();
  assert.deepEqual([t.row('DIA_KURT_A_01_01').cs, t.row('DIA_KURT_A_01_01').loading], ['cs DIA_KURT_A_01_01', false]);
});

test('a late answer for the previous string draws nothing', async () => {
  const t = setup();
  t.manual();
  await t.select('DIA_KURT_A_01_01');
  const late = t.pending.splice(0);
  await t.select('DIA_KURT_B_01_01');
  const drawn = t.renders.length;
  late.forEach(p => p.resolve());
  await t.flush();
  assert.equal(t.renders.length, drawn);
  assert.equal(t.last().view.id, 'DIA_KURT_B');
});

test('the texts fail: the structure stays, "Couldn\'t load the texts", and "Try again" loads', async () => {
  const t = setup();
  t.manual();
  await t.select('DIA_KURT_A_01_01');
  t.pending.splice(0).forEach(p => p.reject(new Error('500')));
  await t.flush();
  assert.match(t.last().state.notice.message, /Couldn't load the texts/);
  assert.equal(t.row('DIA_KURT_A_01_01').loading, true); // not "not found in Crowdin"
  const [retry] = t.last().state.notice.actions;
  t.handlers.onAction(retry.id);
  t.pending.splice(0).forEach(p => p.resolve());
  await t.flush();
  assert.equal(t.last().state.notice, null);
  assert.equal(t.row('DIA_KURT_A_01_01').cs, 'cs DIA_KURT_A_01_01');
  assert.equal(t.calls.some(c => c[0] === 'action'), false);
});

test('moving to another line of the open conversation keeps it, and its opened branches', async () => {
  const t = setup();
  await t.select('DIA_KURT_A_YES_15_01'); // opens its own branch
  t.handlers.onToggle('m0.1');
  await t.select('DIA_KURT_A_01_01');
  assert.deepEqual(t.rows().filter(r => r.kind === 'choice').map(r => r.open), [true, true]);
  t.handlers.onToggleAll('m0', false);
  assert.deepEqual(t.rows().filter(r => r.kind === 'choice').map(r => r.open), [false, false]);
  await t.select('DIA_KURT_A_NO_15_01'); // a closed branch opens for the line in it
  assert.deepEqual(t.rows().filter(r => r.kind === 'choice').map(r => r.open), [false, true]);
  await t.select('DIA_KURT_B_01_01');
  await t.select('DIA_KURT_A_01_01');
  assert.deepEqual(t.rows().filter(r => r.kind === 'choice').map(r => r.open), [false, false]);
});

test('the string just left is requested again, once Crowdin has had time to save it', async () => {
  const t = setup();
  await t.select('DIA_KURT_A_01_01');
  await t.select('DIA_KURT_A_01_09');
  assert.deepEqual(t.calls.filter(c => c[0] === 'refresh'), []);
  await t.timers();
  assert.deepEqual(t.calls.filter(c => c[0] === 'refresh'), [['refresh', 'id:DIA_KURT_A_01_01']]);
});

/** What is shown at the title: 'translated% · approved%', or undefined, or null. */
const pair = progress => progress && `${progress.translated}% · ${progress.approved}%`;

test('percentages count every string once: closed branches, opening words, a choice that is also said', async () => {
  const texts = { DIA_KURT_A_NO_15_01: { status: 'translated', en: 'one two three four' }, DIA_KURT_A_01_09: { status: 'untranslated' } };
  const t = setup({ texts });
  await t.select('DIA_KURT_A_01_01');
  assert.equal(t.row('DIA_KURT_A_NO_15_01'), undefined); // in a closed branch
  assert.deepEqual(t.last().state.progress, { words: 16, translatedWords: 14, approvedWords: 10, translated: 87, approved: 62 });
  const said = { ...other('DIA_KURT_B', 'DIA_KURT_B_01_01'), topic: { names: ['DIA_KURT_B_DESCRIPTION'], sameAsLine: 'DIA_KURT_B_01_01', text: 'Ahoj' } };
  const once = setup({ index: fakeIndex([said]) });
  await once.select('DIA_KURT_B_01_01');
  assert.equal(once.last().state.progress.words, 2);
});

test('no percentages until everything is there, also the choices found by their words', async () => {
  let found = null;
  const t = setup({ missing: ['DIA_KURT_A_NO_CHOICE'], czech: () => new Promise(done => { found = done; }) });
  t.manual();
  await t.select('DIA_KURT_A_01_01');
  assert.deepEqual(['progress' in t.last().state, t.last().state.progress], [true, undefined]);
  t.pending.splice(0).forEach(p => p.resolve());
  await t.flush();
  assert.equal(t.row('DIA_KURT_A_01_01').loading, false);
  assert.equal(t.last().state.progress, undefined);
  found();
  await t.flush();
  assert.equal(t.last().state.progress.words, 14);
  const before = t.renders.length;
  await t.select('DIA_KURT_A_01_09'); // the same conversation: they stay
  assert.ok(t.renders.length > before && t.renders.slice(before).every(r => r.state.progress));
});

test('percentages are left out when a request fails, and there after "Try again"', async () => {
  const t = setup();
  t.manual();
  await t.select('DIA_KURT_A_01_01');
  t.pending.splice(0).forEach(p => p.reject(new Error('500')));
  await t.flush();
  assert.equal(t.last().state.progress, null);
  t.handlers.onAction(t.last().state.notice.actions[0].id);
  assert.equal(t.last().state.progress, undefined);
  t.pending.splice(0).forEach(p => p.resolve());
  await t.flush();
  assert.equal(pair(t.last().state.progress), '100% · 100%');
});

test('percentages are left out when a choice can\'t be looked up by its words', async () => {
  const t = setup({ missing: ['DIA_KURT_A_NO_CHOICE'], czech: async () => { throw new Error('500'); } });
  await t.select('DIA_KURT_A_01_01');
  assert.deepEqual([t.last().state.progress, t.last().state.notice], [null, null]);
});

test('percentages follow the string just left, as the marks do', async () => {
  const t = setup();
  await t.select('DIA_KURT_A_01_01');
  await t.select('DIA_KURT_A_01_09');
  assert.equal(pair(t.last().state.progress), '100% · 100%');
  t.known.set('DIA_KURT_A_01_01', { ...t.known.get('DIA_KURT_A_01_01'), status: 'translated' });
  await t.timers();
  assert.equal(pair(t.last().state.progress), '100% · 85%');
});

// ---- The character's previous and next conversation ----

const BYE = { t: 'line', key: 'SVM_1_BYE', shared: 'BYE', voice: 1, sameWords: [1], who: KURT };
const B = other('DIA_KURT_B', 'DIA_KURT_B_01_01');
const C = { ...other('DIA_KURT_C', 'DIA_KURT_C_15_01'), npcStarts: false, topic: links('Co je nového?', 'DIA_KURT_C_DESCRIPTION') };
const D = { ...other('DIA_KURT_D'), steps: [BYE, line('DIA_KURT_D_01_02')] };
const E = { ...other('DIA_KURT_E'), steps: [BYE] };
const inARow = (...row) => fakeIndex([...new Set([TOPIC, ...SHARED, B, ...row])], [row]);
const SVM = { SVM_COMMON_BYE: { fileId: 'svm' } };

test('a neighbour shows its opening words, or its first spoken line', async () => {
  const t = setup({ index: inARow(TOPIC, B, C) });
  t.manual();
  const words = () => { const { previous, next } = t.last().state.neighbours; return [previous && previous.text, next && next.text]; };
  await t.select('DIA_KURT_B_01_01');
  assert.deepEqual(words(), [null, 'Co je nového?']); // the game's words, until Crowdin's are there
  while (t.pending.length) { t.pending.splice(0).forEach(p => p.resolve()); await t.flush(); }
  assert.deepEqual(words(), ['cs DIA_KURT_A_01_01', 'cs DIA_KURT_C_DESCRIPTION']);
  assert.deepEqual([pair(t.last().state.neighbours.previous.progress), pair(t.last().state.neighbours.next.progress)], ['100% · 100%', '100% · 100%']);
  await t.select('DIA_KURT_A_01_01');
  assert.equal(t.last().state.neighbours.previous, null);

  const untranslated = setup({ index: inARow(B, C), texts: { DIA_KURT_C_DESCRIPTION: { cs: '', status: 'untranslated' } } });
  await untranslated.select('DIA_KURT_B_01_01');
  assert.equal(untranslated.last().state.neighbours.next.text, 'Co je nového?');
  const alone = setup();
  await alone.select('DIA_KURT_B_01_01');
  assert.equal(alone.last().state.neighbours, null);
});

test('neighbours load after the conversation itself, and a failure only leaves out their percentages', async () => {
  const t = setup({ index: inARow(TOPIC, B, C) });
  const loads = () => t.requests().filter(c => c[0] === 'load').map(c => c[1]);
  const progress = () => { const { previous, next } = t.last().state.neighbours; return [previous.progress, next.progress]; };
  t.manual();
  await t.select('DIA_KURT_B_01_01');
  assert.deepEqual(loads(), ['DIA_KURT_B']);
  t.pending.splice(0).forEach(p => p.resolve());
  await t.flush();
  assert.deepEqual(loads(), ['DIA_KURT_B', 'DIA_KURT_A', 'DIA_KURT_C']);
  assert.deepEqual(progress(), [undefined, undefined]);
  const [first, second] = t.pending.splice(0);
  first.reject(new Error('500'));
  second.resolve();
  await t.flush();
  assert.equal(progress()[0], null);
  assert.equal(pair(progress()[1]), '100% · 100%');
  assert.equal(t.last().state.notice, null);
});

test('the conversation fails: its neighbours aren\'t asked for, and have no percentages', async () => {
  const t = setup({ index: inARow(B, C) }), warn = console.warn;
  t.manual();
  console.warn = () => {};
  await t.select('DIA_KURT_B_01_01');
  t.pending.splice(0).forEach(p => p.reject(new Error('500')));
  await t.flush();
  console.warn = warn;
  assert.deepEqual([t.requests().length, t.last().state.neighbours.next.progress], [1, null]);
  t.handlers.onAction(t.last().state.notice.actions[0].id);
  while (t.pending.length) { t.pending.splice(0).forEach(p => p.resolve()); await t.flush(); }
  assert.equal(pair(t.last().state.neighbours.next.progress), '100% · 100%');
});

test('Next shows that conversation and opens its first line in Crowdin', async () => {
  const t = setup({ index: inARow(TOPIC, B, C) });
  await t.select('DIA_KURT_B_01_01');
  t.handlers.onNeighbour(1);
  assert.equal(t.last().view.id, 'DIA_KURT_C'); // at once
  await t.flush();
  assert.deepEqual(t.jumps.map(j => j.string.key), ['DIA_KURT_C_DESCRIPTION']);
  assert.equal(t.last().state.openingId, 'id:DIA_KURT_C_DESCRIPTION');
  t.jumps[0].done('row');
  await t.select('DIA_KURT_C_DESCRIPTION');
  assert.deepEqual([t.last().view.id, t.last().state.openingId, t.last().state.neighbours.next], ['DIA_KURT_C', null, null]);
  t.handlers.onNeighbour(1); // there is none
  t.handlers.onNeighbour(-1);
  await t.flush();
  assert.deepEqual([t.last().view.id, t.jumps.at(-1).string.key], ['DIA_KURT_B', 'DIA_KURT_B_01_01']);
});

test('the first line is not one that many characters share, unless there is nothing else', async () => {
  for (const [next, key] of [[D, 'DIA_KURT_D_01_02'], [E, 'SVM_COMMON_BYE']]) {
    const t = setup({ index: inARow(B, next), texts: SVM });
    await t.select('DIA_KURT_B_01_01');
    t.handlers.onNeighbour(1);
    await t.flush();
    assert.deepEqual(t.jumps.map(j => j.string.key), [key]);
  }
});

test('Next twice quickly: two further, and only the last one\'s line is opened', async () => {
  const t = setup({ index: inARow(TOPIC, B, C) });
  t.manual();
  await t.select('DIA_KURT_A_01_01');
  t.handlers.onNeighbour(1);
  t.handlers.onNeighbour(1);
  assert.equal(t.last().view.id, 'DIA_KURT_C');
  while (t.pending.length) { t.pending.splice(0).forEach(p => p.resolve()); await t.flush(); }
  assert.deepEqual([t.last().view.id, ...t.jumps.map(j => j.string.key)], ['DIA_KURT_C', 'DIA_KURT_C_DESCRIPTION']);
});

test('Next again while the last line is being opened: that line doesn\'t bring its conversation back', async () => {
  const t = setup({ index: inARow(TOPIC, B, C), texts: { DIA_KURT_C_DESCRIPTION: { fileId: 'f2' }, DIA_KURT_C_15_01: { fileId: 'f2' } } });
  t.manual();
  const load = async () => { while (t.pending.length) { t.pending.splice(0).forEach(p => p.resolve()); await t.flush(); } };
  await t.select('DIA_KURT_A_01_01');
  t.pending.splice(0).forEach(p => p.resolve());
  await t.flush();
  t.handlers.onNeighbour(1);
  await load();
  assert.equal(t.jumps.length, 1);
  t.handlers.onNeighbour(1);
  await t.select('DIA_KURT_B_01_01'); // arrives after all
  assert.equal(t.last().view.id, 'DIA_KURT_C');
  await load();
  assert.deepEqual(t.jumps.map(j => j.string.key), ['DIA_KURT_B_01_01', 'DIA_KURT_C_DESCRIPTION']);
  t.jumps[0].done('superseded');
  t.jumps[1].done('page');
  await t.select('DIA_KURT_C_DESCRIPTION');
  await t.timers();
  assert.deepEqual([t.last().view.id, t.last().state.openingId], ['DIA_KURT_C', null]);
});

test('the user picks a string while the next conversation loads: the section follows, and nothing is opened', async () => {
  const t = setup({ index: inARow(B, C) });
  t.manual();
  await t.select('DIA_KURT_B_01_01');
  t.handlers.onNeighbour(1);
  await t.select('DIA_KURT_A_01_01');
  while (t.pending.length) { t.pending.splice(0).forEach(p => p.resolve()); await t.flush(); }
  assert.deepEqual([t.last().view.id, t.jumps.length], ['DIA_KURT_A', 0]);
});

test('the first line can\'t be opened: the conversation stays, with the message', async () => {
  const t = setup({ index: inARow(B, C) });
  await t.select('DIA_KURT_B_01_01');
  t.handlers.onNeighbour(1);
  await t.flush();
  await t.select('DIA_SHOP_1_01_01'); // the first string of the file that was opened
  t.fail('https://crowdin.com/x#1');
  t.jumps[0].done('failed');
  await t.flush();
  assert.equal(t.last().view.id, 'DIA_KURT_C');
  assert.match(JSON.stringify(t.last().state.notice), /Couldn't open this line/);
  await t.select('DIA_SHOP_2_01_01');
  assert.deepEqual([t.last().view.id, t.last().state.notice], ['DIA_SHOP_2', null]);
});

test('nothing more is requested once the section is closed, and nothing is opened', async () => {
  const t = setup({ index: inARow(TOPIC, B, C) });
  t.manual();
  await t.select('DIA_KURT_B_01_01');
  t.handlers.onNeighbour(1);
  t.handlers.onVisible(false);
  const asked = t.requests().length;
  while (t.pending.length) { t.pending.splice(0).forEach(p => p.reject(new Error('cancelled'))); await t.flush(); }
  assert.deepEqual([t.requests().length, t.jumps.length], [asked, 0]);
  t.handlers.onVisible(true); // back to where Crowdin is
  await t.flush();
  assert.equal(t.last().view.id, 'DIA_KURT_B');
});

test('a shared line opens at the conversation already shown, else at place 1; ‹ › switches', async () => {
  const t = setup();
  const at = () => [t.last().view.id, t.last().view.header.place];
  await t.select('DIA_SHARED_01_01');
  assert.deepEqual(at(), ['DIA_SHOP_1', { index: 0, count: 6 }]);
  t.handlers.onPlace(-1);
  await t.flush();
  assert.deepEqual(at(), ['DIA_SHOP_6', { index: 5, count: 6 }]);
  t.handlers.onPlace(1);
  await t.flush();
  assert.deepEqual(at(), ['DIA_SHOP_1', { index: 0, count: 6 }]);
  await t.select('DIA_SHOP_3_01_01');
  await t.select('DIA_SHARED_01_01');
  assert.deepEqual(at(), ['DIA_SHOP_3', { index: 2, count: 6 }]);
});

test('a click on a line of place 5 stays in place 5', async () => {
  const t = setup();
  await t.select('DIA_SHARED_01_01');
  for (let i = 0; i < 4; i++) t.handlers.onPlace(1);
  await t.flush();
  t.handlers.onLine('id:DIA_SHARED_01_02');
  assert.equal(t.last().state.openingId, 'id:DIA_SHARED_01_02');
  await t.select('DIA_KURT_B_01_01'); // Crowdin shows the first string of a file it opens
  assert.equal(t.last().view.id, 'DIA_SHOP_5');
  t.jumps[0].done('page');
  await t.flush();
  await t.select('DIA_SHARED_01_02');
  assert.deepEqual([t.last().view.id, t.row('DIA_SHARED_01_02').selected, t.last().state.openingId], ['DIA_SHOP_5', true, null]);
});

test('a jump that ends elsewhere: the section follows Crowdin', async () => {
  const t = setup();
  await t.select('DIA_KURT_A_01_01');
  t.handlers.onLine('id:DIA_KURT_A_01_09');
  await t.select('DIA_KURT_B_01_01');
  t.jumps[0].done('row');
  await t.flush();
  assert.equal(t.last().view.id, 'DIA_KURT_A');
  await t.timers();
  assert.deepEqual([t.last().view.id, t.last().state.openingId], ['DIA_KURT_B', null]);
});

test('clicking the selected line, or the one being opened, does nothing more', async () => {
  const t = setup();
  await t.select('DIA_KURT_A_01_01');
  t.handlers.onLine('id:DIA_KURT_A_01_01');
  t.handlers.onLine('id:DIA_KURT_A_01_09');
  t.handlers.onLine('id:DIA_KURT_A_01_09');
  assert.deepEqual(t.jumps.map(j => j.string.key), ['DIA_KURT_A_01_09']);
});

test('an unplaced choice is looked up by its Czech text', async () => {
  const t = setup({ missing: ['DIA_KURT_A_NO_CHOICE'], texts: { DIA_LATER_CHOICE: { cs: 'Teď ne.' } } });
  await t.select('DIA_LATER_CHOICE');
  assert.equal(t.last().view.id, 'DIA_KURT_A');
  const u = setup();
  await u.select('DIA_LATER_CHOICE'); // its text isn't in the game
  assert.deepEqual([u.last().view.message, u.last().view.rows], ['Couldn\'t place this choice', []]);
});

test('an unlinked choice is looked up once with findCzech', async () => {
  const t = setup({ missing: ['DIA_KURT_A_NO_CHOICE'] });
  await t.select('DIA_KURT_A_01_01');
  const choice = () => t.rows().find(r => r.optionId === 'm0.1');
  assert.equal(choice().id, 'id:DIA_ELSEWHERE_CHOICE');
  await t.select('DIA_KURT_A_01_09');
  assert.deepEqual(t.calls.filter(c => c[0] === 'findCzech'), [['findCzech', 'Teď ne.']]);
});

test('Polish is asked for shown rows and for the warning, nothing else', async () => {
  const t = setup({ texts: { DIA_KURT_A_NO_CHOICE: { en: 'Not now.', cs: 'Teď ne.' }, DIA_KURT_A_NO_15_01: { en: 'Not now.', cs: 'Později.' } } });
  await t.select('DIA_KURT_A_01_01');
  const asked = () => t.calls.filter(c => c[0] === 'polish').map(c => c[1]).sort();
  assert.deepEqual(asked(), ['id:DIA_KURT_A_NO_15_01', 'id:DIA_KURT_A_NO_CHOICE']);
  t.handlers.onRowsShown(['id:DIA_KURT_A_01_01']);
  t.handlers.onRowsShown(['id:DIA_KURT_A_01_01']);
  await t.flush();
  t.handlers.onRowsShown(['id:DIA_KURT_A_01_01']);
  assert.equal(asked().length, 3);
  assert.equal(t.row('DIA_KURT_A_01_01').pl, 'pl id:DIA_KURT_A_01_01');
});

const rejected = code => Object.assign(new Error(code), { code, until: Date.now() + 90_000 });

test('Polish that failed shows as unavailable, and is asked for again with the next string', async () => {
  const failures = [rejected('500')];
  const t = setup({ polish: async id => { if (failures.length) throw failures.pop(); return `pl ${id}`; } }), id = t.idOf('DIA_KURT_A_01_09');
  await t.select('DIA_KURT_A_01_01');
  const asked = () => t.calls.filter(c => c[0] === 'polish' && c[1] === id).length;
  t.handlers.onRowsShown([id]);
  await t.flush();
  assert.deepEqual([asked(), t.row('DIA_KURT_A_01_09').pl], [1, null]);
  await t.flush();
  assert.equal(asked(), 1); // not by itself
  await t.select('DIA_KURT_A_01_09');
  assert.deepEqual([asked(), t.row('DIA_KURT_A_01_09').pl], [2, `pl ${id}`]);
});

test('Polish dropped by closing the section is asked for when it opens again, though its row was already reported', async () => {
  let drop = null;
  const t = setup({ polish: id => (drop ? Promise.resolve(`pl ${id}`) : new Promise((_, reject) => { drop = () => reject(rejected('cancelled')); })) }), id = t.idOf('DIA_KURT_A_01_09');
  await t.select('DIA_KURT_A_01_01');
  t.handlers.onRowsShown([id]);
  t.handlers.onVisible(false);
  drop();
  await t.flush();
  assert.equal(t.row('DIA_KURT_A_01_09').pl, undefined);
  t.handlers.onVisible(true);
  await t.flush();
  assert.equal(t.row('DIA_KURT_A_01_09').pl, `pl ${id}`);
});

test('Crowdin turns requests away: the notice says when to try again, also when only Polish texts are missing', async () => {
  const t = setup({ polish: async () => { throw rejected('paused'); } });
  await t.select('DIA_KURT_A_01_01');
  assert.equal(t.last().state.notice, null);
  t.handlers.onRowsShown([t.idOf('DIA_KURT_A_01_09')]);
  await t.flush();
  assert.match(t.last().state.notice.message, /turning requests away.*in 2 minutes/);
  assert.equal(t.last().state.notice.actions[0].label, 'Try again');

  const u = setup();
  u.manual();
  await u.select('DIA_KURT_A_01_01');
  u.pending.splice(0).forEach(p => p.reject(rejected('paused')));
  await u.flush();
  assert.match(u.last().state.notice.message, /turning requests away/);
});

test('playing a line pauses the player; onPlay of the player pauses the section', async () => {
  const t = setup();
  await t.select('DIA_KURT_A_01_01');
  t.handlers.onPlay('DIA_KURT_A_01_01', 1);
  await t.flush();
  assert.deepEqual(t.calls.filter(c => c[0] === 'onPlay').length, 1);
  assert.deepEqual([t.engine.playing, t.last().state.playingKey], [true, 'DIA_KURT_A_01_01']);
  assert.ok(t.calls.some(c => c[0] === 'progress' && c[1] === 0.25));
  t.section.pause();
  await t.flush();
  assert.deepEqual([t.engine.playing, t.last().state.playingKey], [false, null]);
  t.handlers.onPlay('DIA_KURT_A_01_01', 1); // goes on where it stopped
  await t.flush();
  assert.equal(t.engine.playing, true);
  assert.equal(t.calls.filter(c => c[0] === 'audio').length, 1);
  assert.equal(t.calls.filter(c => c[0] === 'onPlay').length, 2);
  t.handlers.onPlay('DIA_KURT_A_01_01', 1);
  assert.equal(t.engine.playing, false);
});

test('a line stops playing when its conversation or the section closes', async () => {
  const t = setup();
  await t.select('DIA_KURT_A_01_01');
  for (const leave of [() => t.select('DIA_KURT_B_01_01'), async () => t.handlers.onVisible(false)]) {
    t.handlers.onPlay('DIA_KURT_A_01_01', 1);
    await t.flush();
    assert.equal(t.engine.playing, true);
    await leave();
    assert.equal(t.engine.playing, false);
  }
});

test('several voices: the voice of the character who says it here', async () => {
  const t = setup();
  await t.select('DIA_KURT_A_01_01');
  t.handlers.onPlay('SVM_1_YES', 7);
  await t.flush();
  t.handlers.onPlay('SVM_1_YES', 8);
  await t.flush();
  assert.deepEqual(t.calls.filter(c => c[0] === 'audio'), [['audio', 'SVM_1_YES', 7], ['audio', 'SVM_1_YES', 8]]);
});

test('a line that can\'t be played says so', async () => {
  const t = setup();
  await t.select('DIA_KURT_A_01_01');
  t.handlers.onPlay('DIA_KURT_A_01_09', 1);
  await t.flush();
  assert.match(t.last().state.notice.message, /Couldn't play DIA_KURT_A_01_09: broken/);
  t.handlers.onPlay('DIA_KURT_A_01_01', 1);
  await t.flush();
  assert.equal(t.last().state.notice, null);
});

test('a failed jump shows "Couldn\'t open this line" with a normal link to the string', async () => {
  const t = setup();
  await t.select('DIA_KURT_A_01_01');
  t.handlers.onLine('id:DIA_KURT_A_01_09');
  t.fail('https://crowdin.com/editor/x/f1/en-cs#1');
  t.jumps[0].done('failed');
  await t.flush();
  const { notice, openingId } = t.last().state;
  assert.match(notice.message, /Couldn't open this line/);
  assert.equal(notice.link.href, 'https://crowdin.com/editor/x/f1/en-cs#1');
  assert.equal(openingId, null);
  await t.select('DIA_KURT_A_YES_01_02');
  assert.equal(t.last().state.notice, null);
});

test('a jump that opened the other file but not the line: the message stays while the section follows Crowdin', async () => {
  const t = setup();
  await t.select('DIA_KURT_A_01_01');
  t.handlers.onLine(t.idOf('DIA_KURT_A_01_09'));
  await t.select('DIA_KURT_B_01_01'); // the first string of the file that was opened
  t.fail('https://crowdin.com/x#1');
  t.jumps[0].done('failed');
  await t.flush();
  assert.equal(t.last().view.id, 'DIA_KURT_B');
  assert.match(JSON.stringify(t.last().state.notice), /Couldn't open this line/);
  await t.select('DIA_KURT_A_01_01');
  assert.equal(t.last().state.notice, null);
});

test('the user picks a string during a jump: the section follows at once', async () => {
  const t = setup();
  await t.select('DIA_KURT_A_01_01');
  t.handlers.onLine(t.idOf('DIA_KURT_A_01_09'));
  t.jumps[0].done('cancelled');
  await t.flush(); // no timers: it doesn't wait for the string to arrive
  assert.equal(t.last().state.openingId, null);
  await t.select('DIA_KURT_B_01_01');
  assert.equal(t.last().view.id, 'DIA_KURT_B');
});

test('closing the section drops what is waiting; opening it again loads', async () => {
  const t = setup();
  t.manual();
  await t.select('DIA_KURT_A_01_01');
  t.handlers.onVisible(false);
  assert.deepEqual(t.calls.at(-1), ['cancel']);
  const warn = console.warn, warned = [];
  console.warn = (...args) => warned.push(args);
  t.pending.splice(0).forEach(p => p.reject(new Error('cancelled')));
  await t.flush();
  console.warn = warn;
  assert.deepEqual(warned, []);
  t.handlers.onVisible(true);
  assert.equal(t.requests().filter(c => c[0] === 'load').length, 2);
  t.pending.splice(0).forEach(p => p.resolve());
  await t.flush();
  assert.equal(t.row('DIA_KURT_A_01_01').cs, 'cs DIA_KURT_A_01_01');
  assert.equal(t.last().state.notice, null);
});

test('a line still loading when the section closes doesn\'t start playing', async () => {
  const t = setup();
  await t.select('DIA_KURT_A_01_01');
  t.handlers.onPlay('DIA_KURT_A_01_01', 1);
  t.handlers.onVisible(false);
  await t.flush();
  assert.equal(t.engine.playing, false);
});

test('no index: the notice with its action; then the conversation', async () => {
  const t = setup({ index: null });
  t.section.setNotice({ message: 'Set it up', actions: [{ id: 'select-files', label: 'Select files' }] });
  await t.select('DIA_KURT_A_01_01');
  assert.deepEqual([t.last().view, t.last().state.notice.message, t.requests()], [null, 'Set it up', []]);
  t.handlers.onAction('select-files');
  assert.deepEqual(t.calls, [['action', 'select-files']]);
  t.section.setNotice(null);
  t.section.setIndex(fakeIndex());
  await t.flush();
  assert.deepEqual([t.last().view.id, t.last().state.notice], ['DIA_KURT_A', null]);
});

test('a line many characters share: searched for by its name, and it stays in the open conversation', async () => {
  const shared = { t: 'line', key: 'SVM_1_BYE', shared: 'BYE', voice: 1, sameWords: [1], who: KURT };
  const conversations = [{ ...other('DIA_KURT_B', 'DIA_KURT_B_01_01'), steps: [line('DIA_KURT_B_01_01'), shared] }];
  const s = setup({ index: { ...fakeIndex(conversations), places: key => (/_BYE$|KURT_B/i.test(key) ? [conversations[0].place] : []), status: () => 'conversation' } });
  await s.select('DIA_KURT_B_01_01');
  assert.deepEqual(s.calls.filter(c => c[0] === 'load').map(c => c[1]).sort(), ['$BYE', 'DIA_KURT_B']);
  assert.equal(s.row('SVM_1_BYE').cs, 'cs SVM_COMMON_BYE');
  await s.select('SVM_COMMON_BYE');
  assert.equal(s.row('SVM_1_BYE').selected, true);
});

test('a string outside conversations: only a message, no requests', async () => {
  const t = setup();
  await t.select('ITEM_NAME');
  assert.equal(t.last().view.message, 'Not part of a conversation');
  assert.deepEqual(t.requests(), []);
});

// ---- editing ----

const FIRST = 'DIA_KURT_A_01_01', LAST = 'DIA_KURT_A_01_09';

test('the selected string can be edited while the section is open', async () => {
  const t = setup();
  await t.select(FIRST);
  await t.timers();
  assert.deepEqual(t.last().state.editor, { id: t.idOf(FIRST), text: `cs ${FIRST}`, isEditable: true, isChanged: false, isBusy: false, message: null });
  await t.select(LAST);
  assert.equal(t.last().state.editor.id, t.idOf(LAST));
  t.handlers.onVisible(false);
  await t.timers();
  const { reads } = t.crowdin;
  await t.timers();
  assert.equal(t.crowdin.reads, reads); // Crowdin's box isn't looked at any more
  t.handlers.onVisible(true);
  await t.flush();
  assert.equal(t.last().state.editor.id, t.idOf(LAST));
});

test('without the game\'s conversations nothing is edited', async () => {
  const t = setup({ index: null });
  await t.select(FIRST);
  assert.equal(t.crowdin.reads, 0);
  t.section.setIndex(fakeIndex());
  await t.flush();
  assert.equal(t.last().state.editor.id, t.idOf(FIRST));
});

test('typing goes into Crowdin\'s box, and saving presses Crowdin\'s Save', async () => {
  const t = setup();
  await t.select(FIRST);
  t.handlers.onType('Nazdar.');
  assert.deepEqual([t.crowdin.texts, t.crowdin.presses], [{ [t.idOf(FIRST)]: 'Nazdar.' }, []]);
  await t.flush();
  assert.equal(t.last().state.editor.isChanged, true);
  t.handlers.onSave();
  await t.flush();
  assert.deepEqual(t.crowdin.presses, [[t.idOf(FIRST), 'Nazdar.']]);
  assert.equal(t.last().state.editor.isBusy, true);
});

test('a saved string: its text, mark and percentages are asked for again', async () => {
  const t = setup({ texts: { [FIRST]: { status: 'untranslated', cs: '' } } });
  await t.select(FIRST);
  await t.timers();
  const { approved } = t.last().state.progress;
  t.calls.length = 0;
  t.known.set(FIRST, { ...t.known.get(FIRST), cs: 'Nazdar.', status: 'approved' });
  await t.report(t.idOf(FIRST));
  assert.deepEqual(t.requests(), [['refresh', t.idOf(FIRST)]]);
  assert.deepEqual([t.row(FIRST).cs, t.row(FIRST).status], ['Nazdar.', 'approved']);
  assert.ok(t.last().state.progress.approved > approved);
});

test('a string saved while the section is closed is loaded again when it opens', async () => {
  const t = setup();
  await t.select(FIRST);
  t.handlers.onVisible(false);
  t.calls.length = 0;
  await t.report(t.idOf(FIRST));
  assert.deepEqual(t.requests(), []);
  t.handlers.onVisible(true);
  await t.flush();
  assert.ok(t.requests().some(c => c[0] === 'load' && c.at(-1) === 'again'));
});

test('a click on Czech text: the cursor goes into the section\'s box once Crowdin is there', async () => {
  const t = setup();
  await t.select(FIRST);
  t.handlers.onLine(t.idOf(LAST), true);
  await t.flush();
  assert.equal(t.focused(), 0);
  await t.select(LAST);
  assert.equal(t.focused(), 1);
  await t.timers();
  assert.equal(t.focused(), 1);
  t.handlers.onLine(t.idOf(FIRST), false);
  await t.select(FIRST);
  assert.equal(t.focused(), 1);
});

test('a click on the Czech text of the selected line puts the cursor there at once', async () => {
  const t = setup();
  await t.select(FIRST);
  t.handlers.onLine(t.idOf(FIRST), false);
  assert.equal(t.focused(), 0);
  t.handlers.onLine(t.idOf(FIRST), true);
  assert.deepEqual([t.focused(), t.jumps.length], [1, 0]);
});

test('Crowdin\'s box comes a moment later: the cursor waits for it, but only for a second', async () => {
  for (const isLate of [false, true]) {
    const t = setup();
    await t.select(FIRST);
    t.crowdin.isEditable = false;
    t.handlers.onLine(t.idOf(LAST), true);
    await t.select(LAST);
    assert.equal(t.focused(), 0);
    if (isLate) await t.timers(); // the second is over
    t.crowdin.isEditable = true;
    await t.timers(300);
    assert.equal(t.focused(), isLate ? 0 : 1);
  }
});

test('the line couldn\'t be opened, or Crowdin ended up elsewhere: the cursor isn\'t taken', async () => {
  for (const outcome of ['failed', 'cancelled', 'row']) {
    const t = setup();
    await t.select(FIRST);
    t.handlers.onLine(t.idOf(LAST), true);
    await t.select('DIA_KURT_B_01_01');
    t.jumps[0].done(outcome);
    await t.flush();
    await t.timers();
    await t.select(LAST); // later, by a click in Crowdin
    assert.equal(t.focused(), 0, outcome);
  }
});

// ---- on to the next line ----

const YES = 'DIA_KURT_A_YES_CHOICE', NO = 'DIA_KURT_A_NO_CHOICE', ELSEWHERE = 'DIA_KURT_B_01_01';
const jumpedTo = t => t.jumps.map(j => j.string.key);
const onlyShown = t => [...new Set(t.renders.filter(r => r.view).map(r => r.view.id))];

/** The user changes the selected line and saves it. `to`: the string Crowdin then goes to by itself, null if it stays. */
async function saveLine(t, { to = ELSEWHERE, isReported = true } = {}) {
  const id = t.crowdin.id;
  t.handlers.onType(`new ${id}`);
  t.handlers.onSave(t.rows().find(r => r.selected).rowId);
  await t.flush();
  if (isReported) await t.report(id);
  if (to) await t.select(to);
  await t.timers(50);
}
/** Crowdin arrives at the string that the section is opening. */
async function arrive(t) {
  await t.select(t.jumps.at(-1).string.key);
  t.jumps.at(-1).done('row');
  await t.flush();
}

test('saved, and Crowdin moves on: the next line of the conversation opens, with the cursor in its box', async () => {
  const t = setup();
  await t.select(FIRST);
  await saveLine(t);
  assert.deepEqual([jumpedTo(t), t.last().state.openingId, t.focused()], [[YES], t.idOf(YES), 0]);
  assert.equal(t.crowdin.hold.node, 'the box');
  await arrive(t);
  assert.deepEqual([t.last().state.openingId, t.last().state.editor.id, t.focused(), t.row(FIRST).selected], [null, t.idOf(YES), 1, false]);
  assert.equal(t.crowdin.hold.isHeld, true); // Crowdin may still reach for the cursor
  await t.timers(1000);
  assert.equal(t.crowdin.hold.isHeld, false);
  assert.deepEqual([jumpedTo(t), onlyShown(t)], [[YES], ['DIA_KURT_A']]); // the string in between was never followed
  await saveLine(t); // and so on
  assert.equal(jumpedTo(t).length, 2);
});

test('Crowdin moves on before it reports the save, or not at all: the next line opens just the same', async () => {
  const t = setup();
  await t.select(FIRST);
  await saveLine(t, { isReported: false });
  assert.deepEqual([jumpedTo(t), t.last().view.id], [[], 'DIA_KURT_A']);
  await t.report(t.idOf(FIRST));
  assert.deepEqual(jumpedTo(t), [YES]);
  const u = setup();
  await u.select(FIRST);
  await saveLine(u, { to: null });
  assert.deepEqual(jumpedTo(u), []);
  for (let i = 0; i < 9; i++) await u.timers(50); // half a second in all
  assert.deepEqual(jumpedTo(u), [YES]);
});

test('the next line skips closed branches, the same string again and shared lines', async () => {
  const t = setup();
  await t.select(NO);
  t.handlers.onToggle('m0.1'); // closes its branch
  await saveLine(t);
  assert.deepEqual(jumpedTo(t), [LAST]);
  const bye = { ...line('KURT_BYE'), shared: 'BYE' };
  const index = fakeIndex([{ ...other('DIA_KURT_A', FIRST, FIRST), steps: [line(FIRST), line(FIRST), bye, line(LAST), line(FIRST), line('DIA_KURT_A_NO_15_01')] }]);
  const u = setup({ index });
  await u.select(FIRST);
  await saveLine(u);
  assert.deepEqual(jumpedTo(u), [LAST]);
  await arrive(u);
  await u.timers(1000);
  await saveLine(u);
  assert.deepEqual(jumpedTo(u), [LAST, 'DIA_KURT_A_NO_15_01']);
});

test('the setting is off, or nothing was saved: it stays on the line', async () => {
  const t = setup();
  t.crowdin.isMovingOn = false;
  await t.select(FIRST);
  await saveLine(t, { to: null });
  assert.equal(t.last().state.editor.isLocked, undefined);
  await t.timers(1000);
  assert.deepEqual([jumpedTo(t), t.last().state.editor.id, t.crowdin.hold.isHeld], [[], t.idOf(FIRST), false]);
  const u = setup();
  await u.select(FIRST);
  await saveLine(u, { to: null, isReported: false });
  assert.equal(u.last().state.editor.isLocked, true);
  await u.timers(2000);
  assert.deepEqual([jumpedTo(u), u.crowdin.hold.isHeld, u.last().state.editor.isLocked], [[], false, undefined]);
  assert.match(u.last().state.editor.message, /hasn't saved this yet/);
});

test('Ctrl+Enter on a line that hasn\'t changed does nothing', async () => {
  const t = setup();
  await t.select(FIRST);
  t.handlers.onSave('main/0');
  await t.flush();
  assert.deepEqual([t.crowdin.presses, jumpedTo(t), t.crowdin.hold && t.crowdin.hold.isHeld, t.last().state.editor.isLocked], [[], [], false, undefined]);
});

test('after the last line it stays, or comes back if Crowdin has moved on', async () => {
  const t = setup();
  await t.select(LAST);
  await saveLine(t, { to: null });
  for (let i = 0; i < 9; i++) await t.timers(50);
  assert.deepEqual([jumpedTo(t), t.last().state.editor.isLocked, t.crowdin.hold.isHeld], [[], undefined, false]);
  const u = setup();
  await u.select(LAST);
  await saveLine(u);
  assert.deepEqual(jumpedTo(u), [LAST]);
  await arrive(u);
  assert.deepEqual([u.last().state.openingId, u.last().state.editor.id, u.focused(), onlyShown(u)], [null, u.idOf(LAST), 1, ['DIA_KURT_A']]);
});

test('Crowdin\'s own next string arrives late: the wanted line is opened once more, and only once', async () => {
  const t = setup();
  await t.select(FIRST);
  await saveLine(t, { to: null });
  for (let i = 0; i < 9; i++) await t.timers(50);
  await arrive(t);
  await t.select(ELSEWHERE);
  assert.deepEqual([jumpedTo(t), onlyShown(t)], [[YES, YES], ['DIA_KURT_A']]);
  await arrive(t);
  assert.deepEqual([t.last().state.editor.id, t.focused()], [t.idOf(YES), 2]);
  await t.select(ELSEWHERE);
  await t.timers(1000);
  assert.deepEqual([jumpedTo(t).length, t.last().view.id], [2, 'DIA_KURT_B']);
});

test('while the next line opens, the box is read-only and the row is marked as opening', async () => {
  const t = setup();
  await t.select(FIRST);
  await saveLine(t);
  const { editor, openingId } = t.last().state;
  assert.deepEqual([editor.id, editor.text, editor.isEditable, editor.isLocked, editor.isChanged, openingId], [t.idOf(FIRST), `new ${t.idOf(FIRST)}`, true, true, false, t.idOf(YES)]);
  await arrive(t);
  assert.equal(t.last().state.editor.isLocked, undefined);
});

test('the user clicks in Crowdin meanwhile: the section follows them', async () => {
  const t = setup();
  await t.select(FIRST);
  t.handlers.onType('Nazdar.');
  t.handlers.onSave('main/0');
  await t.flush();
  t.crowdin.hold.take();
  await t.select(ELSEWHERE);
  assert.equal(t.last().view.id, 'DIA_KURT_B');
  await t.report(t.idOf(FIRST));
  await t.timers();
  assert.deepEqual([jumpedTo(t), t.last().view.id], [[], 'DIA_KURT_B']);
});

test('a click on another line while Crowdin saves: that one opens', async () => {
  const t = setup();
  await t.select(FIRST);
  t.handlers.onType('Nazdar.');
  t.handlers.onSave('main/0');
  await t.flush();
  t.handlers.onLine(t.idOf(LAST), true);
  await t.report(t.idOf(FIRST));
  await t.timers(50);
  assert.deepEqual([jumpedTo(t), t.crowdin.hold.isHeld], [[LAST], false]);
});

test('the next line can\'t be opened: the message, and the conversation stays', async () => {
  const t = setup();
  await t.select(FIRST);
  await saveLine(t);
  t.fail('https://crowdin.com/x#1');
  t.jumps[0].done('failed');
  await t.flush();
  assert.match(t.last().state.notice.message, /Couldn't open this line/);
  await t.timers(1000);
  assert.deepEqual([onlyShown(t), t.crowdin.hold.isHeld, jumpedTo(t).length], [['DIA_KURT_A'], false, 1]);
});

test('the next line isn\'t in the user\'s list, which they have filtered: it goes on where Crowdin does', async () => {
  const t = setup();
  await t.select(FIRST);
  await saveLine(t);
  assert.deepEqual(t.jumps[0].how, { keepsList: true });
  t.jumps[0].done('unlisted');
  await t.flush();
  const { editor, openingId, notice } = t.last().state;
  assert.deepEqual([t.last().view.id, editor.id, editor.isLocked, openingId, notice], ['DIA_KURT_B', t.idOf(ELSEWHERE), undefined, null, null]);
  assert.deepEqual([t.focused(), t.crowdin.hold.isHeld, jumpedTo(t).length], [1, false, 1]);
});

test('the next line isn\'t in the user\'s list, and Crowdin stays: so does the section', async () => {
  const t = setup();
  await t.select(FIRST);
  await saveLine(t, { to: null });
  for (let i = 0; i < 9; i++) await t.timers(50);
  t.jumps[0].done('unlisted');
  await t.flush();
  assert.deepEqual([onlyShown(t), t.last().state.editor.id, t.last().state.editor.isLocked, t.last().state.openingId], [['DIA_KURT_A'], t.idOf(FIRST), undefined, null]);
  assert.equal(t.crowdin.hold.isHeld, false);
});

test('a clicked line may replace the list', async () => {
  const t = setup();
  await t.select(FIRST);
  t.handlers.onLine(t.idOf(LAST), true);
  assert.ok(!t.jumps[0].how.keepsList);
});

test('saving in Crowdin\'s own box: the section follows Crowdin', async () => {
  const t = setup();
  await t.select(FIRST);
  await t.report(t.idOf(FIRST));
  await t.select(ELSEWHERE);
  assert.deepEqual([jumpedTo(t), t.last().view.id, t.crowdin.hold], [[], 'DIA_KURT_B', null]);
});

test('Crowdin\'s own next string is the next line of the conversation: nothing is pressed', async () => {
  const t = setup();
  await t.select(FIRST);
  await saveLine(t, { to: YES });
  assert.deepEqual([jumpedTo(t), t.last().state.editor.id, t.last().state.editor.isLocked, t.focused()], [[], t.idOf(YES), undefined, 1]);
});

test('a jump that ended before its line was there doesn\'t end the second one', async () => {
  const t = setup();
  await t.select(FIRST);
  await saveLine(t);
  t.jumps[0].done('row');
  await t.flush();
  await t.select(YES);
  await t.select(ELSEWHERE);
  assert.deepEqual(jumpedTo(t), [YES, YES]);
  await t.timers(1000);
  assert.deepEqual([t.last().state.openingId, onlyShown(t)], [t.idOf(YES), ['DIA_KURT_A']]);
});

test('Ctrl+Enter again while the next line opens does nothing', async () => {
  const t = setup();
  await t.select(FIRST);
  await saveLine(t);
  t.handlers.onSave('main/0');
  await t.flush();
  assert.deepEqual([t.crowdin.presses.length, jumpedTo(t), t.last().state.openingId], [1, [YES], t.idOf(YES)]);
});

test('Next Dialogue while Crowdin saves: that conversation opens, not the next line', async () => {
  const later = other('DIA_KURT_B', ELSEWHERE);
  const t = setup({ index: fakeIndex([TOPIC, later], [[TOPIC, later]]) });
  await t.select(FIRST);
  t.handlers.onType('Nazdar.');
  t.handlers.onSave('main/0');
  await t.flush();
  t.handlers.onNeighbour(1);
  await t.report(t.idOf(FIRST));
  await t.timers(50);
  assert.deepEqual([jumpedTo(t), t.last().view.id, t.crowdin.hold.isHeld], [[ELSEWHERE], 'DIA_KURT_B', false]);
});

test('the section is closed while Crowdin saves: nothing is opened', async () => {
  const t = setup();
  await t.select(FIRST);
  t.handlers.onType('Nazdar.');
  t.handlers.onSave('main/0');
  await t.flush();
  t.handlers.onVisible(false);
  await t.report(t.idOf(FIRST));
  await t.timers();
  assert.deepEqual([jumpedTo(t), t.crowdin.hold.isHeld], [[], false]);
});

test('saving locks the box at once: what is typed right after Ctrl+Enter goes nowhere', async () => {
  const t = setup();
  await t.select(FIRST);
  t.handlers.onType('Nazdar.');
  t.handlers.onSave('main/0'); // no frame has been drawn since
  assert.deepEqual([t.last().state.editor.isLocked, t.last().state.editor.isBusy, t.last().state.editor.text], [true, true, 'Nazdar.']);
});
