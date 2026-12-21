// Plays one decoded voice line through Web Audio: play/pause, seek, position, change notifications.
(function (root) {
  'use strict';
  const NS = (root.CoMPL = root.CoMPL || {});

  function defaultContext() {
    const Ctor = root.AudioContext || root.webkitAudioContext;
    return new Ctor();
  }

  /**
   * @param {() => AudioContext} [createContext]  called lazily on the first play (a user gesture)
   */
  function createPlaybackEngine(createContext = defaultContext) {
    let ctx = null;
    let decoded = null;       // {sampleRate, channels: Float32Array[], length}
    let audioBuffer = null;   // built from `decoded` on first play
    let source = null;
    let startedAt = 0;        // ctx.currentTime at which position 0 would have played
    let offset = 0;           // position while paused
    let playing = false;
    const listeners = new Set();

    const duration = () => (decoded ? decoded.length / decoded.sampleRate : 0);
    const emit = () => listeners.forEach(fn => { try { fn(); } catch (e) { console.error(e); } });

    function position() {
      if (!playing) return offset;
      return Math.min(duration(), Math.max(0, ctx.currentTime - startedAt));
    }

    function stopSource() {
      if (!source) return;
      const old = source;
      source = null;
      old.onended = null;
      try { old.stop(); } catch (_) { /* already stopped */ }
    }

    function startSource(from) {
      if (!ctx) ctx = createContext();
      if (ctx.state === 'suspended' && ctx.resume) ctx.resume();
      if (!audioBuffer) {
        audioBuffer = ctx.createBuffer(decoded.channels.length, decoded.length, decoded.sampleRate);
        decoded.channels.forEach((data, ch) => audioBuffer.copyToChannel(data, ch));
      }
      const src = ctx.createBufferSource();
      src.buffer = audioBuffer;
      src.connect(ctx.destination);
      src.onended = () => {
        if (src !== source) return; // a stopped or replaced source
        source = null;
        playing = false;
        offset = 0;
        emit();
      };
      source = src;
      startedAt = ctx.currentTime - from;
      src.start(0, from);
      playing = true;
    }

    function load(next) {
      stopSource();
      decoded = next;
      audioBuffer = null;
      offset = 0;
      playing = false;
      emit();
    }

    function unload() {
      load(null);
    }

    function play() {
      if (!decoded || playing) return;
      if (offset >= duration()) offset = 0;
      startSource(offset);
      emit();
    }

    function pause() {
      if (!playing) return;
      offset = position();
      stopSource();
      playing = false;
      emit();
    }

    function seek(seconds) {
      if (!decoded) return;
      const to = Math.min(duration(), Math.max(0, Number(seconds) || 0));
      if (playing) {
        stopSource();
        startSource(to);
      } else {
        offset = to;
      }
      emit();
    }

    return {
      load,
      unload,
      play,
      pause,
      toggle: () => (playing ? pause() : play()),
      seek,
      get duration() { return duration(); },
      get position() { return position(); },
      get playing() { return playing; },
      onChange(fn) {
        listeners.add(fn);
        return () => listeners.delete(fn);
      },
    };
  }

  const api = { createPlaybackEngine };
  NS.playback = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
