// The player: the Polish line (starting exactly under the English text), then one compact row ("PL", play,
// seek bar, time, voice switcher, speaker), then a status line when there is something to say. No box: it
// reads as a second source line under the English text.
// Lives in a shadow root so Crowdin's CSS and ours never mix, and never takes focus from Crowdin's
// translation box. The one exception is the Polish text: it stays in the page (slotted in), so glossary
// terms marked in it get Crowdin's own styling and hover card, as in the English line, and it can be selected.
(function (root) {
  'use strict';
  const NS = (root.CoMPL = root.CoMPL || {});
  const util = NS.util || require('./util.js');
  const messages = NS.messages || require('./messages.js');
  const termMarks = NS.termMarks || require('./termMarks.js');

  const HOST_ID = 'com-motd-pl-injector';
  const MAX_INDENT = 48;
  // Play and pause as drawn icons: text glyphs (▶ ❚❚) sit off-centre in a round button, by a different
  // amount in every font. The triangle's centroid is the button's centre.
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const ICON_PLAY = 'M9 6.5v11l9-5.5z';
  const ICON_PAUSE = 'M7.5 6h3v12h-3zm6 0h3v12h-3z';

  const CSS = `
    :host { all: initial; display: block; box-sizing: border-box; margin: 2px 0 10px; }
    :host([hidden]) { display: none; }
    :host {
      --text: #1f2329; --muted: #6b7280; --accent: #2f6fde; --on-accent: #fff; --track: #d5d9e0;
      --btn: #ffffff; --btn-hover: #eef1f5; --border: #dcdfe4; --warn: #9a5b00; --code: #eef1f5;
      --callout-bg: #fffbe8; --callout-border: #f0dc96;
    }
    :host([data-theme="dark"]) {
      --text: #e6e8eb; --muted: #9aa1ab; --accent: #6ea0ff; --on-accent: #10131a; --track: #454b55;
      --btn: #2c3138; --btn-hover: #363c45; --border: #3a3f47; --warn: #f0b35a; --code: #2c3138;
      --callout-bg: rgba(240, 179, 90, 0.08); --callout-border: rgba(240, 179, 90, 0.32);
    }
    * { box-sizing: border-box; }
    .box {
      font: 12px/1.4 -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; color: var(--text);
      display: flex; flex-direction: column; gap: 4px; min-width: 0;
    }
    .pl-label { flex: none; font-weight: 600; font-size: 10px; letter-spacing: .04em; color: var(--muted); }
    .pl-text { display: block; white-space: pre-wrap; overflow-wrap: anywhere; min-width: 0; user-select: text; -webkit-user-select: text; }
    .pl-text.dim { color: var(--muted); font-style: italic; }
    .controls { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; min-width: 0; }
    button {
      font: inherit; color: var(--text); background: var(--btn); border: 1px solid var(--border);
      border-radius: 4px; padding: 0 6px; height: 22px; cursor: pointer; line-height: 20px;
    }
    button:hover:not(:disabled) { background: var(--btn-hover); }
    button:disabled { opacity: .45; cursor: default; }
    .play {
      width: 24px; height: 24px; padding: 0; border: 0; border-radius: 50%; flex: none;
      background: var(--accent); color: var(--on-accent); display: inline-flex; align-items: center; justify-content: center;
    }
    .play svg { width: 16px; height: 16px; display: block; fill: currentColor; }
    .play:hover:not(:disabled) { background: var(--accent); filter: brightness(1.1); }
    .bar { position: relative; flex: 1 1 80px; max-width: 360px; min-width: 60px; height: 16px; cursor: pointer; }
    .bar.disabled { cursor: default; opacity: .45; }
    .track, .fill { position: absolute; left: 0; top: 7px; height: 3px; border-radius: 2px; }
    .track { right: 0; background: var(--track); }
    .fill { width: 0; background: var(--accent); }
    .head {
      position: absolute; top: 3px; left: 0; width: 10px; height: 10px; margin-left: -5px;
      border-radius: 50%; background: var(--accent);
    }
    .time { font-variant-numeric: tabular-nums; color: var(--muted); flex: none; white-space: nowrap; }
    .voices { display: flex; align-items: center; gap: 2px; flex: none; }
    .voices[hidden] { display: none; }
    .voice-step { padding: 0 5px; }
    .who {
      flex: 0 1 auto; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-weight: 500;
    }
    .who.file-only { color: var(--muted); font-weight: 400; }
    .voice-menu { display: flex; flex-wrap: wrap; gap: 4px; }
    .voice-menu[hidden] { display: none; }
    .voice-menu button { min-width: 30px; }
    .voice-menu button.current { border-color: var(--accent); color: var(--accent); }
    /* Status: an optional heading, the message, numbered steps, the buttons right under them (so an answer sits
       by its question), then smaller notes. A one-line note without a heading stays quiet (muted, or orange). */
    .status { display: flex; flex-direction: column; gap: 3px; max-width: 680px; color: var(--muted); overflow-wrap: anywhere; }
    .status.warn { color: var(--warn); }
    .status[hidden] { display: none; }
    /* Messages with a heading (the setup, a missing DLC) sit in a faint yellow box so they stand out. */
    .status.callout { align-self: flex-start; margin-top: 2px; padding: 8px 10px; border-radius: 6px;
      background: var(--callout-bg); border: 1px solid var(--callout-border); }
    .status .title { font-weight: 600; color: var(--text); }
    .status.warn .title { color: var(--warn); }
    .status.rich .msg, .status .steps { color: var(--text); }
    .status ol, .status ul { margin: 0; padding-left: 18px; }
    .status li + li { margin-top: 2px; }
    .status .notes { font-size: 11px; }
    .status b { font-weight: 600; }
    .status code { font: 11px/1.3 Consolas, "Cascadia Mono", Menlo, monospace; background: var(--code); padding: 0 3px; border-radius: 3px; }
    .status .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; }
    .status .title + .actions, .status .msg + .actions, .status ol + .actions { margin-top: 3px; }
    .status .actions + .notes { margin-top: 3px; }
    /* A one-line note keeps its link or button on the same line. */
    .status.inline { flex-direction: row; flex-wrap: wrap; align-items: center; column-gap: 10px; }
    .status.inline .actions { margin-top: 0; }
    .status a { color: var(--accent); }
    .status button.link { border: 0; background: none; padding: 0; height: auto; color: var(--accent); text-decoration: underline; }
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

  function icon(doc, path) {
    const svg = doc.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const p = doc.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', path);
    svg.append(p);
    return svg;
  }

  function button(doc, cls, text, label) {
    const b = noFocus(el(doc, 'button', cls, text));
    b.type = 'button';
    if (label) b.setAttribute('aria-label', label);
    return b;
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
    const plText = el(doc, 'span', 'pl-text dim');
    const slot = el(doc, 'slot');
    slot.name = 'pl';
    plText.append(slot);
    const plPage = el(doc, 'span', null, 'Loading Polish text…');
    plPage.slot = 'pl';
    host.append(plPage);

    // One row: "PL" (it's the Polish voice), play, bar, time, voice switcher, speaker. Always shown, so the player is
    // easy to spot; greyed out while nothing can play (no game folder yet, no recording, still loading).
    const controls = el(doc, 'div', 'controls');
    const plLabel = el(doc, 'span', 'pl-label', 'PL');
    plLabel.title = 'Polish text and voice line';
    const play = button(doc, 'play', null, 'Play');
    play.append(icon(doc, ICON_PLAY));
    play.addEventListener('click', () => handlers.onToggle());

    const bar = noFocus(el(doc, 'div', 'bar'));
    const fill = el(doc, 'div', 'fill');
    const head = el(doc, 'div', 'head');
    bar.append(el(doc, 'div', 'track'), fill, head);
    bar.setAttribute('role', 'slider');
    bar.setAttribute('aria-label', 'Seek');

    const time = el(doc, 'span', 'time', '0:00 / 0:00');

    const voices = el(doc, 'div', 'voices');
    voices.hidden = true;
    const prev = button(doc, 'voice-step', '‹', 'Previous voice');
    const next = button(doc, 'voice-step', '›', 'Next voice');
    const voiceBtn = button(doc, 'voice-btn', '');
    voiceBtn.title = 'All voices';
    voices.append(prev, voiceBtn, next);

    const who = el(doc, 'span', 'who');
    controls.append(plLabel, play, bar, time, voices, who);

    // The voice list opens in the flow under the row (a floating list would be cut off by Crowdin's panel).
    const voiceMenu = el(doc, 'div', 'voice-menu');
    voiceMenu.hidden = true;
    prev.addEventListener('click', () => { voiceMenu.hidden = true; handlers.onVoiceStep(-1); });
    next.addEventListener('click', () => { voiceMenu.hidden = true; handlers.onVoiceStep(1); });
    voiceBtn.addEventListener('click', () => { voiceMenu.hidden = !voiceMenu.hidden; });

    const statusLine = el(doc, 'div', 'status');
    statusLine.hidden = true;

    const fileInput = el(doc, 'input');
    fileInput.type = 'file';
    fileInput.multiple = true;
    fileInput.accept = '.mod';
    fileInput.hidden = true;

    box.append(plText, controls, voiceMenu, statusLine, fileInput);
    shadow.append(style, box);

    // The player sits inside Crowdin's own panels: keep its clicks away from Crowdin's handlers, and keep the
    // focus in the translation box — except on the Polish text, which stays selectable for copying.
    host.addEventListener('mousedown', e => {
      if (!e.composedPath().includes(plPage)) e.preventDefault();
    });
    for (const type of ['mousedown', 'mouseup', 'click', 'dblclick', 'pointerdown', 'pointerup']) {
      host.addEventListener(type, e => e.stopPropagation());
    }

    // Close the voice list on any click outside it and its button.
    doc.addEventListener('mousedown', e => {
      const path = e.composedPath();
      if (!voiceMenu.hidden && !path.includes(voiceMenu) && !path.includes(voiceBtn)) voiceMenu.hidden = true;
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
    let speaker = null;
    let polish = { text: null, state: 'loading' };
    let terms = [];
    let look = null; // the English text's font and colour, copied onto the Polish text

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

    function applyLook(ok) {
      const s = plPage.style;
      for (const k of ['fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing']) s[k] = (look && look[k]) || '';
      // The loading / unavailable notes keep their own muted italic look.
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

    /** Status text with its **bold** and `code` marks. */
    function rich(tag, cls, text) {
      const node = el(doc, tag, cls);
      for (const piece of util.markup(text)) {
        node.append(piece.bold || piece.code ? el(doc, piece.bold ? 'b' : 'code', null, piece.text) : doc.createTextNode(piece.text));
      }
      return node;
    }

    function list(tag, cls, items) {
      const node = el(doc, tag, cls);
      for (const item of items) node.append(rich('li', null, item));
      return node;
    }

    /** The speaker if known, else the file name; the file name is always in the tooltip. */
    function renderWho() {
      const fileName = line ? line.fileName : '';
      who.classList.toggle('file-only', !speaker);
      who.textContent = speaker ? speaker.text : fileName;
      who.title = speaker ? [speaker.title, fileName].filter(Boolean).join(' · ') : fileName;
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

      /** Where the English text starts, in px from the player's left edge: the Polish text starts there too. */
      setIndent(px) {
        const v = Math.max(0, Math.min(MAX_INDENT, Math.round(Number(px) || 0)));
        host.style.paddingLeft = v ? `${v}px` : '';
      },

      /** The line to play: {fileName, voices?: number[], voice?, voiceTitles?: {[voice]: string}} or null (none). */
      setLine(nextLine) {
        line = nextLine;
        speaker = null;
        voiceMenu.hidden = true;
        voiceMenu.replaceChildren();
        renderWho();
        const list = nextLine && nextLine.voices && nextLine.voices.length >= 2 ? nextLine.voices : null;
        voices.hidden = !list;
        if (!list) return;
        const idx = Math.max(0, list.indexOf(nextLine.voice));
        voiceBtn.textContent = `Voice ${nextLine.voice} (${idx + 1}/${list.length}) ▾`;
        const titles = nextLine.voiceTitles || {};
        for (const v of list) {
          const b = button(doc, v === nextLine.voice ? 'current' : '', String(v));
          if (titles[v]) b.title = titles[v];
          b.addEventListener('click', () => { voiceMenu.hidden = true; handlers.onVoicePick(v); });
          voiceMenu.append(b);
        }
      },

      /** Who speaks the line: {text, title} or null. */
      setSpeaker(info) {
        speaker = info || null;
        renderWho();
      },

      setTime(position, duration) {
        time.textContent = `${util.formatTime(position)} / ${util.formatTime(duration, { up: true })}`;
        const pct = duration > 0 ? Math.min(100, Math.max(0, (position / duration) * 100)) : 0;
        fill.style.width = pct + '%';
        head.style.left = pct + '%';
        bar.setAttribute('aria-valuenow', String(Math.round(pct)));
      },

      setPlaying(playing) {
        play.replaceChildren(icon(doc, playing ? ICON_PAUSE : ICON_PLAY));
        play.setAttribute('aria-label', playing ? 'Pause' : 'Play');
      },

      setControlsEnabled(on) {
        enabled = !!on;
        play.disabled = !enabled;
        bar.classList.toggle('disabled', !enabled);
        if (!enabled) dragging = false;
      },

      /** {message, tone?: 'info'|'warn', link?: {href, label}, actions?: [{id, label, title?, kind?: 'link'}]} or null. */
      setStatus(status) {
        statusLine.replaceChildren();
        statusLine.hidden = !status;
        if (!status) return;
        statusLine.classList.toggle('warn', status.tone === 'warn');
        const steps = status.steps || [], notes = status.notes || [];
        statusLine.classList.toggle('rich', !!status.title || steps.length > 0);
        statusLine.classList.toggle('callout', !!status.title);
        statusLine.classList.toggle('inline', !status.title && !steps.length && !notes.length);
        if (status.title) statusLine.append(rich('div', 'title', status.title));
        if (status.message) statusLine.append(rich('div', 'msg', status.message));
        if (steps.length) statusLine.append(list('ol', 'steps', steps));
        const row = el(doc, 'div', 'actions');
        for (const action of status.actions || []) {
          const b = button(doc, action.kind === 'link' ? 'action link' : 'action', action.label);
          if (action.title) b.title = action.title;
          b.addEventListener('click', () => handlers.onAction(action.id));
          row.append(b);
        }
        if (status.link) {
          const a = el(doc, 'a', null, status.link.label);
          a.href = status.link.href;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          a.tabIndex = -1;
          row.append(a);
        }
        if (row.childNodes.length) statusLine.append(row);
        // Fine print under the buttons: one note is a plain line, several are bullets.
        if (notes.length === 1) statusLine.append(rich('div', 'notes', notes[0]));
        else if (notes.length) statusLine.append(list('ul', 'notes', notes));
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
