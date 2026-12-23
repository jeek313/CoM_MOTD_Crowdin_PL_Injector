'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crowdinStrings = require('../CoM_MOTD_Crowdin_PL_Injector/src/crowdinStrings.js');

let nextId = 1;
/** A string as Crowdin sends it. */
const phrase = (key, text = 'Hello', cs = 'Ahoj', more = {}) => ({
  id: nextId++, key, text, top_suggestion_text: cs, file_id: 15922, is_fully_translated: cs ? 1 : 0, is_fully_approved: 0, ...more,
});
const answer = phrases => ({ ok: true, status: 200, json: async () => ({ data: { phrases } }) });

/** @param {(fields: object) => object} respond  the response to a request with these fields */
function setup(respond, { polish = { get: async () => ({ text: null, source: 'none' }) } } = {}) {
  const requests = [];
  const clock = { now: 0 };
  const strings = crowdinStrings.create({
    fetchFn: async (url, opts) => {
      const fields = Object.fromEntries(new URLSearchParams(opts.body));
      requests.push({ url, opts, fields });
      return respond(fields);
    },
    cookieFn: () => 'csrf_token=tok%2F1',
    polish,
    now: () => clock.now,
  });
  return { strings, requests, clock };
}

test('the request: every field, form-encoded, with both headers', async () => {
  const { strings, requests } = setup(() => answer([]));
  await strings.load(['DIA_Kurt_Hello']);
  assert.equal(requests.length, 1);
  const { url, opts, fields } = requests[0];
  assert.equal(url, '/backend/phrases');
  assert.equal(opts.method, 'POST');
  assert.equal(opts.credentials, 'same-origin');
  assert.equal(opts.headers['X-Csrf-Token'], 'tok/1');
  assert.equal(opts.headers['X-Requested-With'], 'XMLHttpRequest');
  assert.match(opts.headers['Content-Type'], /^application\/x-www-form-urlencoded/);
  assert.deepEqual(fields, {
    project_id: '489635', target_language_id: '9', file_id: 'all', filter: 'all', custom_filter: '', query: 'DIA_Kurt_Hello',
    search_option: '0', case_sensitive: '0', search_full_match: '0', search_strict: '0', show_contextual_strings: '0', page: '1', request: '1',
  });
});

test('a string: found by key whatever its case, and by ID', async () => {
  const one = phrase('DIA_Kurt_Hello_15_01', 'Hello', 'Ahoj', { id: 570001 });
  const { strings } = setup(() => answer([one]));
  await strings.load(['DIA_Kurt_Hello']);
  const expected = { id: '570001', key: 'DIA_Kurt_Hello_15_01', fileId: '15922', en: 'Hello', cs: 'Ahoj', status: 'translated' };
  assert.deepEqual(strings.get('DIA_KURT_HELLO_15_01'), expected);
  assert.deepEqual(strings.byId('570001'), expected);
  assert.equal(strings.get('DIA_KURT_HELLO_15_02'), null);
  assert.equal(strings.get(null), null);
  assert.equal(strings.byId('1'), null);
});

test('status: approved, translated, untranslated', async () => {
  const { strings } = setup(() => answer([
    phrase('A_15_01', 'x', 'y', { is_fully_translated: 1, is_fully_approved: 1 }), phrase('A_15_02', 'x', 'y'), phrase('A_15_03', 'x', null),
  ]));
  await strings.load(['A']);
  assert.deepEqual(['A_15_01', 'A_15_02', 'A_15_03'].map(k => strings.get(k).status), ['approved', 'translated', 'untranslated']);
  assert.equal(strings.get('A_15_03').cs, '');
});

// Crowdin sends the English text HTML-escaped, but not the Czech one.
test('English comes without HTML codes, and Czech as it is', async () => {
  const { strings } = setup(() => answer([
    phrase('A_15_01', '&lt;orc sounds&gt;', '<skřetí zvuky>'), phrase('A_15_02', 'The &quot;new&quot; one &amp; Kurt&#039;s', '&amp; „nová“'), phrase('A_15_03', '&amp;lt;', 'x'),
  ]));
  await strings.load(['A']);
  assert.deepEqual(['A_15_01', 'A_15_02', 'A_15_03'].map(k => strings.get(k).en), ['<orc sounds>', 'The "new" one & Kurt\'s', '&lt;']);
  assert.deepEqual(['A_15_01', 'A_15_02'].map(k => strings.get(k).cs), ['<skřetí zvuky>', '&amp; „nová“']);
});

const pageOf = (from, count) => Array.from({ length: count }, (_, i) => phrase(`A_15_${from + i}`, 'x', 'y', { id: 90000 + from + i }));

test('a full page of 100 is followed by the next page', async () => {
  const { strings, requests } = setup(({ page }) => answer(page === '1' ? pageOf(100, 100) : pageOf(200, 7)));
  await strings.load(['A']);
  assert.deepEqual(requests.map(r => r.fields.page), ['1', '2']);
  assert.ok(strings.get('A_15_100') && strings.get('A_15_206'));
});

test('a server that sends the same page forever is asked only twice', async () => {
  const { strings, requests } = setup(() => answer(pageOf(100, 100)));
  await strings.load(['A']);
  assert.equal(requests.length, 2);
});

test('if page 2 fails, load rejects and the prefix is not marked as loaded', async () => {
  let isDown = true;
  const { strings, requests } = setup(({ page }) => (page === '1' ? answer(pageOf(100, 100)) : isDown ? { ok: false, status: 500 } : answer(pageOf(200, 7))));
  await assert.rejects(strings.load(['A']), /500/);
  assert.equal(strings.get('A_15_100'), null); // nothing half-loaded
  isDown = false;
  await strings.load(['A']);
  assert.equal(requests.length, 4);
  assert.ok(strings.get('A_15_206'));
});

test('a page that is not JSON, an answer without strings, and a 403 reject', async () => {
  const notJson = { ok: true, status: 200, json: async () => { throw new SyntaxError('Unexpected token <'); } };
  for (const response of [notJson, { ok: true, status: 200, json: async () => ({ success: false }) }, { ok: false, status: 403 }]) {
    await assert.rejects(setup(() => response).strings.load(['A']));
  }
});

test('a loaded prefix is not requested again for five minutes; force asks again', async () => {
  let cs = 'Ahoj';
  const { strings, requests, clock } = setup(() => answer([phrase('A_15_01', 'x', cs, { id: 7 })]));
  await strings.load(['A']);
  clock.now = 5 * 60 * 1000 - 1;
  await strings.load(['a']);
  assert.equal(requests.length, 1);
  cs = 'Nazdar';
  await strings.load(['A'], { force: true });
  assert.equal(requests.length, 2);
  assert.equal(strings.get('A_15_01').cs, 'Nazdar');
  assert.equal(strings.byId('7').cs, 'Nazdar');
  clock.now += 5 * 60 * 1000 + 1;
  await strings.load(['A']);
  assert.equal(requests.length, 3);
});

test('two loads of one prefix at the same time share a request', async () => {
  const { strings, requests } = setup(() => answer([phrase('A_15_01')]));
  await Promise.all([strings.load(['A', 'B']), strings.load(['A'])]);
  assert.deepEqual(requests.map(r => r.fields.query), ['A', 'B']);
});

test('refresh asks for one string again', async () => {
  let cs = 'Ahoj';
  const { strings, requests } = setup(() => answer([phrase('A_15_01', 'x', cs, { id: 7 })]));
  await strings.load(['A']);
  cs = 'Nazdar';
  await strings.refresh('7');
  assert.equal(requests[1].fields.query, 'A_15_01');
  assert.equal(strings.byId('7').cs, 'Nazdar');
  await strings.refresh('unknown');
  assert.equal(requests.length, 2);
});

test('findCzech returns only _Choice and _Description strings with exactly that text', async () => {
  const { strings, requests } = setup(() => answer([
    phrase('A_Choice', 'x', 'Teď ne.'), phrase('A_15_01', 'x', 'Teď ne.'), phrase('B_Description', 'x', 'Teď ne.'), phrase('C_Choice', 'x', 'Teď ne. Později.'),
  ]));
  assert.deepEqual((await strings.findCzech('Teď ne.')).map(s => s.key), ['A_Choice', 'B_Description']);
  assert.equal(requests[0].fields.query, 'Teď ne.');
  assert.equal(requests[0].fields.search_strict, '1'); // the whole text, or "Ano." would find thousands
  await strings.findCzech('Teď ne.');
  assert.equal(requests.length, 1);
});

test('at most four searches at a time', async () => {
  let running = 0, most = 0;
  const { strings } = setup(async () => { most = Math.max(most, ++running); await new Promise(r => setImmediate(r)); running--; return answer([]); });
  await strings.load(Array.from({ length: 11 }, (_, i) => `DIA_${String.fromCharCode(65 + i)}`));
  assert.equal(most, 4);
});

test('Polish: at most four requests at a time, each string once', async () => {
  let running = 0, most = 0;
  const asked = [], waiting = [];
  const polish = { get: id => { asked.push(id); most = Math.max(most, ++running); return new Promise(done => waiting.push(() => { running--; done({ text: `pl ${id}`, source: 'api' }); })); } };
  const { strings } = setup(() => answer([]), { polish });
  const all = Promise.all(['1', '2', '3', '4', '5', '6', '1'].map(id => strings.polishOf(id)));
  while (asked.length < 6 || waiting.length) { const next = waiting.shift(); if (next) next(); await new Promise(r => setImmediate(r)); }
  assert.deepEqual(await all, ['pl 1', 'pl 2', 'pl 3', 'pl 4', 'pl 5', 'pl 6', 'pl 1']);
  assert.equal(most, 4);
  assert.deepEqual(asked, ['1', '2', '3', '4', '5', '6']);
});

test('Polish: a failed request, or text read from the page for another string, is no text, and is asked again later', async () => {
  const answers = [{ text: 'Cudze zdanie', source: 'dom' }, { text: null, source: 'none' }, { text: 'Tak.', source: 'api' }];
  const { strings } = setup(() => answer([]), { polish: { get: async () => answers.shift() } });
  assert.equal(await strings.polishOf('1'), null);
  assert.equal(await strings.polishOf('1'), null);
  assert.equal(await strings.polishOf('1'), 'Tak.');
});

test('listPage sends the given fields with another page', async () => {
  const { strings, requests } = setup(() => answer([phrase('A_15_01', 'x', 'y', { id: 7 })]));
  const page = await strings.listPage({ project_id: 489635, file_id: 15922, filter: 3, query: 'x', page: 1 }, 4);
  assert.deepEqual(page.map(s => s.id), ['7']);
  assert.deepEqual(requests[0].fields, { project_id: '489635', file_id: '15922', filter: '3', query: 'x', page: '4' });
});

test('prefixesFor: one per conversation', () => {
  const of = crowdinStrings.prefixesFor;
  assert.deepEqual(of(['DIA_Kurt_Q104_Jorn_701_01', 'DIA_Kurt_Q104_Jorn_15_02', 'DIA_Kurt_Q104_Jorn_Description']), ['DIA_Kurt_Q104_Jorn']);
  assert.deepEqual(of(['DIA_Kurt_Hello_Yes_15_01', 'DIA_KURT_HELLO_CHOICE', 'DIA_Albyn_Hello_15_01']), ['DIA_KURT_HELLO', 'DIA_Albyn_Hello']);
  assert.deepEqual(of(['SVM_15_GoodVictory', 'DIALOG_BACK']), ['SVM_15_GoodVictory', 'DIALOG_BACK']);
  assert.deepEqual(of(['DIA_Kurt_Hello_15_01', 'DIA_Kurt_Hello2_15_01']), ['DIA_Kurt_Hello']); // the search finds both
  assert.deepEqual(of([]), []);
});

test('resolve: the first name that exists, else the same line, else nothing', () => {
  const known = { A_CHOICE: { key: 'A_Choice' }, B_CHOICE: { key: 'B_Choice' }, A_15_01: { key: 'A_15_01' } };
  const get = key => known[key] || null;
  assert.equal(crowdinStrings.resolve({ names: ['X_CHOICE', 'B_CHOICE', 'A_CHOICE'], sameAsLine: 'A_15_01' }, get).key, 'B_Choice');
  assert.equal(crowdinStrings.resolve({ names: ['X_CHOICE'], sameAsLine: 'A_15_01' }, get).key, 'A_15_01');
  assert.equal(crowdinStrings.resolve({ names: ['X_CHOICE'], sameAsLine: null }, get), null);
  assert.equal(crowdinStrings.resolve(null, get), null);
});
