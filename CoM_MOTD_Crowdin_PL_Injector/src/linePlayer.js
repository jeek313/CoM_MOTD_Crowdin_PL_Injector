// Plays one line of a list at a time: pressing it again pauses, pressing another one stops it. Used by the Dialogue
// section and by Side-by-Side, each with its own playback engine.
(function (root) {
  'use strict';
  const NS = (root.CoMPL = root.CoMPL || {});
  const util = NS.util || require('./util.js');
  const messages = NS.messages || require('./messages.js');

  const LOG = '[CoM_MOTD_Crowdin_PL_Injector]';

  /**
   * @param {object} deps
   * @param {object} deps.engine                       from playback
   * @param {(key: string, voice: number|null) => Promise<object|null>} deps.loadAudio
   * @param {() => void} deps.onPlay                   a line is about to play
   * @param {() => void} deps.onChange                 what plays has changed
   * @param {(fraction: number) => void} deps.onProgress  how much of the line `id` has been heard; 0 when it stops
   * @param {(fn: () => void) => void} deps.frame      requestAnimationFrame
   */
  function create({ engine, loadAudio, onPlay, onChange, onProgress, frame }) {
    const guard = util.createLatestGuard();
    let line = null; // {id, voice, isLoaded}
    let isTicking = false;

    function stop() {
      guard.next();
      if (!line) return;
      onProgress(0);
      line = null;
      engine.unload();
    }

    function start() { onPlay(); engine.play(); }

    /**
     * Plays a line, or pauses it, or goes on with it.
     * @param {string} id  the row it is in
     * @returns {Promise<object|null>} what to tell the user if it can't be played, in the player's status format
     */
    async function toggle(key, voice, id = key) {
      if (line && line.isLoaded && line.id === id && line.voice === voice) {
        if (engine.playing) engine.pause(); else start();
        return null;
      }
      stop();
      const token = guard.next(), next = line = { id, voice, isLoaded: false };
      try {
        const decoded = await loadAudio(key, voice);
        if (!guard.isCurrent(token) || !decoded) return null;
        next.isLoaded = true;
        engine.load(decoded);
        start();
        return null;
      } catch (err) {
        if (!guard.isCurrent(token)) return null;
        console.warn(LOG, `could not play ${key}`, err);
        return err && err.code === 'stale' ? messages.status.stale() : messages.status.playError(key, err);
      }
    }

    function tick() {
      isTicking = engine.playing;
      if (line) onProgress(engine.position / engine.duration || 0); // also once after it has stopped: at the end it starts anew
      if (isTicking) frame(tick);
    }
    engine.onChange(() => {
      onChange();
      if (engine.playing && !isTicking) { isTicking = true; frame(tick); }
    });

    return {
      toggle,
      stop,
      pause: () => engine.pause(),
      /** Pauses; a line that is still loading won't start. */
      rest() { if (line && !line.isLoaded) stop(); else engine.pause(); },
      /** The row whose line is loading, playing or paused. */
      get id() { return line ? line.id : null; },
      get isPlaying() { return !!line && engine.playing; },
    };
  }

  const api = { create };
  NS.linePlayer = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
