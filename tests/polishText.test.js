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

test('service caches api results and sends the CSRF header', async () => {
  const calls = [];
  const svc = pt.createPolishTextService({
    fetchFn: async (url, opts) => { calls.push({ url, opts }); return okResponse('Tak.'); },
    cookieFn: () => 'csrf_token=tok123',
    domFallbackFn: () => null,
  });
  assert.deepEqual(await svc.get('1'), { text: 'Tak.', source: 'api' });
  assert.deepEqual(await svc.get('1'), { text: 'Tak.', source: 'api' });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].opts.headers['X-Csrf-Token'], 'tok123');
  assert.equal(calls[0].opts.credentials, 'same-origin');
  assert.equal(calls[0].opts.method || 'GET', 'GET');
});

test('service falls back to DOM, then none, on 403 or network error', async () => {
  let domText = 'Z DOM';
  const svc = pt.createPolishTextService({
    fetchFn: async () => ({ ok: false, status: 403, json: async () => ({ success: false }) }),
    cookieFn: () => '',
    domFallbackFn: () => domText,
  });
  assert.deepEqual(await svc.get('2'), { text: 'Z DOM', source: 'dom' });
  domText = null;
  assert.deepEqual(await svc.get('3'), { text: null, source: 'none' });

  const offline = pt.createPolishTextService({
    fetchFn: async () => { throw new TypeError('Failed to fetch'); },
    cookieFn: () => '',
    domFallbackFn: () => null,
  });
  assert.deepEqual(await offline.get('4'), { text: null, source: 'none' });
});

test('service does not cache failures', async () => {
  let attempt = 0;
  const svc = pt.createPolishTextService({
    fetchFn: async () => (++attempt === 1 ? { ok: false, status: 500, json: async () => ({}) } : okResponse('Drugi raz.')),
    cookieFn: () => '',
    domFallbackFn: () => null,
  });
  assert.equal((await svc.get('5')).source, 'none');
  assert.deepEqual(await svc.get('5'), { text: 'Drugi raz.', source: 'api' });
});

test('service without a string id returns none without fetching', async () => {
  let called = false;
  const svc = pt.createPolishTextService({ fetchFn: async () => { called = true; }, cookieFn: () => '', domFallbackFn: () => null });
  assert.deepEqual(await svc.get(null), { text: null, source: 'none' });
  assert.equal(called, false);
});
