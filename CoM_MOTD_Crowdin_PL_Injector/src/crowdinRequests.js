// The way to Crowdin for everything the extension asks for: a few requests at a time, and a pause when Crowdin turns them
// away. All tabs keep to a pause. Nothing is ever sent by a timer: after a pause the next request the user causes goes
// first and alone, and the others follow if it is answered.
(function (root) {
  'use strict';
  const NS = (root.CoMPL = root.CoMPL || {});

  const AT_ONCE = 4;
  const GIVE_UP_MS = 20 * 1000;
  const FAILURES = 3;                    // in a row, of any kind, before a pause
  const FIRST_PAUSE_MS = 30 * 1000;      // each one that doesn't help is followed by one twice as long
  const LONGEST_PAUSE_MS = 10 * 60 * 1000;
  const LONGEST_ASKED_MS = 60 * 60 * 1000; // for what Crowdin itself asks for
  const PAUSE_KEY = 'CoM_MOTD_PL.pause';
  const TOO_MANY = [429, 503], FAILED = status => status === 401 || status === 403 || status >= 500;

  /**
   * @param {object} deps
   * @param {Function} deps.fetchFn
   * @param {Storage} deps.storage                    localStorage, which the tabs share
   * @param {() => number} [deps.now]
   * @param {(fn: Function, ms: number) => any} [deps.setTimer]
   * @param {(id: any) => void} [deps.clearTimer]
   * @param {(until: number) => void} [deps.onPause]
   */
  function create({ fetchFn, storage, now = Date.now, setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = id => clearTimeout(id), onPause = () => {} }) {
    const NONE = { until: 0, ms: 0 };
    const waiting = [];
    let running = 0, failures = 0;
    let own = NONE, isShared = true; // own: used only if the storage is blocked

    /** The last pause, over or not. `ms` is its length, 0 once a request has been answered since. */
    function lastPause() {
      let pause = own;
      if (isShared) {
        try { pause = JSON.parse(storage.getItem(PAUSE_KEY)) || NONE; } catch (_) { pause = NONE; }
      }
      const isUsable = Number.isFinite(pause.until) && Number.isFinite(pause.ms) && pause.until - now() <= LONGEST_ASKED_MS;
      return isUsable ? pause : NONE;
    }
    function keepPause(pause) {
      own = pause;
      try {
        if (pause === NONE) storage.removeItem(PAUSE_KEY); else storage.setItem(PAUSE_KEY, JSON.stringify(pause));
        isShared = true;
      } catch (_) { isShared = false; }
    }

    function startPause(askedMs = 0) {
      const ms = Math.min(LONGEST_PAUSE_MS, Math.max(FIRST_PAUSE_MS, lastPause().ms * 2));
      const until = now() + Math.max(ms, Math.min(LONGEST_ASKED_MS, askedMs));
      failures = 0;
      keepPause({ until, ms });
      onPause(until);
    }

    /** What Crowdin asks for in "Retry-After": seconds, or a date. */
    function askedPause(res) {
      const value = (res.headers && res.headers.get('Retry-After')) || '';
      const ms = /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - now();
      return ms > 0 ? ms : 0;
    }

    async function send(url, opts) {
      const res = await fetchFn(url, opts);
      if (!res.ok) return { res };
      try { return { res, body: await res.json() }; } catch (_) { throw new Error('Crowdin sent a page instead of data'); } // most likely to log in
    }

    function orGiveUp(work) {
      let timer = null;
      const late = new Promise((_, reject) => { timer = setTimer(() => reject(new Error('Crowdin didn\'t answer')), GIVE_UP_MS); });
      return Promise.race([work, late]).finally(() => clearTimer(timer));
    }

    async function run({ url, opts, resolve, reject }) {
      const startedAt = now();
      let answer = null, error = null;
      running++;
      try { answer = await orGiveUp(send(url, opts)); } catch (err) { error = err; }
      running--;
      const pause = lastPause();
      if (startedAt >= pause.until) { // else it was sent before the pause, and says nothing about it
        if (answer && TOO_MANY.includes(answer.res.status)) startPause(askedPause(answer.res));
        else if (error || FAILED(answer.res.status)) { if (++failures >= FAILURES || pause.ms) startPause(); }
        else { failures = 0; if (pause.ms) keepPause(NONE); }
      }
      if (error) reject(error); else resolve({ ok: answer.res.ok, status: answer.res.status, json: async () => answer.body });
      next();
    }

    function next() {
      while (waiting.length) {
        const { until, ms } = lastPause();
        if (now() < until) {
          for (const { reject } of waiting.splice(0)) reject(Object.assign(new Error('Crowdin turned requests away, so none are sent for a while'), { code: 'paused', until }));
          return;
        }
        if (running >= (ms ? 1 : AT_ONCE)) return;
        run(waiting.shift());
      }
    }

    return {
      /**
       * Like fetch, for JSON. Rejects without asking during a pause, with `code: 'paused'` and `until`.
       * @param {{isUrgent?: boolean}} [how]  isUrgent: goes before the others, because the user is waiting for it
       */
      fetch: (url, opts, { isUrgent = false } = {}) => new Promise((resolve, reject) => {
        waiting[isUrgent ? 'unshift' : 'push']({ url, opts, resolve, reject });
        next();
      }),
    };
  }

  const api = { create, PAUSE_KEY };
  NS.crowdinRequests = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
