// Runs the "Dialogue" section: finds the conversation of the selected string, loads its texts, and answers clicks.
// Requests nothing while the section is closed.
(function (root) {
  'use strict';
  const NS = (root.CoMPL = root.CoMPL || {});
  const util = NS.util || require('./util.js');
  const messages = NS.messages || require('./messages.js');
  const crowdinStrings = NS.crowdinStrings || require('./crowdinStrings.js');
  const dialogueView = NS.dialogueView || require('./dialogueView.js');
  const wordCount = NS.wordCount || require('./wordCount.js');
  const linePlayer = NS.linePlayer || require('./linePlayer.js');
  const lineEditor = NS.lineEditor || require('./lineEditor.js');
  const sharedLines = NS.sharedLines || require('./sharedLines.js');

  const LOG = '[CoM_MOTD_Crowdin_PL_Injector]';
  const SAVED_AFTER_MS = 1500; // Crowdin moves to the next string before the last one is saved
  const ARRIVED_AFTER_MS = 1000; // a pressed row is the selected string well before this
  const LEAVES_MS = 500, STEP_MS = 50; // Crowdin has gone to its next string this long after saving, if it goes at all
  const NEXT = 'next'; // stands for the ID of a line that isn't known yet

  /**
   * @param {object} deps
   * @param {(handlers: object) => object} deps.createUi                    see dialogueUi.create
   * @param {(onFail: (url: string) => void) => Function} deps.createJump   gives lineJump's jump(string, how)
   * @param {object} deps.strings                                           from crowdinStrings
   * @param {object} deps.names                                             from characterNames
   * @param {object} deps.engine                                            from playback, the section's own
   * @param {object} deps.box                                               from crowdinBox
   * @param {(key: string) => boolean} deps.hasRecording
   * @param {(key: string, voice: number|null) => Promise<object|null>} deps.loadAudio
   * @param {() => void} deps.onPlay                                        a line here starts playing
   * @param {(id: string) => void} deps.onAction                            a button of a notice from setNotice
   * @param {(fn: () => void) => void} deps.frame                           requestAnimationFrame
   * @param {(ms: number) => Promise<void>} deps.wait
   */
  function create({ createUi, createJump, strings, names, engine, box, hasRecording, loadAudio, onPlay, onAction, frame, wait }) {
    let index = null;
    let notice = null;         // why there is no index
    let isVisible = false;
    let current = { key: null, stringId: null };
    let isChangedWhileHidden = false;
    // The conversation shown: {status, places, at, conversation, neighbours, toggled, fileId, isLoaded, failure, isComplete}.
    // isLoaded: its strings are there; failure: the error if some texts can't be had; isComplete: also the choices only found by their words, or null if they can't be had.
    // neighbours: the character's conversations before and after it, {previous, next}, each {place, conversation, fileId, isComplete} or null.
    let open = null;
    let view = null;
    let problem = null;        // a jump or a recording that failed
    let opening = null;        // ID of the string a click is opening
    let deferred = null;       // a string Crowdin selected on the way there
    let cursorFor = null;      // ID of the string whose text box gets the cursor as soon as it is there
    // From the user's save until the next line of the conversation is ready: {target: its string's ID, hold, arrival, isRepeated}.
    // hold: keeps the cursor here; arrival: stands for the time after Crowdin got there, null before; isRepeated: it was opened twice.
    let moving = null;
    let isListening = false;   // to what Crowdin saves
    let isDrawing = false;
    const showGuard = util.createLatestGuard(), neighbourGuard = util.createLatestGuard(), openGuard = util.createLatestGuard();
    const polish = new Map();  // string's ID -> text, null when there is none
    const asked = new Set();   // IDs whose Polish is on its way
    const missing = new Set(); // IDs whose Polish failed, or was dropped when the section closed: asked for again when the user goes on
    const byText = new Map();  // Czech text -> the choices in Crowdin that have it

    const ui = createUi({ onLine, onPlay: onPlayLine, onToggle, onToggleAll, onPlace, onNeighbour, onVisible, onRowsShown: ids => ids.forEach(askPolish), onAction: onUiAction,
      onType: text => editor.type(text), onSave });
    const player = linePlayer.create({ engine, loadAudio, onPlay, frame, onChange: drawSoon, onProgress: ui.setProgress });
    const editor = lineEditor.create({ box, wait, onChange: drawSoon, savedText: id => (strings.byId(id) || {}).cs });
    const jump = createJump(url => { problem = messages.dialogue.jumpFailed(url); });

    // ---- reading a conversation ----

    /** Everything in a conversation that has a string in Crowdin: its lines, and the texts of its choices. */
    function partsOf({ topic, steps }) {
      const lines = [], links = topic ? [topic] : [];
      (function walk(list) {
        for (const s of list) {
          if (s.t === 'line') lines.push(s);
          for (const o of s.options || []) { if (s.t === 'choices' && o.links) links.push(o.links); walk(o.steps); }
        }
      })(steps);
      return { lines, links };
    }

    const lineString = line => strings.getLine(line, current.stringId);
    const byName = links => crowdinStrings.resolve(links, strings.get);

    /** The Crowdin string of a choice. By its text only if there is no doubt: the selected one, one from the same file, or the only one. */
    function resolve(links, fileId = open && open.fileId) {
      const named = byName(links), same = named || !links ? [] : byText.get(links.text) || [];
      return named || same.find(s => s.id === current.stringId) || same.find(s => s.fileId === fileId) || (same.length === 1 ? same[0] : null);
    }

    /** The file of a conversation's own lines; lines that many characters share are in another one. */
    function fileOf(conversation) {
      const known = partsOf(conversation).lines.filter(l => !l.shared).map(lineString).find(Boolean);
      return known ? known.fileId : null;
    }

    /** How much of a conversation is translated and approved. Each of its strings counts once. Undefined: not known yet. */
    function progressOf({ conversation, fileId, isComplete }) {
      if (!conversation || !isComplete) return isComplete === null ? null : undefined;
      const { lines, links } = partsOf(conversation);
      const found = [...lines.map(lineString), ...links.map(l => resolve(l, fileId))].filter(Boolean);
      return wordCount.progress([...new Map(found.map(s => [s.id, s])).values()]);
    }

    /** What opens a conversation: Marvin's words, or the first spoken line. In Czech, or null while it isn't known. */
    function wordsOf({ conversation, fileId }) {
      const { topic } = conversation, [first] = partsOf(conversation).lines;
      const string = topic ? resolve(topic, fileId) : first && lineString(first);
      return (string && string.cs) || (topic && topic.text) || null;
    }

    /** The first string of a conversation, if possible in the character's own file: lines that many characters share are in another one. */
    function firstString({ conversation, fileId }) {
      const { topic } = conversation, found = [topic && resolve(topic, fileId), ...partsOf(conversation).lines.map(lineString)].filter(Boolean);
      return found.find(s => s.fileId === fileId) || found[0] || null;
    }

    const isIn = (conversation, stringId) => {
      const { lines, links } = partsOf(conversation);
      return lines.some(l => (strings.getLine(l, stringId) || {}).id === stringId) || links.some(l => (resolve(l) || {}).id === stringId);
    };

    // ---- drawing ----

    function viewNow() {
      if (!open) return null;
      const { status, places, at, conversation, toggled, isLoaded, isLooking } = open;
      if (isLooking) return { id: null, header: null, rows: [], message: messages.dialogue.LOOKING, needPolish: [] };
      return dialogueView.build({
        conversation, status, get: lineString, resolve, polish: id => polish.get(id), selectedId: current.stringId, selectedKey: current.key,
        toggled, places: { index: at, count: places.length }, questTitle: index.questTitle, names: names.of, isLoading: !isLoaded,
      });
    }

    const failureNotice = err => (err.code === 'paused' ? messages.dialogue.paused(err.until) : messages.dialogue.textsFailed());

    function draw() {
      if (!isVisible) return;
      view = viewNow();
      const buttonOf = side => side && { text: wordsOf(side), progress: progressOf(side) }, { neighbours = null } = open || {};
      ui.render(view, {
        progress: progressOf(open || {}),
        neighbours: neighbours && { previous: buttonOf(neighbours.previous), next: buttonOf(neighbours.next) },
        playingKey: player.isPlaying ? player.id : null, canPlay: hasRecording, openingId: opening, editor: editorNow(),
        notice: problem || (open && open.failure ? failureNotice(open.failure) : null) || notice,
      });
      if (view) view.needPolish.forEach(askPolish);
      const { state } = editor;
      if (cursorFor && !opening && state && state.id === cursorFor && state.isEditable && ui.focusBox()) cursorFor = null;
    }

    /** Until the next line is ready, the box stays where it is with the cursor, but takes no text. */
    const editorNow = () => (editor.state && isLeaving() ? { ...editor.state, isEditable: true, isLocked: true } : editor.state);

    /** Draws once for everything that arrives until the next frame. */
    function drawSoon() {
      if (isDrawing) return;
      isDrawing = true;
      frame(() => { isDrawing = false; draw(); });
    }

    // ---- texts ----

    /** Loads a conversation's strings. `onPart` is called whenever some of them are there. */
    async function loadStrings(conversation, onPart, { force = false, extra = [] } = {}) {
      const { lines, links } = partsOf(conversation);
      const prefixes = crowdinStrings.prefixesFor([...extra, ...lines.map(l => (l.shared ? `$${l.shared}` : l.key)), ...links.flatMap(l => l.names)]);
      await Promise.all(prefixes.map(p => strings.load([p], { force }).then(onPart)));
    }

    /** Then its choices that Crowdin has under another name, by their Czech text. */
    async function loadByWords(conversation, onPart) {
      const { links } = partsOf(conversation);
      const texts = new Set(links.filter(l => l.text && !byName(l) && !byText.has(l.text)).map(l => l.text));
      await Promise.all([...texts].map(text => strings.findCzech(text).then(found => { byText.set(text, found); onPart(); })));
    }

    /** @param {string|null} key  a string to load too, usually the selected one */
    async function load(force = false, key = current.key) {
      const token = showGuard.next(), isCurrent = () => showGuard.isCurrent(token), shown = open;
      const { conversation } = shown, onPart = () => { if (isCurrent()) drawSoon(); };
      shown.failure = null;
      askMissing();
      if (shown.isComplete === null) shown.isComplete = false;
      names.load([conversation.npc, ...partsOf(conversation).lines.map(l => l.who)]).then(isNew => { if (isNew) onPart(); });
      try {
        await loadStrings(conversation, onPart, { force, extra: key ? [key] : [] });
      } catch (err) {
        if (!isCurrent()) return;
        console.warn(LOG, 'loading the texts of a conversation failed', err);
        shown.failure = err;
        for (const part of [shown, ...sidesOf(shown)]) part.isComplete = null;
        draw();
        return;
      }
      if (!isCurrent()) return;
      shown.fileId = fileOf(conversation);
      shown.isLoaded = true;
      draw();
      let isComplete = true;
      try { await loadByWords(conversation, onPart); } catch (_) { isComplete = null; } // a choice stays without its string: the numbers would be wrong
      if (!isCurrent()) return;
      shown.isComplete = isComplete;
      drawSoon();
      sidesOf(shown).forEach(side => loadSide(side, isCurrent));
    }

    const sidesOf = ({ neighbours }) => (neighbours ? [neighbours.previous, neighbours.next].filter(Boolean) : []);

    /** The previous or next conversation: for its words and percentages, and so that it opens at once. */
    async function loadSide(side, isCurrent) {
      const onPart = () => { if (isCurrent()) drawSoon(); };
      if (side.isComplete === null) side.isComplete = false;
      try {
        await loadStrings(side.conversation, onPart);
        side.fileId = fileOf(side.conversation);
        if (!isCurrent()) return;
        await loadByWords(side.conversation, onPart);
        side.isComplete = true;
      } catch (_) {
        side.isComplete = null;
      }
      onPart();
    }

    function askPolish(id) {
      if (polish.has(id) || asked.has(id)) return;
      asked.add(id);
      strings.polishOf(id).then(text => polish.set(id, text), err => {
        missing.add(id);
        if (err.code === 'cancelled') return;
        polish.set(id, null);
        if (err.code === 'paused' && open) open.failure = err;
      }).then(() => { asked.delete(id); drawSoon(); });
    }

    function askMissing() {
      const ids = [...missing];
      forgetMissing();
      ids.forEach(askPolish);
    }
    function forgetMissing() {
      for (const id of missing) polish.delete(id);
      missing.clear();
    }

    // ---- which conversation ----

    function enter(status, places, at) {
      player.stop();
      forgetMissing();
      const siblings = index.siblings(places[at]);
      const sideOf = place => place && { place, conversation: index.conversation(place), fileId: null, isComplete: false };
      open = { status, places, at, conversation: index.conversation(places[at]), neighbours: siblings && { previous: sideOf(siblings.previous), next: sideOf(siblings.next) }, toggled: new Map(), isLoaded: false, failure: null, isComplete: false, fileId: null };
    }

    /** Shows the conversation of the selected string: the one already open if the string is in it, else its first. */
    function show(force = false) {
      showGuard.next();
      const { key, stringId } = current;
      if (!index || !key) { open = null; draw(); return; }
      const status = index.status(key), places = index.places(key);
      if (open && open.conversation) {
        const { place } = open.conversation, at = places.findIndex(p => p.id === place.id);
        if (at >= 0 || isIn(open.conversation, stringId)) {
          // Branches that are open stay open. A closed one opens if the string is in it.
          const toggled = new Map(view ? view.rows.filter(r => r.open).map(r => [r.optionId, true]) : []);
          Object.assign(open, at >= 0 ? { status, places, at } : { status: 'conversation', places: [place], at: 0 }, { toggled });
          draw();
          load(force);
          return;
        }
      }
      if (places.length) {
        enter(status, places, 0);
        draw();
        load(force);
      } else if (status === 'unplaced') {
        placeByText();
      } else {
        player.stop();
        open = { status, places, at: 0, conversation: null, toggled: new Map(), isLoaded: true };
        draw();
      }
    }

    /** A choice whose key says nothing: finds the conversation that offers the same words. */
    async function placeByText() {
      const token = showGuard.next(), { key, stringId } = current;
      player.stop();
      const looking = open = { status: 'unplaced', places: [], at: 0, conversation: null, toggled: new Map(), isLoaded: false, isLooking: true };
      draw();
      try {
        await strings.load(crowdinStrings.prefixesFor([key]));
      } catch (err) {
        if (!showGuard.isCurrent(token)) return;
        console.warn(LOG, 'loading a choice failed', err);
        looking.failure = err;
      }
      if (!showGuard.isCurrent(token)) return;
      looking.isLooking = false;
      const string = strings.byId(stringId) || strings.get(key), places = string && string.cs ? index.placeByText(string.cs) : [];
      if (places.length) enter('conversation', places, 0);
      draw();
      if (places.length) load();
    }

    // ---- the user ----

    function onVisible(visible) {
      isVisible = visible;
      if (!visible) stopMoving();
      followString();
      if (!visible) {
        showGuard.next();
        strings.cancel();
        player.rest();
        return;
      }
      show(isChangedWhileHidden); // what was loaded before may have been edited since
      isChangedWhileHidden = false;
    }

    function onToggle(optionId) {
      const row = view.rows.find(r => r.optionId === optionId);
      open.toggled.set(optionId, !row.open);
      draw();
    }

    function onToggleAll(groupId, isOpen) {
      for (const id of view.rows.find(r => r.kind === 'group' && r.id === groupId).optionIds) open.toggled.set(id, isOpen);
      draw();
    }

    function onPlace(delta) {
      const { status, places, at } = open;
      enter(status, places, (at + delta + places.length) % places.length);
      draw();
      load();
    }

    /** Shows the character's previous or next conversation, and opens its first line in Crowdin. */
    async function onNeighbour(delta) {
      const { neighbours } = open, side = neighbours && (delta < 0 ? neighbours.previous : neighbours.next);
      if (!side) return;
      const token = neighbourGuard.next();
      problem = null;
      if (opening || isLeaving()) opening = NEXT; // what the jump under way still selects isn't followed
      letGo();
      enter('conversation', [side.place], 0);
      draw();
      const shown = open;
      await load(false, null);
      if (!neighbourGuard.isCurrent(token)) return;
      const first = open === shown && isVisible ? firstString(shown) : null;
      if (first) openLine(first.id, true);
      else if (opening === NEXT) arrive(null, true);
    }

    /** Nothing is being opened any more. @param isStaying  show the same conversation, wherever Crowdin has ended up */
    function arrive(failure, isStaying) {
      const next = deferred;
      letGo();
      opening = deferred = null;
      if (next) change(next, failure, isStaying); else draw();
    }

    /** @param {boolean} isEdit  the Czech text was clicked: the cursor goes into the section's own box, not Crowdin's */
    function onLine(id, isEdit) {
      letGo();
      cursorFor = isEdit ? id : null;
      if (deferred && !opening && id === deferred.stringId) { arrive(null); return; } // Crowdin has just gone there by itself
      if (id !== idInCrowdin() || opening) { openLine(id); return; }
      draw(); // the box may have to move: a string can be there twice
      waitForBox();
    }

    /** Crowdin may show its box a moment after the string. Later, the cursor would be taken from something else. */
    function waitForBox() {
      const id = cursorFor;
      if (id) wait(ARRIVED_AFTER_MS).then(() => { if (cursorFor === id && !opening) cursorFor = null; });
    }

    /** Crowdin can be at another string than the section, which waits for the one that is being opened. */
    const idInCrowdin = () => (deferred || current).stringId;

    /**
     * Opens a line in Crowdin. The section stays as it is until Crowdin is there.
     * @param isStaying  show the same conversation if that fails
     * @param keepsList  only if the line is in Crowdin's list as the user has it; else go on from where Crowdin is
     */
    async function openLine(id, isStaying = false, keepsList = false) {
      const string = strings.byId(id);
      if (!string || id === opening || (id === idInCrowdin() && !opening)) return;
      const token = openGuard.next();
      problem = null;
      opening = id;
      draw();
      const outcome = await jump(string, { keepsList });
      if (opening === id && !['failed', 'cancelled', 'unlisted'].includes(outcome)) await wait(ARRIVED_AFTER_MS);
      if (opening !== id || !openGuard.isCurrent(token)) return;
      if (outcome === 'unlisted') cursorFor = idInCrowdin();
      const hasFailed = outcome === 'failed';
      arrive(hasFailed ? problem : null, isStaying && hasFailed);
    }

    function onUiAction(id) {
      if (id !== messages.dialogue.RETRY) onAction(id); // at once: a file dialog only opens during the click
      else if (open && open.conversation) { load(); draw(); } else show();
    }

    // ---- playing ----

    async function onPlayLine(key, voice) {
      problem = null;
      const failure = await player.toggle(key, voice);
      if (failure) problem = failure;
      drawSoon();
    }

    // ---- after a save, on to the next line ----

    const isLeaving = () => !!moving && !moving.arrival;

    function letGo() {
      if (moving) moving.hold.release();
      moving = null;
    }

    /** Stays where Crowdin is, unless a line is still being opened. */
    function stopMoving() {
      if (!moving) return;
      if (opening) letGo(); else arrive(null);
    }

    /** The next row on screen with a string of its own. Lines that many characters share are in another file. */
    function idAfter(rowId) {
      const at = view.rows.findIndex(r => r.rowId === rowId);
      if (at < 0) return null;
      const before = new Set(view.rows.slice(0, at + 1).map(r => r.id));
      const next = view.rows.slice(at + 1).find(r => r.kind !== 'group' && r.id && !before.has(r.id) && !sharedLines.parse((strings.byId(r.id) || {}).key));
      return next ? next.id : null;
    }

    /** Saves the line. If Crowdin is set to go to the next string then, the next line of the conversation opens instead of it. */
    async function onSave(rowId) {
      if (isLeaving() || !editor.state) return;
      letGo();
      const { id } = editor.state, next = idAfter(rowId);
      const mine = moving = { target: next || id, hold: null, arrival: null, isRepeated: false };
      mine.hold = box.holdFocus(ui.box, () => { if (moving === mine) stopMoving(); });
      const saving = editor.save();
      if (editor.state.isBusy) draw(); // at once: what is typed now isn't part of the saved text
      const goesOn = await saving && await box.movesOn();
      for (let waited = 0; goesOn && moving === mine && !deferred && waited < LEAVES_MS; waited += STEP_MS) await wait(STEP_MS);
      if (moving !== mine) return;
      if (!goesOn || (!deferred && !next)) stopMoving(); else openNext();
    }

    function openNext() {
      const { target } = moving;
      cursorFor = target;
      if (idInCrowdin() === target) { arriveAt(deferred); return; }
      openLine(target, true, true);
      if (opening !== target) stopMoving(); // it can't be opened
    }

    /** Crowdin is at the next line. Its own next string can still come after it: then the line is opened once more. */
    function arriveAt(next) {
      const mine = moving, arrival = mine.arrival = {};
      opening = deferred = null;
      change(next);
      wait(ARRIVED_AFTER_MS).then(() => { if (moving === mine && mine.arrival === arrival) letGo(); });
    }

    /** @returns {boolean} whether the string Crowdin has selected is taken care of */
    function selectedWhileMoving(next) {
      if (next.stringId === moving.target && opening) { arriveAt(next); return true; }
      if (moving.arrival) {
        if (next.stringId === moving.target) return false;
        if (moving.isRepeated) { letGo(); return false; }
        Object.assign(moving, { arrival: null, isRepeated: true });
        deferred = next;
        openNext();
        return true;
      }
      deferred = next.stringId === current.stringId ? null : next;
      return true;
    }

    // ---- the editor ----

    /** The selected string is the one that can be edited. */
    function followString() {
      const id = isVisible && index ? current.stringId : null;
      if (id && !isListening) { isListening = true; box.onSaved(onSaved); }
      editor.select(id);
    }

    function onSaved(id) {
      if (!isVisible) { isChangedWhileHidden = true; return; }
      strings.refresh(id).then(drawSoon).catch(() => { /* it's asked for again when Crowdin leaves the string */ });
    }

    function change(next, message = null, isStaying = false) {
      const left = current.stringId;
      current = next;
      problem = message;
      if (cursorFor !== next.stringId) cursorFor = null;
      followString();
      waitForBox();
      if (!isVisible) { isChangedWhileHidden = true; return; }
      if (isStaying) draw(); else show();
      // Most likely edited: ask for it again.
      if (left) wait(SAVED_AFTER_MS).then(() => (isVisible ? strings.refresh(left).then(drawSoon) : null)).catch(() => { /* it stays as it was */ });
    }

    return {
      ui,
      /** @param {{key: string, stringId: string}} next  the string selected in Crowdin */
      setString(next) {
        if (moving && selectedWhileMoving(next)) return;
        if (opening && next.stringId !== opening) { deferred = next; return; } // opening a file selects its first string
        opening = deferred = null;
        change(next);
      },
      setIndex(next) {
        stopMoving();
        index = next;
        player.stop();
        open = null;
        followString();
        if (isVisible) show();
      },
      /** @param {object|null} next  what to show while there is no index, in the player's status format */
      setNotice(next) { notice = next; draw(); },
      pause: () => player.pause(),
    };
  }

  const api = { create };
  NS.dialogue = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
