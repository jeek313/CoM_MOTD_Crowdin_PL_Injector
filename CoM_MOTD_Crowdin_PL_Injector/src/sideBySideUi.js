// Draws into the rows of Crowdin's Side-by-Side list: a play button, a Polish column, and who speaks above every text.
// Crowdin's own cells keep their nodes and places; only the order in which columns are drawn changes. Plain elements,
// no shadow roots, so that fonts and glossary marks work as in Crowdin's own cells. Only draws and reports clicks.
(function (root) {
  'use strict';
  const NS = (root.CoMPL = root.CoMPL || {});
  const crowdinPage = NS.crowdinPage || require('./crowdinPage.js');
  const columnDrag = NS.columnDrag || require('./columnDrag.js');
  const termMarks = NS.termMarks || require('./termMarks.js');
  const messages = NS.messages || require('./messages.js');

  const STYLE_ID = 'com-motd-pl-side-by-side';
  const SETTINGS_KEY = 'CoM_MOTD_PL.sideBySide';
  const USUAL_ORDER = ['en', 'pl', 'cs'];
  const RESTS_AFTER_MS = 300; // rows that only scroll past aren't reported
  const OWN_EVENTS = ['mousedown', 'mouseup', 'click', 'dblclick', 'pointerdown', 'pointerup'];

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const ICON_PLAY = 'M9 6.5v11l9-5.5z', ICON_PAUSE = 'M7.5 6h3v12h-3zm6 0h3v12h-3z';

  const LIST = '[data-com-motd-side-by-side]', ROW = `${LIST} .side-by-side--bilingual`, TITLE = `${LIST} .proofread-phrases-title`;
  const CSS = `
    ${LIST} { --com-motd-ink: #2b2d30; --com-motd-muted: #63676d; --com-motd-line: #d3d6da; --com-motd-track: #d5d9e0; --com-motd-accent: #2f6fde; --com-motd-on-accent: #fff; --com-motd-warn: #8a5200; }
    [data-com-motd-side-by-side="dark"] { --com-motd-ink: #e6e8eb; --com-motd-muted: #a3a9b2; --com-motd-line: #4b525d; --com-motd-track: #4b525d; --com-motd-accent: #6ea0ff; --com-motd-on-accent: #10131a; --com-motd-warn: #f0b35a; }
    ${ROW} { position: relative; }
    ${TITLE} { display: flex; }
    ${ROW} > .phrase-left, ${ROW} > .phrase-right, ${ROW} > .com-motd-polish,
    ${TITLE} > .phrase-left, ${TITLE} > .phrase-right, ${TITLE} > .com-motd-heading { box-sizing: border-box; float: none !important; width: auto !important; min-width: 0 !important; flex: 1 1 calc((100% - 36px) / 3) !important; }
    ${ROW} > .phrase-right { flex-direction: column; } /* the name above the translation; Crowdin has them side by side */
    ${ROW} > .phrase-right > .com-motd-name { padding: 5px 15px 0 26px; margin-bottom: -5px; } /* in line with the text in the box */
    ${ROW} > .phrase-left, ${TITLE} > .phrase-left { order: var(--com-motd-en); }
    ${ROW} > .com-motd-polish, ${TITLE} > .com-motd-heading { order: var(--com-motd-pl); }
    ${ROW} > .phrase-right, ${TITLE} > .phrase-right { order: var(--com-motd-cs); }
    ${LIST} [class^="com-motd-"][hidden] { display: none !important; }
    ${TITLE} > * { user-select: none; position: relative; }
    ${TITLE} > .phrase-left, ${TITLE} > .phrase-right, ${TITLE} > .com-motd-heading { cursor: grab; }
    ${ROW} > .phrase-left { overflow-wrap: anywhere; } /* long keys: the column is narrower than Crowdin's */
    ${TITLE} > [data-dragged] { opacity: .45; }
    ${TITLE} > [data-drop]::before { content: ""; position: absolute; inset-block: -6px; inset-inline-start: 0; width: 2px; background: var(--com-motd-accent); }
    ${TITLE} > [data-drop="after"]::before { inset-inline: auto 0; }
    .com-motd-play-cell, .com-motd-play-heading { order: 0; flex: 0 0 36px; }
    .com-motd-play-cell { display: flex; justify-content: center; align-items: flex-start; padding-top: 8px; cursor: default; }
    .com-motd-play { all: unset; box-sizing: border-box; width: 20px; height: 20px; border-radius: 50%; display: grid; place-items: center; cursor: pointer; background: var(--com-motd-track); color: var(--com-motd-ink); }
    .com-motd-play svg { width: 14px; height: 14px; display: block; fill: currentColor; }
    ${ROW}:hover .com-motd-play:not(:disabled), .com-motd-play.on { background: var(--com-motd-accent); color: var(--com-motd-on-accent); }
    .com-motd-play:disabled { opacity: .35; cursor: default; }
    .com-motd-name { font: 500 12px/16px Roboto, "Segoe UI", Arial, sans-serif; color: var(--com-motd-muted); overflow-wrap: anywhere; }
    .com-motd-polish { padding: 5px 12px 5px 4px; }
    ${TITLE} > .com-motd-heading > * { padding-inline-start: 4px !important; }
    .com-motd-text { white-space: pre-wrap; overflow-wrap: anywhere; user-select: text; }
    ${ROW} .com-motd-text.dim { color: var(--com-motd-muted); font-style: italic; }
    .com-motd-voice, .com-motd-voices button { all: unset; box-sizing: border-box; font: 12px/18px Roboto, "Segoe UI", Arial, sans-serif; color: var(--com-motd-ink); border: 1px solid var(--com-motd-line); border-radius: 4px; padding: 0 6px; cursor: pointer; }
    .com-motd-voice { display: inline-block; margin-top: 4px; }
    .com-motd-voice:hover, .com-motd-voices button:hover { border-color: var(--com-motd-muted); }
    .com-motd-voices { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px; }
    .com-motd-voices button { min-width: 30px; text-align: center; }
    .com-motd-voices button.current { border-color: var(--com-motd-accent); color: var(--com-motd-accent); }
    .com-motd-problem { margin-top: 4px; font: 12px/16px Roboto, "Segoe UI", Arial, sans-serif; color: var(--com-motd-warn); overflow-wrap: anywhere; }
    .com-motd-progress { position: absolute; inset-inline: 0; bottom: 0; height: 2px; background: var(--com-motd-accent); transform: scaleX(0); transform-origin: left; pointer-events: none; }
  `;

  const BLANK = { play: 'none', playTitle: '', names: null, polish: undefined, terms: [], voices: null, problem: null };

  /**
   * @param {Document} doc
   * @param {object} handlers  onPlay(id), onVoice(id, voice), and for rows that come on screen and stay, or leave it: onSeen(id), onHidden(id)
   */
  function create(doc, handlers) {
    const win = doc.defaultView;

    function el(tag, cls, text) {
      const node = doc.createElement(tag);
      node.className = cls;
      if (text) node.textContent = text;
      return node;
    }
    function icon(path) {
      const svg = doc.createElementNS(SVG_NS, 'svg'), p = doc.createElementNS(SVG_NS, 'path');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('aria-hidden', 'true');
      p.setAttribute('d', path);
      svg.append(p);
      return svg;
    }
    /** A press here is ours: it neither selects the row nor takes the cursor from the translation box. */
    function keepEvents(node) {
      for (const type of OWN_EVENTS) node.addEventListener(type, e => { if (type === 'mousedown') e.preventDefault(); e.stopPropagation(); });
      return node;
    }
    function button(cls, onClick, text) {
      const b = el('button', cls, text);
      b.type = 'button';
      b.tabIndex = -1;
      b.addEventListener('click', onClick);
      return b;
    }

    // What an earlier start of the extension may have left.
    for (const stale of doc.querySelectorAll(`#${STYLE_ID}, .com-motd-play-cell, .com-motd-play-heading, .com-motd-heading, .com-motd-name, .com-motd-polish, .com-motd-progress`)) stale.remove();

    // ---- the list ----

    let order = [...USUAL_ORDER];
    try { order = columnDrag.validOrder((JSON.parse(win.localStorage.getItem(SETTINGS_KEY)) || {}).order, USUAL_ORDER); } catch (_) { /* nothing usable saved */ }
    let theme = 'light', look = null;
    let frame = null;    // from crowdinPage.readListFrame, while we draw
    let observer = null;

    const style = el('style', '');
    style.id = STYLE_ID;
    const kebab = name => name.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`);
    function writeStyle() {
      const own = Object.entries(look || {}).filter(([, value]) => value).map(([name, value]) => `${kebab(name)}: ${value}`).join('; ');
      style.textContent = `${CSS}${own ? `    ${ROW} .com-motd-text { ${own}; }\n` : ''}`;
    }
    writeStyle();

    const playHeading = el('div', 'com-motd-play-heading'), heading = el('div', 'com-motd-heading');
    heading.append(el('div', '', 'Polish'));
    const drag = columnDrag.create(doc, {
      items: () => { const nodes = { en: frame.source, pl: heading, cs: frame.translation }; return order.map(id => ({ id, node: nodes[id] })); },
      onDrop(id, before) {
        order = columnDrag.moved(order, id, before);
        try { win.localStorage.setItem(SETTINGS_KEY, JSON.stringify({ order })); } catch (_) { /* storage blocked */ }
        if (frame) showOrder();
      },
    });
    const draggable = new WeakSet();
    function makeDraggable(node, lang) {
      if (draggable.has(node)) return;
      draggable.add(node);
      drag.attach(node, lang);
    }

    const showOrder = () => { for (const lang of USUAL_ORDER) frame.scroller.style.setProperty(`--com-motd-${lang}`, String(order.indexOf(lang) + 1)); };
    const showTheme = () => frame.scroller.setAttribute('data-com-motd-side-by-side', theme);

    function useFrame(next) {
      const isNew = !frame || frame.scroller !== next.scroller;
      if (isNew && frame) clear();
      frame = next;
      if (!style.isConnected) doc.head.append(style);
      if (isNew) {
        observer = new win.IntersectionObserver(onIntersection, { root: frame.scroller, rootMargin: '200px 0px' });
        showOrder();
        showTheme();
      }
      if (!frame.heading) return;
      if (playHeading.parentNode !== frame.heading) frame.heading.insertBefore(playHeading, frame.heading.firstChild);
      if (heading.parentNode !== frame.heading) frame.heading.append(heading);
      const [label] = heading.children, [alike = label] = frame.translation.children;
      if (label.className !== alike.className) label.className = alike.className; // looks like Crowdin's own headings. The same again would still count as a change of the page
      makeDraggable(frame.source, 'en');
      makeDraggable(heading, 'pl');
      makeDraggable(frame.translation, 'cs');
    }

    // ---- rows ----

    const records = new Map(); // string's ID -> the row it is drawn in, with our elements
    const byNode = new Map();  // row's node -> its record
    const states = new Map();  // string's ID -> state, kept while the string is on the page of the list

    function add(row) {
      const { id, node } = row;
      const play = button('com-motd-play', () => handlers.onPlay(id)), playCell = keepEvents(el('div', 'com-motd-play-cell'));
      playCell.append(play);
      const [en, cs, pl] = ['en', 'cs', 'pl'].map(() => el('div', 'com-motd-name'));
      const text = el('div', 'com-motd-text'), voices = keepEvents(el('div', '')), menu = el('div', 'com-motd-voices'), problem = el('div', 'com-motd-problem');
      menu.hidden = true;
      const voice = button('com-motd-voice', () => { menu.hidden = !menu.hidden; });
      voices.append(voice, menu);
      const polish = el('div', 'com-motd-polish');
      polish.append(pl, text, voices, problem);
      const record = { id, node, names: { en, cs, pl }, play, playCell, polish, text, voice, menu, problem, progress: el('div', 'com-motd-progress'), drawn: new Map(), isOnScreen: false, isSeen: false };
      records.set(id, record);
      byNode.set(node, record);
      observer.observe(node);
      draw(record);
      return record;
    }

    /** Puts our elements where they belong, if they aren't there. */
    function place({ playCell, polish, progress, names }, { node, translation, sourceText }) {
      if (playCell.parentNode !== node) node.insertBefore(playCell, node.firstChild);
      for (const own of [polish, progress]) if (own.parentNode !== node) node.append(own);
      if (names.en.parentNode !== sourceText.parentNode || names.en.nextElementSibling !== sourceText) sourceText.parentNode.insertBefore(names.en, sourceText);
      if (names.cs.parentNode !== translation) translation.insertBefore(names.cs, translation.firstChild);
    }

    function drop(record) {
      const { id, node, playCell, polish, progress, names } = record;
      observer.unobserve(node);
      hide(record);
      for (const own of [playCell, polish, progress, names.en, names.cs]) own.remove();
      records.delete(id);
      byNode.delete(node);
    }

    function clear() {
      for (const record of [...records.values()]) drop(record);
      states.clear();
      for (const own of [style, playHeading, heading]) own.remove();
      if (!frame) return;
      observer.disconnect();
      frame.scroller.removeAttribute('data-com-motd-side-by-side');
      for (const lang of USUAL_ORDER) frame.scroller.style.setProperty(`--com-motd-${lang}`, '');
      frame = null;
    }

    /** Draws a part of a row only if what it shows has changed: a press or a selection in it isn't lost. */
    function changed(record, part, ...values) {
      const now = JSON.stringify(values, (_, value) => (value === undefined ? { undefined: true } : value));
      if (record.drawn.get(part) === now) return false;
      record.drawn.set(part, now);
      return true;
    }

    function draw(record) {
      const { play, playTitle, names, polish, terms, voices, problem } = states.get(record.id) || BLANK;
      if (changed(record, 'play', play, playTitle)) {
        const isPlaying = play === 'playing';
        record.play.hidden = play === 'none';
        record.play.disabled = play === 'disabled';
        record.play.title = playTitle;
        record.play.setAttribute('aria-label', isPlaying ? 'Pause' : 'Play');
        record.play.classList.toggle('on', isPlaying);
        record.play.replaceChildren(icon(isPlaying ? ICON_PAUSE : ICON_PLAY));
      }
      if (changed(record, 'names', names)) {
        for (const lang of USUAL_ORDER) {
          record.names[lang].hidden = !names;
          record.names[lang].textContent = names ? names[lang] : '';
        }
      }
      if (changed(record, 'text', polish, terms)) {
        record.text.classList.toggle('dim', !polish);
        if (polish) record.text.replaceChildren(...termMarks.nodes(doc, polish, terms));
        else record.text.textContent = polish === undefined ? '…' : messages.POLISH_UNAVAILABLE;
      }
      if (changed(record, 'voices', voices)) drawVoices(record, voices);
      if (changed(record, 'problem', problem)) {
        record.problem.hidden = !problem;
        record.problem.textContent = problem || '';
      }
    }

    function drawVoices({ id, voice, menu }, voices) {
      voice.hidden = !voices;
      menu.hidden = true;
      menu.replaceChildren();
      if (!voices) return;
      const { list, current, titles } = voices;
      voice.textContent = `Voice ${current} (${list.indexOf(current) + 1}/${list.length}) ▾`;
      voice.title = titles[current] || 'All voices';
      menu.append(...list.map(v => {
        const b = button(v === current ? 'current' : '', () => { menu.hidden = true; handlers.onVoice(id, v); }, String(v));
        if (titles[v]) b.title = titles[v];
        return b;
      }));
    }

    doc.addEventListener('mousedown', e => {
      const path = e.composedPath();
      for (const { menu, voice } of records.values()) if (!menu.hidden && !path.includes(menu) && !path.includes(voice)) menu.hidden = true;
    }, true);

    // ---- which rows are on screen ----

    let resting = null; // timer: scrolling rests when no row has come or gone for a moment
    function onIntersection(entries) {
      for (const { target, isIntersecting } of entries) {
        const record = byNode.get(target);
        if (!record) continue;
        if (isIntersecting) record.isOnScreen = true; else hide(record);
      }
      win.clearTimeout(resting);
      resting = win.setTimeout(() => {
        for (const record of [...records.values()]) if (record.isOnScreen && !record.isSeen) { record.isSeen = true; handlers.onSeen(record.id); }
      }, RESTS_AFTER_MS);
    }
    function hide(record) {
      record.isOnScreen = false;
      if (record.isSeen) { record.isSeen = false; handlers.onHidden(record.id); }
    }

    return {
      /**
       * @param {object[]|null} rows  from crowdinPage.readRows; null takes everything away
       * @returns {boolean} whether the rows are drawn
       */
      update(rows) {
        const next = rows && crowdinPage.readListFrame(doc);
        if (!next) { clear(); return false; }
        useFrame(next);
        const now = new Map(rows.map(r => [r.id, r]));
        for (const record of [...records.values()]) if (!now.has(record.id) || now.get(record.id).node !== record.node) drop(record);
        for (const id of [...states.keys()]) if (!now.has(id)) states.delete(id);
        for (const row of now.values()) place(records.get(row.id) || add(row), row);
        return true;
      },

      /**
       * @param {string} id
       * @param {object} state  {play: 'none'|'disabled'|'ready'|'playing', playTitle, names: {en, cs, pl}|null,
       *   polish: string, null when there is none, undefined while it loads, terms: from crowdinPage.termsIn,
       *   voices: {list: number[], current: number, titles: {[voice]: string}}|null, problem: string|null}
       */
      setRow(id, state) {
        if (!records.has(id)) return;
        states.set(id, state);
        draw(records.get(id));
      },

      /** @param {number} fraction  how much of a row's line has been heard */
      setProgress(id, fraction) {
        const record = records.get(id);
        if (record) record.progress.style.transform = `scaleX(${fraction})`;
      },

      /** The English text's font and colour, for the Polish text. */
      setTextStyle(next) { look = next; writeStyle(); },

      setTheme(next) {
        theme = next === 'dark' ? 'dark' : 'light';
        if (frame) showTheme();
      },
    };
  }

  const api = { create, SETTINGS_KEY };
  NS.sideBySideUi = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
