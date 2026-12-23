'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const pt = require('../CoM_MOTD_Crowdin_PL_Injector/src/polishText.js');

const okResponse = text => ({
  ok: true,
  status: 200,
  json: async () => ({ success: true, data: { other: [{ language_code: 'de', text: 'x' }, { language_code: 'pl', text }] } }),
});

test('buildPolishUrl', () => {
  assert.equal(
    pt.buildPolishUrl('567140'),
    '/backend/suggestions/all_languages?project_id=489635&target_language_id=9&translation_id=567140&plural_id=-1',
  );
});

test('readCsrfToken finds and decodes csrf_token among other cookies', () => {
  assert.equal(pt.readCsrfToken('a=1; csrf_token=ab%2Fc; aws-waf-token=z'), 'ab/c');
  assert.equal(pt.readCsrfToken('a=1'), null);
});

test('extractPolish returns raw pl text, or null', () => {
  assert.equal(
    pt.extractPolish({ success: true, data: { other: [{ language_code: 'de', text: 'x' }, { language_code: 'pl', text: 'Zgadza się, <co> & "to"?' }] } }),
    'Zgadza się, <co> & "to"?',
  );
  assert.equal(pt.extractPolish({ success: false }), null);
  assert.equal(pt.extractPolish({ success: true, data: { other: [{ language_code: 'de', text: 'x' }] } }), null);
  assert.equal(pt.extractPolish(null), null);
});

/** @param {Function} respond  gives the response, or throws */
function setup(respond) {
  const calls = [];
  const svc = pt.createPolishTextService({ fetchFn: async (...args) => { calls.push(args); return respond(calls.length); }, cookieFn: () => 'csrf_token=tok123' });
  return { svc, calls };
}

test('a text is asked for once, also by two at the same time, with the CSRF header', async () => {
  const { svc, calls } = setup(() => okResponse('Tak.'));
  assert.deepEqual(await Promise.all([svc.get('1'), svc.get('1')]), ['Tak.', 'Tak.']);
  assert.equal(await svc.get('1'), 'Tak.');
  assert.equal(calls.length, 1);
  const [url, opts] = calls[0];
  assert.deepEqual([url, opts.method, opts.credentials, opts.headers['X-Csrf-Token']], [pt.buildPolishUrl('1'), 'GET', 'same-origin', 'tok123']);
});

test('a string without a Polish text: null, and it isn\'t asked for again', async () => {
  const { svc, calls } = setup(() => ({ ok: true, status: 200, json: async () => ({ success: true, data: { other: [{ language_code: 'de', text: 'x' }] } }) }));
  assert.deepEqual([await svc.get('1'), await svc.get('1'), calls.length], [null, null, 1]);
});

test('a failure rejects, and the text is asked for again next time', async () => {
  const failures = [
    () => ({ ok: false, status: 403, json: async () => ({ success: false }) }),
    () => ({ ok: true, status: 200, json: async () => ({ success: false }) }),
    () => { throw Object.assign(new Error('paused'), { code: 'paused' }); },
  ];
  for (const fail of failures) {
    const { svc } = setup(n => (n === 1 ? fail() : okResponse('Drugi raz.')));
    await assert.rejects(svc.get('5'));
    assert.equal(await svc.get('5'), 'Drugi raz.');
  }
  const { svc } = setup(failures[2]);
  assert.equal((await svc.get('5').catch(e => e)).code, 'paused'); // whoever asked can say why
});

test('the string the user has open goes before the others', async () => {
  const { svc, calls } = setup(() => okResponse('Tak.'));
  await svc.get('1', { isUrgent: true });
  await svc.get('2');
  assert.deepEqual(calls.map(c => c[2].isUrgent), [true, false]);
});

test('without an ID there is no text, and no request', async () => {
  const { svc, calls } = setup(() => okResponse('Tak.'));
  assert.deepEqual([await svc.get(null), calls.length], [null, 0]);
});
