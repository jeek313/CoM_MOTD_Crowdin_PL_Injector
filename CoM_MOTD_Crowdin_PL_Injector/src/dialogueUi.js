// Draws the "Dialogue" section: an icon and a pane in Crowdin's right panel, with the conversation in a shadow root.
// Only draws, and reports clicks and typing; what to show comes from dialogueView.js. Takes the focus from Crowdin's
// translation box only for its own box in the selected line, and shows all texts literally.
(function (root) {
  'use strict';
  const NS = (root.CoMPL = root.CoMPL || {});
  const util = NS.util || require('./util.js');
  const columnDrag = NS.columnDrag || require('./columnDrag.js');

  const PANE_ID = 'com-motd-pl-dialogue';
  const SETTINGS_KEY = 'CoM_MOTD_PL.dialogue';
  const COLUMNS_FROM = 440; // px: in Auto, each of three languages then gets a readable width
  const LANGUAGES = [['en', 'EN', 'English'], ['cs', 'CS', 'Czech'], ['pl', 'PL', 'Polish']]; // in the usual order
  const LAYOUTS = [['columns', 'Columns', 'M5 4v16M12 4v16M19 4v16'], ['stacked', 'Stacked', 'M3 6h18M3 12h18M3 18h18'], ['auto', 'Auto', null]];
  const STATUS = { approved: ['', 'Approved'], translated: ['todo', 'Translated, not approved'], untranslated: ['none', 'Not translated'] };

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const ICON = {
    tab: 'M3 4h12v8H8l-3 3v-3H3zM18 9h3v8h-2v3l-3-3H10',
    play: 'M9 6.5v11l9-5.5z',
    pause: 'M7.5 6h3v12h-3zm6 0h3v12h-3z',
    choice: 'M5 5v7a3 3 0 0 0 3 3h11M14 10l5 5-5 5',
    arrow: 'M9 5l7 7-7 7',
    check: 'M5 12.5l5 5L20 7',
  };

  const CSS = `
    :host { all: initial; display: block; height: 100%; min-width: 0;
      --panel: #f4f5f5; --ink: #2b2d30; --muted: #63676d; --line: #dcdddd; --hover: #e9f0fd; --current: #ffffff;
      color-scheme: light; --accent: #2f6fde; --on-accent: #ffffff; --track: #d5d9e0; --warn: #8a5200; --ok: #2f9a38; --todo: #3f78c4; --none: #c8402f; }
    :host([data-theme="dark"]) {
      --panel: #2c3139; --ink: #e6e8eb; --muted: #a3a9b2; --line: #454b55; --hover: #35404f; --current: #1f2329;
      color-scheme: dark; --accent: #6ea0ff; --on-accent: #10131a; --track: #4b525d; --warn: #f0b35a; --ok: #6dc271; --todo: #5b89c6; --none: #e0705f; }
    * { box-sizing: border-box; min-width: 0; }
    [hidden] { display: none !important; }
    button { font: inherit; color: inherit; background: none; border: 0; padding: 0; cursor: pointer; text-align: start; }
    button:disabled { cursor: default; }
    svg { display: block; fill: none; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; }
    .section { height: 100%; display: flex; flex-direction: column; background: var(--panel); color: var(--ink);
      font: 13.5px/1.4 Roboto, "Segoe UI", Arial, sans-serif; }
    .bar { flex: none; display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; min-height: 48px; padding: 8px 14px; font-size: 12px; }
    .bar > span { margin-inline-end: auto; letter-spacing: 1px; text-transform: uppercase; }
    .sw { display: flex; border: 1px solid var(--line); border-radius: 5px; overflow: hidden; }
    .sw button { font-size: 11px; font-weight: 500; line-height: 20px; padding: 0 8px; color: var(--muted); }
    .sw button:hover { background: var(--hover); }
    .sw button[aria-pressed="true"] { background: var(--accent); color: var(--on-accent); }
    .sw svg { width: 14px; height: 20px; stroke-width: 2.2; }
    [data-dragged] { opacity: .45; }
    /* Where a dragged language would land. */
    .hdr [data-drop] { position: relative; }
    .hdr [data-drop]::before { content: ""; position: absolute; inset-block: -4px; inset-inline-start: -8px; width: 2px; background: var(--accent); }
    .hdr [data-drop="after"]::before { inset-inline: auto 0; }
    .sw [data-drop="before"] { box-shadow: inset 2px 0 var(--ink); }
    .sw [data-drop="after"] { box-shadow: inset -2px 0 var(--ink); }
    .notice, .about { flex: none; padding: 0 14px 9px; font-size: 13px; overflow-wrap: anywhere; }
    .notice { color: var(--warn); }
    .notice.info { color: var(--muted); }
    .notice b { font-weight: 600; }
    .notice code { font-family: Consolas, monospace; font-size: 12px; }
    .notice .actions { display: flex; flex-wrap: wrap; gap: 4px 12px; }
    .notice .actions button, .notice a, .lab button { color: var(--accent); }
    .notice .actions button, .notice a { text-decoration: underline; }
    .about { border-bottom: 1px solid var(--line); }
    .message { color: var(--warn); font-weight: 500; }
    .title { font-weight: 500; display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
    .pct { flex: none; font-size: 12px; white-space: nowrap; color: var(--muted); }
    .pct .translated { color: var(--todo); }
    .pct .approved { color: var(--ok); }
    .detail { color: var(--muted); font-size: 12px; }
    .place { display: flex; align-items: center; gap: 4px; color: var(--muted); font-size: 12px; margin-top: 3px; }
    .place button { width: 22px; height: 20px; text-align: center; border: 1px solid var(--line); border-radius: 4px; color: var(--ink); }
    .place button:hover { background: var(--hover); }
    .conv { flex: 1; min-height: 0; overflow-y: auto; overflow-anchor: none; scrollbar-width: thin; padding: 4px 0 14px; position: relative; container-type: inline-size; }
    .row { position: relative; display: flex; align-items: flex-start; gap: 9px; padding: 6px 12px 6px calc(20px + var(--i) * 18px); }
    .row:hover { background: var(--hover); }
    .row[aria-busy] { background: var(--hover); box-shadow: inset 3px 0 var(--track); cursor: progress; }
    .row[aria-busy] :is(button, .go) { cursor: progress; }
    .row[aria-current] { background: var(--current); box-shadow: inset 3px 0 var(--accent); }
    .p { flex: none; width: 18px; height: 18px; margin-top: 1px; border-radius: 50%; display: grid; place-items: center; background: var(--track); color: var(--ink); }
    .p svg { width: 13px; height: 13px; fill: currentColor; stroke: none; }
    .row:hover .p:not(:disabled), .p.on { background: var(--accent); color: var(--on-accent); }
    .p:disabled { opacity: .35; }
    .ci { flex: none; width: 18px; height: 18px; margin-top: 1px; color: var(--muted); }
    .ci svg { width: 18px; height: 18px; stroke-width: 2; }
    .go { flex: 1 1 auto; white-space: pre-wrap; overflow-wrap: anywhere; cursor: pointer; }
    .dim .go { cursor: default; }
    .cell { display: block; }
    .cell + .cell { color: var(--muted); font-size: 12.5px; }
    .cell + .cell[data-lang="cs"] { font-style: italic; }
    .who { display: block; font-size: 12px; font-weight: 500; font-style: normal; line-height: 16px; color: var(--muted); hyphens: manual; } /* above the text, as in Side-by-Side */
    /* Stacked, all names are in one line above the first text; in columns each has its own. */
    .who.column, .cols .more { display: none; }
    .cols .who.column { display: block; }
    .dim, .missing { color: var(--muted); }
    .missing { font-style: italic; }
    /* The text box is as tall as its text: a hidden copy behind it takes the space. */
    .edit { display: block; margin: 2px 0; color: var(--ink); font-style: normal; hyphens: manual; cursor: auto; }
    .grow { display: grid; }
    .grow::after { content: attr(data-text) " "; visibility: hidden; }
    .grow::after, .grow textarea { grid-area: 1 / 1; box-sizing: border-box; min-width: 0; margin: 0; padding: 3px 6px; border: 1px solid var(--line); border-radius: 4px;
      font: inherit; letter-spacing: inherit; white-space: pre-wrap; overflow-wrap: anywhere; }
    .grow textarea { width: 100%; height: 100%; resize: none; overflow: hidden; background: var(--panel); color: inherit; }
    .grow textarea:focus { outline: 0; border-color: var(--accent); }
    .tools { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; font-size: 12px; }
    .tools > * { margin-top: 4px; }
    .save { padding: 1px 10px; border-radius: 4px; background: var(--accent); color: var(--on-accent); font-weight: 500; }
    .save:disabled { opacity: .6; }
    .problem { color: var(--warn); font-weight: 500; }
    .chip { display: inline-block; font-size: 11px; font-weight: 500; font-style: normal; line-height: 16px; padding: 0 5px; margin-inline-end: 4px;
      border: 1px solid var(--line); border-radius: 3px; color: var(--muted); white-space: nowrap; }
    .size { color: var(--muted); font-size: 12px; white-space: nowrap; }
    .note { display: block; color: var(--muted); font-size: 12px; }
    .off { display: block; color: var(--warn); font-size: 12px; font-weight: 500; }
    .ok { flex: none; width: 14px; height: 19px; display: grid; place-items: center; color: var(--ok); }
    .ok svg { width: 14px; height: 14px; stroke-width: 3.2; }
    .ok.todo { color: var(--todo); }
    .ok.none { color: var(--none); }
    .ok.todo::after, .ok.none::after { content: ""; width: 9px; height: 9px; border-radius: 1.5px; background: currentColor; }
    .tw { position: absolute; inset-block: 0; inset-inline-start: calc(var(--i) * 18px); width: 20px; padding-top: 8px; display: flex; justify-content: center; align-items: flex-start; color: var(--muted); }
    .tw:hover { color: var(--accent); }
    .tw svg { width: 14px; height: 14px; stroke-width: 2.6; }
    .tw[aria-expanded="true"] svg { transform: rotate(90deg); }
    .lab { color: var(--muted); font-size: 12px; padding: 8px 12px 2px calc(20px + var(--i) * 18px); display: flex; justify-content: space-between; gap: 12px; }
    .lab button { flex: none; padding: 0 2px; }
    .lab button:hover { text-decoration: underline; }
    .near { flex: none; display: grid; grid-template-columns: 1fr 1fr; border-top: 1px solid var(--line); }
    .near button { padding: 7px 14px 8px; font-size: 13px; }
    .near button + button { border-inline-start: 1px solid var(--line); }
    .near button:not(:disabled):hover { background: var(--hover); }
    .near button:disabled { color: var(--muted); opacity: .55; }
    .near .top { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 0 10px; font-weight: 500; }
    .near .words { color: var(--muted); font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .prog { position: absolute; inset-inline: calc(47px + var(--i) * 18px) 12px; bottom: 0; height: 2px; background: var(--accent); transform-origin: left; transform: scaleX(0); }
    /* Languages in columns: every row's text starts at the same place, and only the icons step in. --d: the deepest indent. */
    .hdr { display: none; }
    .cols .hdr { display: grid; position: sticky; top: -4px; z-index: 1; margin-top: -4px; padding: 6px 35px 5px calc(47px + var(--d) * 14px);
      background: var(--panel); border-bottom: 1px solid var(--line); font-size: 10px; font-weight: 700; color: var(--muted); }
    .hdr span { cursor: grab; user-select: none; }
    .cols .hdr, .cols .go { grid-template-columns: repeat(var(--n), minmax(0, 1fr)); gap: 0 14px; }
    .cols .go { display: grid; hyphens: auto; }
    .cols .go > .note, .cols .go > .off { grid-column: 1 / -1; }
    .cols .cell + .cell { color: inherit; font-size: inherit; font-style: normal; }
    .cols .row { padding-inline-start: 20px; border-bottom: 1px solid color-mix(in srgb, var(--line) 55%, transparent); }
    .cols .row > .p, .cols .row > .ci { margin-inline: calc(var(--i) * 14px) calc((var(--d) - var(--i)) * 14px); }
    .cols .tw { inset-inline-start: calc(var(--i) * 14px); }
    .cols .lab { padding-inline-start: calc(20px + var(--i) * 14px); }
    .cols .prog { inset-inline-start: calc(47px + var(--d) * 14px); }
    @container (max-width: 400px) { .cols .hdr, .cols .go { column-gap: 8px; } .cols .go { font-size: 12.5px; } .cols .chip { white-space: normal; } }
    @media (prefers-reduced-motion: no-preference) { .row { transition: background .12s; } }
  `;

  /**
   * @param {Document} doc
   * @param {object} handlers  onLine(id, isEdit), onPlay(key, voice), onToggle(optionId), onToggleAll(groupId, open), onPlace(delta),
   *   onNeighbour(delta), onVisible(visible), onRowsShown(ids), onAction(id), onType(text), onSave(rowId)
   *   isEdit: the Czech text was clicked
   */
  function create(doc, handlers) {
    const win = doc.defaultView;

    // ---- small helpers ----

    function el(tag, cls, ...content) {
      const node = doc.createElement(tag);
      if (cls) node.className = cls;
      for (const c of content) if (c !== null && c !== undefined && c !== '') node.append(typeof c === 'string' ? doc.createTextNode(c) : c);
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
    /** Controls must never take the focus from Crowdin's translation box. */
    function noFocus(node) {
      node.tabIndex = -1;
      node.addEventListener('mousedown', e => e.preventDefault());
      return node;
    }
    function button(cls, aria, onClick, ...content) {
      const b = noFocus(el('button', cls, ...content));
      b.type = 'button';
      if (aria) { b.setAttribute('aria-label', aria); b.title = aria; }
      b.addEventListener('click', onClick);
      return b;
    }

    // ---- settings ----

    const usualOrder = LANGUAGES.map(([id]) => id);
    const settings = { layout: 'auto', langs: { en: true, cs: true, pl: true }, order: usualOrder, open: false };
    try {
      const saved = JSON.parse(win.localStorage.getItem(SETTINGS_KEY)) || {};
      if (LAYOUTS.some(([id]) => id === saved.layout)) settings.layout = saved.layout;
      const langs = saved.langs || {};
      if (LANGUAGES.some(([id]) => langs[id] === true)) for (const [id] of LANGUAGES) settings.langs[id] = langs[id] === true;
      settings.order = columnDrag.validOrder(saved.order, usualOrder);
      settings.open = saved.open === true;
    } catch (_) { /* nothing usable saved */ }
    function save() { try { win.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (_) { /* storage blocked */ } }

    // ---- the tab and its pane ----

    for (const id of [PANE_ID, `${PANE_ID}-tab`]) { const stale = doc.getElementById(id); if (stale) stale.remove(); }

    const tab = el('li'), link = noFocus(el('a', 'text-overflow'));
    tab.id = `${PANE_ID}-tab`;
    link.setAttribute('data-toggle', 'tab'); // Crowdin's own handler opens the pane, as for its other tabs
    link.setAttribute('href', `#${PANE_ID}`);
    link.setAttribute('role', 'button');
    link.setAttribute('aria-label', 'Dialogue');
    link.title = 'Dialogue';
    const tabIcon = icon(ICON.tab);
    tabIcon.setAttribute('style', 'width:20px;height:20px;display:block;margin:0 auto;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round');
    link.append(tabIcon);
    tab.append(link);

    const pane = el('div', 'tab-pane relative'), host = el('div');
    pane.id = PANE_ID;
    pane.append(host);
    const shadow = host.attachShadow({ mode: 'open' });

    let panel = null;    // Crowdin's {tabs, panes} the section is in
    let visible = false;
    const isActive = node => node.classList.contains('active');

    function updateVisible() {
      const now = host.isConnected && host.offsetWidth > 0;
      if (now === visible) return;
      visible = now;
      if (now) shown = null; // positions weren't known while it was hidden
      handlers.onVisible(now);
    }
    function deactivate() {
      tab.classList.remove('active');
      pane.classList.remove('active', 'in');
      updateVisible();
    }
    /** Crowdin's handler has run by now. If it did nothing (it may change one day), open the pane ourselves. */
    function afterClick() {
      if (!panel) return;
      if (!isActive(pane)) {
        for (const other of [...panel.tabs.children, ...panel.panes.children]) if (isActive(other)) other.classList.remove('active');
        tab.classList.add('active');
        pane.classList.add('active');
      }
      updateVisible();
    }
    link.addEventListener('click', e => {
      if (e.preventDefault) e.preventDefault(); // it's not a real address
      settings.open = true;
      save();
      win.setTimeout(afterClick, 0);
    });
    /** Crowdin closes its own panes, but ours only sometimes. */
    function onTabsClick(e) {
      const other = e.target.closest('li');
      if (!other || other === tab || !other.querySelector('[data-toggle="tab"]')) return;
      if (settings.open) { settings.open = false; save(); }
      deactivate();
    }

    // Keep our clicks and keys away from Crowdin's handlers, and the focus in the translation box.
    host.addEventListener('mousedown', e => { if (!e.composedPath().includes(box)) e.preventDefault(); });
    for (const type of ['mousedown', 'mouseup', 'click', 'dblclick', 'pointerdown', 'pointerup', 'contextmenu', 'keydown', 'keypress', 'keyup', 'beforeinput', 'input', 'paste', 'cut', 'copy']) {
      host.addEventListener(type, e => e.stopPropagation());
    }

    // ---- the section ----

    const style = el('style');
    style.textContent = CSS;
    const section = el('div', 'section');
    const layoutButtons = LAYOUTS.map(([id, name, path]) => {
      const b = button('', name, () => { settings.layout = id; save(); redraw(); }, path ? icon(path) : name);
      if (id === 'auto') b.title = 'Auto: columns when they fit';
      return b;
    });
    const languageButtons = LANGUAGES.map(([id, short, name]) => {
      const b = button('', name, () => {
        const next = { ...settings.langs, [id]: !settings.langs[id] };
        if (!Object.values(next).some(Boolean)) return; // at least one stays on
        settings.langs = next;
        save();
        redraw();
      }, short);
      b.title = `${name} (drag to change the order)`;
      return b;
    });
    const switchOf = (name, buttons) => { const s = el('div', 'sw', ...buttons); s.setAttribute('role', 'group'); s.setAttribute('aria-label', name); return s; };
    const languageSwitch = switchOf('Languages shown', languageButtons);
    const bar = el('div', 'bar', el('span', '', 'Dialogue'), switchOf('Layout', layoutButtons), languageSwitch);
    const notice = el('div', 'notice'), about = el('div', 'about'), conv = el('div', 'conv'), head = el('div', 'hdr'), rows = el('div', 'rows');
    const toPrevious = button('', '', () => handlers.onNeighbour(-1)), toNext = button('', '', () => handlers.onNeighbour(1));
    const near = el('div', 'near', toPrevious, toNext);
    conv.append(head, rows);
    section.append(bar, notice, about, conv, near);
    shadow.append(style, section);

    // ---- the order of the languages ----

    const headings = LANGUAGES.map(([, short, name]) => { const h = el('span', '', short); h.title = `${name} (drag to change the order)`; return h; });
    /** In the user's order: the languages, their buttons, or their headings. */
    const inOrder = list => settings.order.map(id => list[usualOrder.indexOf(id)]);
    const shownLanguages = () => inOrder(LANGUAGES).filter(([id]) => settings.langs[id]);

    /** Both the headings and the buttons can be dragged. Languages that aren't among the dragged ones keep their places. */
    function makeDraggable(nodes, ids) {
      const drag = columnDrag.create(doc, {
        items: () => ids().map(id => ({ id, node: nodes[usualOrder.indexOf(id)] })),
        onDrop(id, before) {
          const among = ids(), next = columnDrag.moved(among, id, before);
          settings.order = settings.order.map(lang => (among.includes(lang) ? next.shift() : lang));
          save();
          redraw();
        },
      });
      nodes.forEach((node, i) => drag.attach(node, usualOrder[i]));
    }
    makeDraggable(headings, () => shownLanguages().map(([id]) => id));
    makeDraggable(languageButtons, () => settings.order);

    // ---- rows ----

    function statusMark(status) {
      const mark = el('span', 'ok');
      if (!status) return mark;
      const [cls, name] = STATUS[status];
      if (cls) mark.classList.add(cls); else mark.append(icon(ICON.check));
      mark.setAttribute('role', 'img');
      mark.setAttribute('aria-label', name);
      mark.title = name;
      return mark;
    }

    /** One language's text, or what is missing. */
    function textOf(row, lang) {
      const text = row[lang];
      const node = el('span', text ? '' : 'missing', text || (row.loading || (lang === 'pl' && text === undefined) ? '…' : lang === 'cs' ? 'Not translated' : '—'));
      node.setAttribute('lang', lang);
      return node;
    }

    /** Who says a line, in one of the languages shown. */
    function nameIn(who, lang, langs) {
      if (!who) return null;
      if (lang !== langs[0]) return el('span', 'who column', who[lang]);
      const others = [...new Set(langs.map(one => who[one]))].slice(1);
      return el('span', 'who', who[lang], others.length ? el('span', 'more', ` · ${others.join(' · ')}`) : null);
    }

    /** The texts of a line or choice, one cell per language. @param before, after  what goes into the first cell */
    function cells(row, before, after) {
      const langs = shownLanguages().map(([id]) => id);
      if (!row.id && !row.loading) { // no string in Crowdin: the game's own text, in Czech
        const at = Math.max(0, langs.indexOf('cs'));
        const text = row.kind === 'choice' ? [row.gameText] : [row.key, ' · Not found in Crowdin'];
        return langs.map((lang, i) => el('span', 'cell', ...(i === 0 ? before : []), i === at ? nameIn(row.who, lang, [lang]) : null, ...(i === at ? text : []), ...(i === 0 ? after : [])));
      }
      return langs.map((lang, i) => {
        const cell = el('span', 'cell', ...(i === 0 ? before : []), nameIn(row.who, lang, langs), textOf(row, lang), ...(i === 0 ? after : []));
        cell.setAttribute('data-lang', lang);
        return cell;
      });
    }

    function textRow(row, first, before, after, below) {
      const go = el('div', 'go', row.note && el('span', 'note', row.note), ...cells(row, before, after), below);
      go.addEventListener('click', e => {
        if (!row.id || edit.contains(e.target)) return;
        clicked = row.rowId;
        handlers.onLine(row.id, !!e.target.closest('[data-lang="cs"]'));
      });
      const node = el('div', `row${row.id || row.loading ? '' : ' dim'}`, first, go, statusMark(row.status), el('span', 'prog'));
      if (row.selected) node.setAttribute('aria-current', 'true');
      return node;
    }

    function lineRow(row, isPlaying, hasRecording) {
      const play = button(isPlaying ? 'p on' : 'p', isPlaying ? 'Pause' : 'Play the Polish recording', () => handlers.onPlay(row.key, row.voice), icon(isPlaying ? ICON.pause : ICON.play));
      if (!hasRecording) { play.disabled = true; play.title = 'No recording'; }
      return textRow(row, play, [], row.chip ? [' ', el('span', 'chip', row.chip)] : [], null);
    }

    function choiceRow(row) {
      const node = textRow(row, el('span', 'ci', icon(ICON.choice)), [el('span', 'chip', 'Choice'), ' '],
        row.summary ? [' ', el('span', 'size', row.summary)] : [], row.warning && el('span', 'off', row.warning));
      if (row.open !== null) {
        const arrow = button('tw', row.open ? 'Close this branch' : 'Open this branch', () => { clicked = row.rowId; handlers.onToggle(row.optionId); }, icon(ICON.arrow));
        arrow.setAttribute('aria-expanded', String(row.open));
        node.insertBefore(arrow, node.firstChild);
      }
      return node;
    }

    function labelRow(row) {
      const node = el('div', 'lab', el('span', '', row.text));
      if (row.kind === 'group' && row.optionIds.length) {
        node.append(button('', '', () => { clicked = row.rowId; handlers.onToggleAll(row.id, !row.allOpen); }, row.allOpen ? 'Collapse all' : 'Expand all'));
      }
      return node;
    }

    function draw(row, isPlaying, hasRecording) {
      const node = row.kind === 'line' ? lineRow(row, isPlaying, hasRecording) : row.kind === 'choice' ? choiceRow(row) : labelRow(row);
      node.setAttribute('data-row', row.rowId);
      node.style.setProperty('--i', String(row.indent));
      return node;
    }

    // ---- the text box ----

    // One for all lines: it moves into the selected one, in place of its Czech text.
    const box = el('textarea'), grow = el('span', 'grow', box), saveButton = button('save', 'Save (Ctrl+Enter)', () => handlers.onSave(boxAt.rowId), 'Save'), problem = el('span', 'problem');
    const edit = el('span', 'edit', grow, el('span', 'tools', saveButton, problem));
    let boxAt = null;        // where it is: {id: the string's, rowId, text: the element it stands for}
    box.rows = 1;
    box.setAttribute('lang', 'cs');
    box.setAttribute('aria-label', 'Czech translation');
    box.addEventListener('input', () => {
      grow.setAttribute('data-text', box.value);
      last.state = { ...last.state, editor: { ...last.state.editor, text: box.value } }; // a redraw may come before the answer
      if (shown) shown.isUntouched = false;
      handlers.onType(box.value);
    });
    box.addEventListener('keydown', e => {
      if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      handlers.onSave(boxAt.rowId);
    });

    const caretNow = () => (shadow.activeElement === box ? { id: boxAt.id, start: box.selectionStart, end: box.selectionEnd } : null);

    /** Puts the box into the row it belongs to, or takes it away. @param {object|null} caret  where the cursor was before the rows were drawn */
    function drawBox(next, editor, caret) {
      const fitting = editor && editor.isEditable && settings.langs.cs ? next.filter(r => r.selected && r.id === editor.id) : [];
      const row = fitting.find(r => r.rowId === clicked) || fitting.find(r => boxAt && r.rowId === boxAt.rowId) || fitting[0];
      const cell = row ? nodeOf(row.rowId).querySelector('[data-lang="cs"]') : null;
      if (boxAt && edit.parentNode !== cell) boxAt.text.hidden = false;
      if (!cell) { edit.remove(); boxAt = null; return; }
      if (edit.parentNode !== cell) {
        const text = cell.querySelector('[lang="cs"]');
        cell.insertBefore(edit, text.nextElementSibling);
        text.hidden = true;
        boxAt = { text };
      }
      Object.assign(boxAt, { id: editor.id, rowId: row.rowId });
      if (box.value !== editor.text) box.value = editor.text;
      grow.setAttribute('data-text', editor.text);
      box.readOnly = !!editor.isLocked;
      saveButton.hidden = !editor.isChanged;
      saveButton.disabled = editor.isBusy;
      saveButton.textContent = editor.isBusy ? 'Saving…' : 'Save';
      problem.hidden = !editor.message;
      problem.textContent = editor.message || '';
      if (!caret || caret.id !== editor.id) return;
      if (shadow.activeElement !== box) box.focus({ preventScroll: true });
      if (box.selectionStart !== caret.start || box.selectionEnd !== caret.end) box.setSelectionRange(caret.start, caret.end);
    }

    // Polish takes one request per string, so only rows that come into view ask for it.
    const polishOf = new Map(); // node -> string's ID
    const observer = new win.IntersectionObserver(entries => {
      const ids = [];
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting || !polishOf.has(target)) continue;
        ids.push(polishOf.get(target));
        forget(target);
      }
      if (ids.length) handlers.onRowsShown(ids);
    }, { root: conv, rootMargin: '200px 0px' });
    function forget(node) { polishOf.delete(node); observer.unobserve(node); }

    // ---- drawing ----

    let last = { view: null, state: {} };
    let drawn = new Map();   // rowId -> {node, look}: unchanged rows keep their node
    let shown = null;        // the conversation on screen: {id, selected: its row, isUntouched: the user hasn't scrolled or clicked in it}
    let clicked = null;      // the row the user clicked last

    const topOf = node => node.offsetTop - conv.scrollTop;
    for (const type of ['wheel', 'mousedown']) conv.addEventListener(type, () => { if (shown) shown.isUntouched = false; }, { passive: true });
    /** The top of the list that the column heads cover. */
    const covered = () => (section.classList.contains('cols') ? head.offsetHeight : 0);
    const isInView = node => topOf(node) + node.offsetHeight > 0 && topOf(node) < conv.clientHeight;
    const nodeOf = rowId => (drawn.has(rowId) ? drawn.get(rowId).node : null);

    /** A row that stays where it is on screen while others come and go: the clicked one, the selected one, or the first. */
    function anchorFor(next) {
      const ids = new Set(next.map(r => r.rowId));
      for (const id of [clicked, shown.selected, ...drawn.keys()]) {
        const node = ids.has(id) ? nodeOf(id) : null;
        if (node && isInView(node)) return { id, top: topOf(node) };
      }
      return null;
    }

    function drawRows(next, { playingKey = null, openingId = null, canPlay = () => true }) {
      const langs = shownLanguages().map(([id]) => id), now = new Map();
      next.forEach((row, i) => {
        const isLine = row.kind === 'line', isPlaying = isLine && row.key === playingKey, hasRecording = isLine && canPlay(row.key), isOpening = !!row.id && row.id === openingId;
        const look = JSON.stringify([row, langs, isPlaying, hasRecording, isOpening, row.pl === undefined]);
        const known = drawn.get(row.rowId);
        const node = known && known.look === look ? known.node : draw(row, isPlaying, hasRecording);
        if (isOpening) node.setAttribute('aria-busy', 'true');
        now.set(row.rowId, { node, look });
        if (rows.childNodes[i] !== node) rows.insertBefore(node, rows.childNodes[i] || null);
        const needsPolish = settings.langs.pl && !!row.id && 'pl' in row && row.pl === undefined; // headings have an ID of their own, but no texts
        if (needsPolish && !polishOf.has(node) && !(known && known.node === node)) { polishOf.set(node, row.id); observer.observe(node); }
      });
      while (rows.childNodes.length > next.length) rows.childNodes[next.length].remove();
      for (const [id, { node }] of drawn) if (!now.has(id) || now.get(id).node !== node) forget(node);
      drawn = now;
    }

    /** "100% · 96%": undefined shows "…", null nothing. */
    function progressMark(progress) {
      if (progress === null) return null;
      if (!progress) return el('span', 'pct', '…');
      const { words, translatedWords, approvedWords, translated, approved } = progress;
      const mark = el('span', 'pct', el('span', translated ? 'translated' : 'zero', `${translated}%`), ' · ', el('span', approved ? 'approved' : 'zero', `${approved}%`));
      mark.title = `Translated: ${translatedWords} of ${words} words. Approved: ${approvedWords} of ${words}.`;
      return mark;
    }

    function drawAbout(view, progress) {
      const { header = null, message = null } = view || {};
      about.replaceChildren();
      about.hidden = !header && !message;
      if (message) about.append(el('div', 'message', message));
      if (!header) return;
      about.append(el('div', 'title', el('span', '', header.title), progressMark(progress)));
      if (header.detail) about.append(el('div', 'detail', header.detail));
      if (header.place) {
        about.append(el('div', 'place', el('span', '', `Place ${header.place.index + 1} of ${header.place.count}`),
          button('', 'Previous place', () => handlers.onPlace(-1), '‹'), button('', 'Next place', () => handlers.onPlace(1), '›')));
      }
    }

    /** The buttons for the character's other conversations keep their elements, so that a press isn't lost when a text arrives. */
    function drawNear(neighbours) {
      near.hidden = !neighbours;
      if (!neighbours) return;
      for (const [node, side, isNext] of [[toPrevious, neighbours.previous, false], [toNext, neighbours.next, true]]) {
        const { text, progress } = side || { text: null, progress: null };
        const name = el('span', '', isNext ? 'Next Dialogue ›' : '‹ Previous Dialogue'), mark = progressMark(progress);
        node.replaceChildren(el('div', 'top', ...(isNext ? [mark, name] : [name, mark])), ...(text ? [el('div', 'words', text)] : []));
        node.title = text || '';
        node.disabled = !side;
      }
    }

    function drawNotice(info) {
      notice.replaceChildren();
      notice.hidden = !info;
      if (!info) return;
      notice.classList.toggle('info', info.tone === 'info');
      notice.append(el('div', '', ...util.markup(info.message).map(p => (p.bold ? el('b', '', p.text) : p.code ? el('code', '', p.text) : p.text))));
      const actions = el('div', 'actions', ...(info.actions || []).map(a => {
        const b = button('', '', () => handlers.onAction(a.id), a.label);
        if (a.title) b.title = a.title;
        return b;
      }));
      if (info.link) {
        const a = noFocus(el('a', '', info.link.label));
        a.href = info.link.href;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        actions.append(a);
      }
      if (actions.childNodes.length) notice.append(actions);
    }

    function updateLayout() {
      const n = shownLanguages().length;
      const isWide = settings.layout === 'columns' || (settings.layout === 'auto' && host.offsetWidth >= COLUMNS_FROM);
      section.classList.toggle('cols', n > 1 && isWide);
      section.style.setProperty('--n', String(n));
      LAYOUTS.forEach(([id], i) => layoutButtons[i].setAttribute('aria-pressed', String(settings.layout === id)));
      LANGUAGES.forEach(([id], i) => languageButtons[i].setAttribute('aria-pressed', String(settings.langs[id])));
      const buttons = inOrder(languageButtons);
      if (buttons.some((b, i) => b !== languageSwitch.children[i])) languageSwitch.replaceChildren(...buttons);
    }

    function redraw() {
      const { view, state } = last, next = view ? view.rows : [];
      const selectedRow = next.find(r => r.selected);
      const isSame = !!shown && !!view && shown.id === view.id;
      const anchor = isSame ? anchorFor(next) : null;
      const selected = selectedRow ? selectedRow.rowId : null;
      const isMoved = !isSame || shown.selected !== selected;
      const isUntouched = !isSame || (shown.isUntouched && !isMoved); // rows still grow while texts arrive: keep the start in view
      const caret = caretNow();

      updateLayout();
      const heads = shownLanguages().map(([id]) => headings[usualOrder.indexOf(id)]);
      if (heads.length !== head.children.length || heads.some((h, i) => h !== head.children[i])) head.replaceChildren(...heads);
      head.hidden = !next.length;
      section.style.setProperty('--d', String(Math.max(0, ...next.map(r => r.indent))));
      drawAbout(view, state.progress);
      drawNear(state.neighbours || null);
      drawNotice(state.notice || null);
      drawRows(next, state);
      drawBox(next, state.editor, caret);
      shown = view && visible ? { id: view.id, selected, isUntouched } : null;

      if (isUntouched) conv.scrollTop = 0;
      else if (anchor) conv.scrollTop += topOf(nodeOf(anchor.id)) - anchor.top;
      const node = (isMoved || isUntouched) && selected !== null ? nodeOf(selected) : null;
      if (node && !(topOf(node) >= covered() && topOf(node) + node.offsetHeight <= conv.clientHeight)) conv.scrollTop = Math.max(0, node.offsetTop - conv.clientHeight / 3);
    }

    const resized = new win.ResizeObserver(() => { updateLayout(); updateVisible(); });
    resized.observe(host);
    redraw();

    return {
      get visible() { return visible; },
      box,
      /** Whether an event with this target, as the page sees it, happened in the section. */
      owns: target => target === host,

      /** Puts the tab and pane into Crowdin's right panel, or checks that they are still there and closed when they should be. */
      mount(next) {
        const isFirst = !panel;
        if (!panel || next.tabs !== panel.tabs) {
          if (panel) panel.tabs.removeEventListener('click', onTabsClick, true);
          next.tabs.addEventListener('click', onTabsClick, true);
        }
        panel = next;
        if (tab.parentNode !== next.tabs) next.tabs.insertBefore(tab, next.tabs.querySelector('.add-app-btn'));
        if (pane.parentNode !== next.panes) next.panes.append(pane);
        if (isActive(tab) && [...next.tabs.children].some(li => li !== tab && isActive(li))) deactivate();
        updateVisible();
        if (isFirst && settings.open && !isActive(tab)) link.click();
      },

      unmount() {
        if (panel) panel.tabs.removeEventListener('click', onTabsClick, true);
        panel = null;
        tab.remove();
        pane.remove();
        updateVisible();
      },

      /**
       * @param {object|null} view  from dialogueView.build
       * @param {{playingKey?: string|null, openingId?: string|null, canPlay?: (key: string) => boolean, notice?: object|null,
       *   progress?: object|null, neighbours?: {previous: object|null, next: object|null}|null, editor?: object|null}} state
       *   progress: from wordCount, undefined while it isn't known; neighbours: each {text: string|null, progress};
       *   editor: the state of lineEditor, with isLocked while the text can't be changed; openingId: the string a click is opening; notice: {message, tone?, actions?: [{id, label, title?}], link?: {href, label}}
       */
      render(view, state = {}) {
        last = { view, state };
        redraw();
      },

      /** Puts the cursor at the end of the text box. @returns {boolean} whether there is one */
      focusBox() {
        if (!boxAt) return false;
        box.focus({ preventScroll: true });
        box.setSelectionRange(box.value.length, box.value.length);
        return true;
      },

      /** @param {number} fraction  how much of the playing line has been heard */
      setProgress(fraction) {
        for (const { node } of drawn.values()) if (node.querySelector('.on')) node.querySelector('.prog').style.transform = `scaleX(${fraction})`;
      },

      /** @param {string} [background]  the panel's color, for the parts that cover scrolled rows */
      setTheme(theme, background) {
        host.setAttribute('data-theme', theme === 'dark' ? 'dark' : 'light');
        if (background) host.style.setProperty('--panel', background);
      },
    };
  }

  const api = { create, PANE_ID, SETTINGS_KEY };
  NS.dialogueUi = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
