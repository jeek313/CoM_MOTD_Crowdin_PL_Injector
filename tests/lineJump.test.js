'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const lineJump = require('../CoM_MOTD_Crowdin_PL_Injector/src/lineJump.js');

const string = (id, fileId = '1') => ({ id, key: `K${id}`, fileId, en: '', cs: '', status: 'approved' });

/**
 * A pretend editor. `files` holds each file's pages of string IDs. Opening a file or page takes some steps of `wait`:
 * the address changes at once, the list later, as in Crowdin.
 */
function setup({ files = { 1: [['10', '11'], ['12']], 2: [['20'], ['21']] }, open = '1', page = 1, steps = 3, broken = [], canSearch = true, perFile = {}, left = null, onStrings = () => {} } = {}) {
  const log = [], failed = [];
  const at = { file: open, list: files[open][page - 1], left }; // left: the open tab of the left panel, 'files' or 'strings', if it has tabs
  let later = [];
  const after = fn => { later.push({ in: steps, fn }); };
  const wait = async () => { for (const l of later) l.in--; const due = later.filter(l => l.in <= 0); later = later.filter(l => l.in > 0); due.forEach(l => l.fn()); };
  const crowdinPage = {
    pressRow: (doc, id) => { if (!at.list.includes(id)) return false; log.push(`press ${id}`); return true; },
    openFileId: () => (at.file === 'all' ? null : at.file),
    firstRowId: () => at.list[0] || null,
    showStrings: () => {
      if (at.left === null) return null;
      log.push('show strings');
      after(() => { at.left = 'strings'; onStrings(); });
      return () => { log.push('show files'); at.left = 'files'; };
    },
    searchById: (doc, id) => { if (at.left === 'files') return false; log.push(`search ${id}`); if (!canSearch) return false; after(() => { at.list = (files[at.file] || []).flat().includes(id) ? [id] : []; }); return true; },
    stringUrl: s => `https://crowdin.com/${s.fileId}#${s.id}`,
  };
  const bridge = {
    call: async (method, arg) => {
      log.push(arg === undefined ? method : `${method} ${arg}`);
      if (broken.includes(method)) throw new Error('gone');
      if (method === 'openFile') { at.file = arg; after(() => { at.list = files[arg][0]; }); }
      if (method === 'goPage') { const { file } = at; after(() => { at.list = files[file][arg - 1] || []; }); }
      return method === 'listParams' ? { file_id: at.file, filter: 3, query: 'x' } : null;
    },
  };
  const strings = { listPage: async (params, n) => { log.push(`list ${params.file_id} ${n} ${params.filter}${params.query}`); return (perFile[params.file_id] || files[params.file_id])[n - 1]?.map(id => string(id)) || []; } };
  const listeners = new Map();
  const doc = {
    addEventListener: (type, fn, isCapture) => { assert.equal(isCapture, true); listeners.set(type, fn); },
    removeEventListener: (type, fn) => { if (listeners.get(type) === fn) listeners.delete(type); },
  };
  const isOwn = target => target === 'ours';
  const { jump } = lineJump.create({ doc, page: crowdinPage, bridge, strings, wait, onFail: s => failed.push(s), isOwn });
  const input = (type, event = {}) => { const fn = listeners.get(type); if (fn) fn({ isTrusted: true, target: 'theirs', ...event }); };
  return { jump, log, failed, at, input, listeners };
}
const pressed = log => log.filter(l => /^press/.test(l));

test('a row in the list is pressed at once, without the bridge', async () => {
  const { jump, log } = setup();
  assert.equal(await jump(string('11')), 'row');
  assert.deepEqual(log, ['press 11']);
});

test('another page: find it, goPage, press', async () => {
  const { jump, log } = setup();
  assert.equal(await jump(string('12')), 'page');
  assert.ok(!log.some(l => /openFile/.test(l)));
  assert.deepEqual(log.slice(-2), ['goPage 2', 'press 12']);
});

test('another file: openFile, find the page, goPage, press', async () => {
  const { jump, log } = setup();
  assert.equal(await jump(string('21', '2')), 'page');
  assert.deepEqual([log[0], ...log.slice(-2)], ['openFile 2', 'goPage 2', 'press 21']);
  assert.ok(log.filter(l => /^list /.test(l)).every(l => l.startsWith('list 2 ')));
});

test('another file\'s first page needs no goPage', async () => {
  const { jump, log } = setup();
  assert.equal(await jump(string('20', '2')), 'page');
  assert.ok(!log.some(l => /goPage/.test(l)));
  assert.deepEqual(pressed(log), ['press 20']);
});

test('in "All Strings" the string\'s file is opened first', async () => {
  const { jump, log } = setup({ open: 'all', files: { 1: [['10', '11'], ['12']], all: [['12000']] } });
  assert.equal(await jump(string('12', '1')), 'page');
  assert.equal(log[0], 'openFile 1');
});

const many = count => Array.from({ length: count }, (_, i) => [`${1000 + i}`]);

test('the page is found with the user\'s own filter and order, at most eight pages', async () => {
  const { jump, log } = setup({ files: { 1: many(12) } });
  assert.equal(await jump(string('1007')), 'page');
  assert.ok(log.includes('list 1 1 3x') && log.includes('goPage 8'));
  const far = setup({ files: { 1: many(12) } });
  assert.equal(await far.jump(string('1008')), 'search');
  assert.equal(far.log.filter(l => /^list /.test(l)).length, 8);
});

test('the search for the page ends with the list', async () => {
  const { jump, log } = setup({ perFile: { 1: [['10', '11'], []] } }); // hidden by the user's filter
  assert.equal(await jump(string('12')), 'search');
  assert.equal(log.filter(l => /^list /.test(l)).length, 4);
});

test('not on eight pages, or a bridge failure: the String ID search', async () => {
  for (const broken of [['listParams'], ['goPage']]) {
    const { jump, log, failed } = setup({ broken });
    assert.equal(await jump(string('12')), 'search', broken[0]);
    assert.deepEqual(log.slice(-2), ['search 12', 'press 12']);
    assert.deepEqual(failed, []);
  }
});

const hidden = { 1: [['10', '11'], []], 2: [[]] }; // by the user's filter or search

test('"Files" is open in the left panel, without the search: the strings show while it is needed', async () => {
  for (const [id, fileId] of [['12', '1'], ['21', '2']]) {
    const { jump, log, at, failed } = setup({ left: 'files', perFile: hidden, files: { 1: [['10', '11'], ['12']], 2: [[], ['21']] } });
    assert.equal(await jump(string(id, fileId)), 'search');
    assert.deepEqual(log.slice(-4), ['show strings', `search ${id}`, `press ${id}`, 'show files']);
    assert.deepEqual([at.left, failed], ['files', []]);
  }
});

test('"Files" is open and a row is in the list: the left panel stays as it is', async () => {
  const { jump, log } = setup({ left: 'files' });
  assert.equal(await jump(string('11')), 'row');
  assert.equal(await jump(string('12')), 'page');
  assert.ok(!log.some(l => /show/.test(l)));
});

test('"Files" is open and the search finds nothing: "Files" is open again', async () => {
  const { jump, at, failed } = setup({ left: 'files' });
  assert.equal(await jump(string('99')), 'failed');
  assert.deepEqual([at.left, failed.length], ['files', 1]);
});

test('the user does something in Crowdin while the strings show: the left panel is left alone', async () => {
  const { jump, log, input } = setup({ left: 'files', perFile: hidden, onStrings: () => input('mousedown') });
  assert.equal(await jump(string('12')), 'cancelled');
  await new Promise(r => setImmediate(r)); // the rest of the cancelled jump
  assert.deepEqual(log.filter(l => /show|press/.test(l)), ['show strings']);
});

test('the list is to stay: a string that isn\'t in it isn\'t searched for, and that isn\'t a failure', async () => {
  for (const left of [null, 'files']) {
    const { jump, log, failed } = setup({ left, perFile: hidden });
    assert.equal(await jump(string('12'), { keepsList: true }), 'unlisted');
    assert.ok(!log.some(l => /search|show|openFile|goPage|press/.test(l)), log.join());
    assert.deepEqual(failed, []);
  }
});

test('the list is to stay: "All Strings" isn\'t left for the string\'s file', async () => {
  const { jump, log } = setup({ open: 'all', files: { all: [['10', '20']], 1: [['10', '11']], 2: [['20'], ['21']] } });
  assert.equal(await jump(string('20', '2'), { keepsList: true }), 'row');
  assert.equal(await jump(string('21', '2'), { keepsList: true }), 'unlisted');
  assert.deepEqual(log, ['press 20']);
});

test('the list is to stay: its other pages and other files still open', async () => {
  assert.equal(await setup().jump(string('12'), { keepsList: true }), 'page');
  assert.equal(await setup().jump(string('21', '2'), { keepsList: true }), 'page');
  assert.equal(await setup({ perFile: { ...hidden, 1: [['10', '11']] } }).jump(string('21', '2'), { keepsList: true }), 'search'); // that list isn't the user's
});

test('nothing worked: onFail gets the string\'s address', async () => {
  const other = setup({ broken: ['openFile'] }); // the search only finds strings of the open file
  assert.equal(await other.jump(string('21', '2')), 'failed');
  assert.ok(!other.log.some(l => /search/.test(l)));
  assert.deepEqual(other.failed, ['https://crowdin.com/2#21']);
  const none = setup({ broken: ['listParams'], canSearch: false });
  assert.equal(await none.jump(string('12')), 'failed');
  assert.deepEqual(none.failed, ['https://crowdin.com/1#12']);
  const gone = setup();
  assert.equal(await gone.jump(string('99')), 'failed'); // the search finds nothing
  assert.deepEqual(pressed(gone.log), []);
});

test('a click while another file is opening: the rows still there from the old file are not pressed', async () => {
  const { jump, log, at } = setup();
  const first = jump(string('21', '2')), second = jump(string('11', '1'));
  assert.equal(await first, 'superseded');
  assert.match(await second, /^(row|page)$/);
  assert.deepEqual(log.filter(l => /^(openFile|press)/.test(l)), ['openFile 2', 'openFile 1', 'press 11']);
  assert.equal(at.file, '1');
});

for (const type of ['mousedown', 'keydown']) {
  test(`the user does something in Crowdin (${type}): the jump gives up at once and presses nothing`, async () => {
    const { jump, log, failed, input, listeners } = setup();
    const jumping = jump(string('21', '2'));
    input(type);
    assert.equal(await jumping, 'cancelled');
    assert.equal(listeners.size, 0);
    for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r));
    assert.deepEqual([pressed(log), log.filter(l => /goPage|search/.test(l)), failed], [[], [], []]);
  });
}

test('events the extension makes itself, or in its own sections, don\'t cancel a jump', async () => {
  const { jump, input, listeners } = setup();
  const jumping = jump(string('21', '2'));
  input('mousedown', { isTrusted: false });
  input('mousedown', { target: 'ours' });
  assert.equal(await jumping, 'page');
  assert.equal(listeners.size, 0);
});

test('a newer jump cancels an older one at its next step', async () => {
  const { jump, log, failed } = setup();
  const first = jump(string('21', '2'));
  const second = jump(string('11'));
  assert.deepEqual(await Promise.all([first, second]), ['superseded', 'page']); // file 2 is already opening
  assert.deepEqual(pressed(log), ['press 11']);
  assert.deepEqual(failed, []);
});

test('a jump that fails after a newer one started says nothing', async () => {
  const { jump, failed } = setup({ broken: ['openFile'] });
  const first = jump(string('21', '2'));
  await jump(string('10'));
  assert.equal(await first, 'superseded');
  assert.deepEqual(failed, []);
});
