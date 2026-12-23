'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crowdinRequests = require('../CoM_MOTD_Crowdin_PL_Injector/src/crowdinRequests.js');

const settle = async () => { for (let i = 0; i < 8; i++) await new Promise(r => setImmediate(r)); };
const ok = (body = {}) => ({ ok: true, status: 200, json: async () => body });
const page = { ok: true, status: 200, json: async () => { throw new SyntaxError('Unexpected token <'); } }; // a login page
const refused = (status, retryAfter = null) => ({ ok: false, status, headers: { get: name => (/^retry-after$/i.test(name) ? retryAfter : null) } });
const store = () => { const kept = new Map(); return { kept, getItem: k => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: k => kept.delete(k) }; };

/** Requests wait until `answer` settles them, in the order they were sent. */
function setup({ storage = store(), clock = { now: 1_000_000 } } = {}) {
  const sent = [], results = [], timers = [], pauses = [];
  const requests = crowdinRequests.create({
    fetchFn: (url, opts) => new Promise((resolve, reject) => sent.push({ url, opts, resolve, reject })),
    storage, now: () => clock.now,
    setTimer: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, clearTimer: id => { timers[id - 1] = null; },
    onPause: until => pauses.push(until),
  });
  let answered = 0;
  /** Asks for a, b, c…; what comes of each goes into `results`. */
  const ask = async (...urls) => {
    for (const url of urls) requests.fetch(url, { method: 'GET' }).then(async r => results.push([url, r.ok ? await r.json() : r.status]), err => results.push([url, err.code || err.message]));
    await settle();
  };
  const answer = async (...answers) => { for (const a of answers) { const { resolve, reject } = sent[answered++]; if (a instanceof Error) reject(a); else resolve(a); await settle(); } };
  return { requests, sent, results, timers, pauses, clock, storage, ask, answer, urls: () => sent.map(s => s.url) };
}

test('at most four at once, in the order they were asked for', async () => {
  const t = setup();
  await t.ask('a', 'b', 'c', 'd', 'e', 'f');
  assert.deepEqual(t.urls(), ['a', 'b', 'c', 'd']);
  assert.deepEqual(t.sent[0].opts, { method: 'GET' });
  await t.answer(ok({ n: 1 }));
  assert.deepEqual([t.urls().length, t.results], [5, [['a', { n: 1 }]]]);
  await t.answer(ok(), ok(), ok(), ok(), ok());
  assert.equal(t.results.length, 6);
});

test('what the user is waiting for goes before the others', async () => {
  const t = setup();
  await t.ask('a', 'b', 'c', 'd', 'e');
  t.requests.fetch('now', {}, { isUrgent: true });
  await t.answer(ok(), ok());
  assert.deepEqual(t.urls(), ['a', 'b', 'c', 'd', 'now', 'e']);
});

test('429 or 503: a pause at once, nothing more is sent, and what waits is told until when', async () => {
  for (const status of [429, 503]) {
    const t = setup();
    await t.ask('a', 'b', 'c', 'd', 'e');
    await t.answer(refused(status));
    await t.ask('f');
    assert.deepEqual([t.urls(), t.results], [['a', 'b', 'c', 'd'], [['a', status], ['e', 'paused'], ['f', 'paused']]]);
    const err = await t.requests.fetch('g').catch(e => e);
    assert.deepEqual([err.until, t.pauses], [t.clock.now + 30_000, [t.clock.now + 30_000]]);
    await t.answer(ok(), ok(), refused(status)); // sent before the pause: they neither end nor lengthen it
    assert.equal((await t.requests.fetch('g').catch(e => e)).until, err.until);
  }
});

test('Retry-After is respected, in seconds or as a date, but not beyond an hour', async () => {
  for (const [header, ms] of [['120', 120_000], ['5', 30_000], [new Date(1_000_000 + 90_000).toUTCString(), 90_000], ['999999', 3_600_000], ['soon', 30_000]]) {
    const t = setup();
    await t.ask('a');
    await t.answer(refused(429, header));
    assert.equal(t.pauses[0] - t.clock.now, ms, header);
  }
});

test('three other failures in a row make a pause; an answer between them starts the count again', async () => {
  const t = setup();
  await t.ask('a', 'b', 'c', 'd');
  await t.answer(new TypeError('offline'), refused(500), ok(), refused(403));
  await t.ask('e');
  await t.answer(page);
  assert.deepEqual([t.pauses.length, t.results.map(r => r[1])], [0, ['offline', 500, {}, 403, 'Crowdin sent a page instead of data']]);
  await t.ask('f');
  await t.answer(refused(502));
  assert.equal(t.pauses.length, 1);
});

test('"not found" is an answer like any other', async () => {
  const t = setup();
  await t.ask('a', 'b', 'c', 'd');
  await t.answer(refused(404), refused(400), refused(404), refused(404));
  assert.deepEqual([t.pauses, t.results.map(r => r[1])], [[], [404, 400, 404, 404]]);
});

test('after a pause one request goes first: if it is answered the others follow, and the next pause is short again', async () => {
  const t = setup();
  await t.ask('a');
  await t.answer(refused(429));
  t.clock.now += 30_000;
  await settle();
  assert.deepEqual(t.urls(), ['a']); // nothing by itself
  await t.ask('b', 'c', 'd');
  assert.deepEqual(t.urls(), ['a', 'b']);
  await t.answer(ok());
  assert.deepEqual(t.urls(), ['a', 'b', 'c', 'd']);
  await t.answer(refused(429));
  assert.equal(t.pauses[1] - t.clock.now, 30_000);
});

test('if that one fails, whatever the reason, the pause doubles, up to ten minutes', async () => {
  const t = setup(), lengths = [];
  await t.ask('a');
  await t.answer(refused(429));
  for (let i = 0; i < 6; i++) {
    t.clock.now = t.pauses.at(-1);
    await t.ask(`b${i}`, `c${i}`);
    await t.answer(refused(500));
    lengths.push((t.pauses.at(-1) - t.clock.now) / 1000);
  }
  assert.deepEqual(lengths, [60, 120, 240, 480, 600, 600]);
  assert.equal(t.sent.length, 7); // one try per pause
});

test('all tabs keep to a pause, and go on together', async () => {
  const storage = store(), clock = { now: 1_000_000 }, one = setup({ storage, clock }), two = setup({ storage, clock });
  await one.ask('a');
  await one.answer(refused(429));
  await two.ask('b');
  assert.deepEqual([two.urls(), two.results], [[], [['b', 'paused']]]);
  clock.now += 30_000;
  await two.ask('c');
  await two.answer(ok());
  await one.ask('d', 'e');
  assert.deepEqual([one.urls(), storage.kept.size], [['a', 'd', 'e'], 0]);
});

test('storage that is blocked or holds nonsense: each tab for itself', async () => {
  const blocked = () => { throw new Error('blocked'); };
  const t = setup({ storage: { getItem: blocked, setItem: blocked, removeItem: blocked } });
  await t.ask('a');
  await t.answer(refused(429));
  await t.ask('b');
  assert.deepEqual(t.results[1], ['b', 'paused']);
  t.clock.now += 30_000;
  await t.ask('c');
  await t.answer(ok());
  await t.ask('d', 'e');
  assert.equal(t.sent.length, 4);
  for (const saved of ['{', '7', 'null', '{"until":"x"}', `{"until":${1_000_000 + 9e9},"ms":30000}`]) { // the last: the clock was wrong
    const storage = store();
    storage.setItem(crowdinRequests.PAUSE_KEY, saved);
    const s = setup({ storage });
    await s.ask('a', 'b');
    assert.equal(s.sent.length, 2, saved);
  }
});

test('a request without an answer gives up after 20 s, and makes room', async () => {
  const t = setup();
  await t.ask('a', 'b', 'c', 'd', 'e');
  assert.equal(t.timers[0].ms, 20_000);
  t.timers[0].fn();
  await settle();
  assert.deepEqual([t.urls().length, t.results], [5, [['a', 'Crowdin didn\'t answer']]]);
  await t.answer(ok()); // too late
  assert.equal(t.results.length, 1);
  await t.answer(ok());
  assert.equal(t.timers[1], null); // answered: nothing left behind
});
