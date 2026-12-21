// The player box: Polish line, play/pause, seek bar, time, voice switcher, file name, status.
// Lives in a shadow root so Crowdin's CSS and ours never mix. Controls never take focus,
// so typing in Crowdin's translation box is never interrupted.
// The one exception is the Polish text: it stays in the page (slotted into the box), so glossary terms
// marked in it get Crowdin's own styling and hover card, as in the English line.
(function (root) {
  'use strict';
  const NS = (root.CoMPL = root.CoMPL || {});
  const util = NS.util || require('./util.js');
  const messages = NS.messages || require('./messages.js');
  const termMarks = NS.termMarks || require('./termMarks.js');

  const HOST_ID = 'com-motd-pl-injector';

  const CSS = `
    :host { all: initial; display: block; box-sizing: border-box; margin: 8px 0; }
    :host([hidden]) { display: none; }
    :host {
      --bg: #f6f7f9; --border: #dcdfe4; --text: #1f2329; --muted: #6b7280;
      --accent: #2f6fde; --track: #d5d9e0; --btn: #ffffff; --btn-hover: #eef1f5; --warn: #9a5b00;
    }
    :host([data-theme="dark"]) {
      --bg: #22262c; --border: #3a3f47; --text: #e6e8eb; --muted: #9aa1ab;
      --accent: #6ea0ff; --track: #454b55; --btn: #2c3138; --btn-hover: #363c45; --warn: #f0b35a;
    }
    * { box-sizing: border-box; }
    .box {
      font: 13px/1.4 -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      color: var(--text); background: var(--bg); border: 1px solid var(--border); border-radius: 6px;
      padding: 8px 10px; display: flex; flex-direction: column; gap: 6px; min-width: 0;
    }
    .pl { display: flex; gap: 8px; align-items: baseline; user-select: text; -webkit-user-select: text; }
    .pl-label { font-weight: 600; font-size: 11px; color: var(--muted); flex: none; }
    .pl-text { white-space: pre-wrap; overflow-wrap: anywhere; min-width: 0; }
    .pl-text.dim { color: var(--muted); font-style: italic; }
    .controls { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; }
    .main-row { display: flex; align-items: center; gap: 10px; flex: 1 1 220px; min-width: 0; }
    button {
      font: inherit; color: var(--text); background: var(--btn); border: 1px solid var(--border);
      border-radius: 4px; padding: 2px 8px; cursor: pointer; line-height: 1.4;
    }
    button:hover:not(:disabled) { background: var(--btn-hover); }
    button:disabled { opacity: .45; cursor: default; }
    .play { width: 30px; height: 26px; padding: 0; flex: none; font-size: 12px; }
    .bar { position: relative; flex: 1 1 auto; min-width: 60px; height: 18px; cursor: pointer; }
    .bar.disabled { cursor: default; opacity: .45; }
    .track, .fill { position: absolute; left: 0; top: 7px; height: 4px; border-radius: 2px; }
    .track { right: 0; background: var(--track); }
    .fill { width: 0; background: var(--accent); }
    .head {
      position: absolute; top: 3px; left: 0; width: 12px; height: 12px; margin-left: -6px;
      border-radius: 50%; background: var(--accent);
    }
    .time { font-variant-numeric: tabular-nums; color: var(--muted); flex: none; white-space: nowrap; }
    .voices { display: flex; align-items: center; gap: 4px; flex: none; position: relative; }
    .voices[hidden] { display: none; }
    .voice-btn { padding: 2px 6px; }
    .voice-menu {
      position: absolute; top: 100%; right: 0; z-index: 10; margin-top: 4px; padding: 6px;
      background: var(--bg); border: 1px solid var(--border); border-radius: 6px;
      display: grid; grid-template-columns: repeat(6, auto); gap: 4px; max-height: 220px; overflow-x: hidden; overflow-y: auto;
      box-shadow: 0 4px 14px rgba(0,0,0,.18);
    }
    .voice-menu[hidden] { display: none; }
    .voice-menu button.current { border-color: var(--accent); color: var(--accent); }
    .file { color: var(--muted); font-size: 12px; overflow-wrap: anywhere; }
    .file[hidden] { display: none; }
    .speaker { color: var(--text); font-weight: 600; }
    .speaker:empty, .speaker:empty + .sep { display: none; }
    .status { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; color: var(--warn); }
    .status[hidden] { display: none; }
    .status a { color: var(--accent); }
    .status .msg { overflow-wrap: anywhere; }
  `;

  function el(doc, tag, cls, text) {
    const node = doc.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  /** Controls must never take focus away from Crowdin's textarea. */
  function noFocus(node) {
    node.tabIndex = -1;
    node.addEventListener('mousedown', e => e.preventDefault());
    return node;
  }

  /**
   * @param {Document} doc
   * @param {{onToggle: Function, onSeek: (fraction: number) => void, onVoiceStep: (delta: number) => void,
   *          onVoicePick: (voice: number) => void, onAction: (id: string) => void}} handlers
   */
  function createPlayerUi(doc, handlers) {
    const stale = doc.getElementById(HOST_ID);
    if (stale) stale.remove();

    const host = el(doc, 'div');
    host.id = HOST_ID;
    const shadow = host.attachShadow({ mode: 'open' });
    const style = el(doc, 'style', null, CSS);
    const box = el(doc, 'div', 'box');

    // Polish line: the text itself lives in the page (plPage), shown through a slot.
    const pl = el(doc, 'div', 'pl');
    const plText = el(doc, 'span', 'pl-text dim');
    const slot = el(doc, 'slot');
    slot.name = 'pl';
    plText.append(slot);
    pl.append(el(doc, 'span', 'pl-label', 'PL'), plText);
    const plPage = el(doc, 'span', null, 'Loading Polish text…');
    plPage.slot = 'pl';
    host.append(plPage);

    // Controls: play, bar, time, voice switcher
    const controls = el(doc, 'div', 'controls');
    const mainRow = el(doc, 'div', 'main-row');
    const play = noFocus(el(doc, 'button', 'play', '▶'));
    play.type = 'button';
    play.setAttribute('aria-label', 'Play');
    play.addEventListener('click', () => handlers.onToggle());

    const bar = noFocus(el(doc, 'div', 'bar'));
    const fill = el(doc, 'div', 'fill');
    const head = el(doc, 'div', 'head');
    bar.append(el(doc, 'div', 'track'), fill, head);
    bar.setAttribute('role', 'slider');
    bar.setAttribute('aria-label', 'Seek');

    const time = el(doc, 'span', 'time', '0:00 / 0:00');
    mainRow.append(play, bar, time);

    const voices = el(doc, 'div', 'voices');
    voices.hidden = true;
    const prev = noFocus(el(doc, 'button', 'voice-step', '‹'));
    const next = noFocus(el(doc, 'button', 'voice-step', '›'));
    const voiceBtn = noFocus(el(doc, 'button', 'voice-btn', ''));
    const voiceMenu = el(doc, 'div', 'voice-menu');
    voiceMenu.hidden = true;
    [prev, next, voiceBtn].forEach(b => { b.type = 'button'; });
    prev.setAttribute('aria-label', 'Previous voice');
    next.setAttribute('aria-label', 'Next voice');
    prev.addEventListener('click', () => { voiceMenu.hidden = true; handlers.onVoiceStep(-1); });
    next.addEventListener('click', () => { voiceMenu.hidden = true; handlers.onVoiceStep(1); });
    voiceBtn.addEventListener('click', () => { voiceMenu.hidden = !voiceMenu.hidden; });
    voices.append(prev, voiceBtn, next, voiceMenu);
    controls.append(mainRow, voices);

    const file = el(doc, 'div', 'file');
    const speaker = el(doc, 'span', 'speaker');
    const fileName = el(doc, 'span', 'fname');
    file.append(speaker, el(doc, 'span', 'sep', ' · '), fileName);
    file.hidden = true;
    const statusLine = el(doc, 'div', 'status');
    statusLine.hidden = true;

    const fileInput = el(doc, 'input');
    fileInput.type = 'file';
    fileInput.multiple = true;
    fileInput.accept = '.mod';
    fileInput.hidden = true;

    box.append(pl, controls, file, statusLine, fileInput);
    shadow.append(style, box);

    // The player sits inside Crowdin's own panels: keep its clicks away from Crowdin's handlers.
    for (const type of ['mousedown', 'mouseup', 'click', 'dblclick', 'pointerdown', 'pointerup']) {
      host.addEventListener(type, e => e.stopPropagation());
    }

    // Close the voice menu on any click outside it.
    doc.addEventListener('mousedown', e => {
      if (!voiceMenu.hidden && !e.composedPath().includes(voices)) voiceMenu.hidden = true;
    }, true);

    // Seeking: click or drag on the bar.
    let enabled = false;
    let dragging = false;
    const fractionAt = clientX => {
      const r = bar.getBoundingClientRect();
      return r.width > 0 ? Math.min(1, Math.max(0, (clientX - r.left) / r.width)) : 0;
    };
    bar.addEventListener('mousedown', e => {
      if (!enabled || e.button !== 0) return;
      dragging = true;
      handlers.onSeek(fractionAt(e.clientX));
    });
    // Capture phase, so a release over the player itself (whose events stop at the host) still ends the drag.
    doc.addEventListener('mousemove', e => { if (dragging) handlers.onSeek(fractionAt(e.clientX)); }, true);
    doc.addEventListener('mouseup', () => { dragging = false; }, true);

    let line = null;
    let polish = { text: null, state: 'loading' };
    let terms = [];

    /** A copy of one of Crowdin's term marks around the matching Polish word(s). */
    function termCopy(segment) {
      const span = doc.createElement('span');
      for (const [name, value] of segment.term.attrs) {
        try { span.setAttribute(name, value); } catch (_) { /* skip a name the DOM won't take */ }
      }
      span.setAttribute('data-com-motd-copy', '');
      span.textContent = segment.text;
      return span;
    }

    let look = null; // the English text's font and colour, copied onto the Polish text

    function applyLook(ok) {
      const s = plPage.style;
      for (const k of ['fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing']) s[k] = (look && look[k]) || '';
      // The loading / unavailable notes keep the box's own muted italic look.
      s.fontStyle = (ok && look && look.fontStyle) || '';
      s.color = (ok && look && look.color) || '';
    }

    function renderPolish() {
      const ok = polish.state === 'ok' && !!polish.text;
      plText.classList.toggle('dim', !ok);
      applyLook(ok);
      if (!ok) {
        plPage.textContent = polish.state === 'loading' ? 'Loading Polish text…' : messages.POLISH_UNAVAILABLE;
        return;
      }
      plPage.replaceChildren(...termMarks.segments(polish.text, terms)
        .map(s => (s.term ? termCopy(s) : doc.createTextNode(s.text))));
    }

    const ui = {
      host,
      fileInput,

      setPolish(text, state) {
        polish = { text, state };
        renderPolish();
      },

      /** Glossary terms Crowdin marked in the English line, to mark in the Polish line too. */
      setTerms(next) {
        terms = next || [];
        renderPolish();
      },

      /** The English text's font and colour ({fontFamily, fontSize, …, color} or null), for the Polish text. */
      setTextStyle(next) {
        look = next || null;
        renderPolish();
      },

      setLine(next) {
        line = next;
        voiceMenu.hidden = true;
        voiceMenu.replaceChildren();
        file.hidden = !next;
        fileName.textContent = next ? next.fileName : '';
        ui.setSpeaker(null);
        const list = next && next.voices && next.voices.length >= 2 ? next.voices : null;
        voices.hidden = !list;
        if (!list) return;
        const idx = Math.max(0, list.indexOf(next.voice));
        voiceBtn.textContent = `Voice ${next.voice} (${idx + 1}/${list.length}) ▾`;
        for (const v of list) {
          const b = noFocus(el(doc, 'button', v === next.voice ? 'current' : '', String(v)));
          b.type = 'button';
          b.addEventListener('click', () => { voiceMenu.hidden = true; handlers.onVoicePick(v); });
          voiceMenu.append(b);
        }
      },

      /** Who speaks the line: {text, title} (title shows on hover) or null. */
      setSpeaker(info) {
        speaker.textContent = info ? info.text : '';
        speaker.title = info && info.title ? info.title : '';
      },

      setTime(position, duration) {
        time.textContent = `${util.formatTime(position)} / ${util.formatTime(duration)}`;
        const pct = duration > 0 ? Math.min(100, Math.max(0, (position / duration) * 100)) : 0;
        fill.style.width = pct + '%';
        head.style.left = pct + '%';
        bar.setAttribute('aria-valuenow', String(Math.round(pct)));
      },

      setPlaying(playing) {
        play.textContent = playing ? '❚❚' : '▶';
        play.setAttribute('aria-label', playing ? 'Pause' : 'Play');
      },

      setControlsEnabled(on) {
        enabled = !!on;
        play.disabled = !enabled;
        bar.classList.toggle('disabled', !enabled);
        if (!enabled) dragging = false;
      },

      setStatus(status) {
        statusLine.replaceChildren();
        statusLine.hidden = !status;
        if (!status) return;
        statusLine.append(el(doc, 'span', 'msg', status.message));
        if (status.link) {
          const a = el(doc, 'a', null, status.link.label);
          a.href = status.link.href;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          a.tabIndex = -1;
          statusLine.append(a);
        }
        for (const action of status.actions || []) {
          const b = noFocus(el(doc, 'button', 'action', action.label));
          b.type = 'button';
          b.addEventListener('click', () => handlers.onAction(action.id));
          statusLine.append(b);
        }
      },

      setTheme(theme) {
        host.setAttribute('data-theme', theme === 'dark' ? 'dark' : 'light');
      },

      get line() { return line; },
    };
    return ui;
  }

  const api = { HOST_ID, createPlayerUi };
  NS.playerUi = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
