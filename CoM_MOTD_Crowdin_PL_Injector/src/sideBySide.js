// Runs the player in Crowdin's Side-by-Side list: what each row shows, and which Polish texts and names are asked for.
// Only rows on screen ask, a few at a time, and never by themselves again after a failure.
(function (root) {
  'use strict';
  const NS = (root.CoMPL = root.CoMPL || {});
  const messages = NS.messages || require('./messages.js');
  const linePlayer = NS.linePlayer || require('./linePlayer.js');

  const AT_ONCE = 4; // the others wait here, where they can still be left out

  /**
   * @param {object} deps
   * @param {(handlers: object) => object} deps.createUi             see sideBySideUi.create
   * @param {(id: string) => Promise<string|null>} deps.polishOf     from polishText
   * @param {object} deps.names                                      from characterNames
   * @param {object} deps.engine                                     from playback, its own
   * @param {(key: string) => {voice: number|null}[]} deps.resolve   the recordings of a string: several for a line many characters share
   * @param {(key: string) => boolean} deps.isSpoken                 whether the scripts say it
   * @param {(key: string) => object|null} deps.speakerOf
   * @param {(voice: number) => string} deps.voiceTitle
   * @param {(key: string, voice: number|null) => Promise<object|null>} deps.loadAudio
   * @param {() => (number|null)} deps.lastVoice
   * @param {(voice: number) => void} deps.saveVoice
   * @param {(source: Element) => object[]} deps.termsIn             from crowdinPage
   * @param {() => void} deps.onPlay                                 a line here starts playing
   * @param {(fn: () => void) => void} deps.frame                    requestAnimationFrame
   */
  function create({ createUi, polishOf, names, engine, resolve, isSpoken, speakerOf, voiceTitle, loadAudio, lastVoice, saveVoice, termsIn, onPlay, frame }) {
    let rows = null;           // string's ID -> its row, while the list is shown
    let isReady = false;       // the game files have been read
    let isDrawing = false;
    const seen = new Set();    // IDs of rows on screen
    const texts = new Map();   // string's ID -> Polish text, null when there is none
    const failed = new Set(), asking = new Set(); // IDs whose Polish couldn't be had, or is on its way
    let problem = null;        // {id, message}: a recording that couldn't be played

    const ui = createUi({ onPlay: play, onVoice, onSeen, onHidden: id => seen.delete(id) });
    const player = linePlayer.create({ engine, loadAudio, onPlay, frame, onChange: drawSoon, onProgress: fraction => ui.setProgress(player.id, fraction) });

    // ---- drawing ----

    const chosen = entries => messages.chooseEntry(entries, lastVoice());

    function playState({ id, key }, entries) {
      const { PLAY, PAUSE, NO_RECORDING, SETUP } = messages.sideBySide;
      if (!isReady) return messages.looksSpoken(key) ? ['disabled', SETUP] : ['none', ''];
      if (!entries.length) return isSpoken(key) ? ['disabled', NO_RECORDING] : ['none', ''];
      if (player.isPlaying && player.id === id) return ['playing', PAUSE];
      const [{ voice }] = entries, whose = entries.length === 1 && voice != null ? [`Voice ${voice}`, voiceTitle(voice)] : []; // such a row has no name
      return ['ready', [PLAY, ...whose].filter(Boolean).join(' · ')];
    }

    function stateOf(row) {
      const { id, key, source } = row, entries = resolve(key), isShared = entries.length > 1, [state, playTitle] = playState(row, entries);
      const who = isShared ? null : speakerOf(key);
      return {
        play: state, playTitle,
        names: who ? names.of(who) : null,
        polish: failed.has(id) ? null : texts.get(id),
        terms: termsIn(source),
        voices: isShared ? { list: entries.map(e => e.voice), current: chosen(entries).voice, titles: Object.fromEntries(entries.map(e => [e.voice, voiceTitle(e.voice)])) } : null,
        problem: problem && problem.id === id ? problem.message : null,
      };
    }

    function draw() { if (rows) for (const row of rows.values()) ui.setRow(row.id, stateOf(row)); }

    /** Draws once for everything that arrives until the next frame. */
    function drawSoon() {
      if (isDrawing) return;
      isDrawing = true;
      frame(() => { isDrawing = false; draw(); });
    }

    // ---- Polish texts and names ----

    function askPolish() {
      for (const id of seen) {
        if (asking.size >= AT_ONCE) return;
        if (texts.has(id) || failed.has(id) || asking.has(id)) continue;
        asking.add(id);
        polishOf(id).then(text => texts.set(id, text), () => failed.add(id)).then(() => { asking.delete(id); drawSoon(); askPolish(); });
      }
    }

    function askNames(ids) {
      const people = [...ids].map(id => rows.get(id)).map(row => row && resolve(row.key).length < 2 && speakerOf(row.key)).filter(Boolean);
      if (people.length) names.load(people).then(isNew => { if (isNew) drawSoon(); });
    }

    function onSeen(id) {
      seen.add(id);
      if (failed.delete(id)) drawSoon();
      askPolish();
      askNames([id]);
    }

    // ---- playing ----

    async function play(id) {
      const { key } = rows.get(id), entries = resolve(key);
      if (!entries.length) return;
      problem = null;
      const failure = await player.toggle(key, chosen(entries).voice, id);
      if (failure) problem = { id, message: failure.message };
      drawSoon();
    }

    function onVoice(id, voice) {
      const isSame = chosen(resolve(rows.get(id).key)).voice === voice;
      saveVoice(voice);
      if (!(isSame && player.isPlaying && player.id === id)) play(id);
      drawSoon(); // the other rows with voices offer it too
    }

    return {
      ui,
      /** @param {object[]|null} next  from crowdinPage.readRows; null when Side-by-Side isn't shown */
      sync(next) {
        const isShown = ui.update(next);
        const isGone = !isShown || (player.id !== null && !next.some(r => r.id === player.id));
        if (isGone) player.stop();
        rows = isShown ? new Map(next.map(r => [r.id, r])) : null;
        if (!isShown) { seen.clear(); problem = null; }
        draw();
      },
      /** @param {boolean} next  whether the game files have been read; again when who speaks is known */
      setReady(next) {
        isReady = next;
        if (!isReady) player.stop();
        if (!rows) return;
        askNames(seen);
        draw();
      },
      /** The user goes on: what couldn't be had is asked for again. */
      retry() {
        if (!rows) return;
        for (const id of seen) failed.delete(id);
        askPolish();
        askNames(seen);
        drawSoon();
      },
      pause: () => player.pause(),
      get active() { return rows !== null; },
    };
  }

  const api = { create };
  NS.sideBySide = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
