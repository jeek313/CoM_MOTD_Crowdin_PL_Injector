// Wires everything together on the Crowdin editor page.
(function (root) {
  'use strict';
  const NS = root.CoMPL;
  const { util, gameFolder, voiceIndex, audio, crowdinRequests, polishText, playback, crowdinPage, playerUi, messages, speakers, scriptFile, dialogueIndex, triggerNotes,
    crowdinStrings, characterNames, lineJump, dialogueUi, dialogue, sideBySideUi, sideBySide } = NS;
  const doc = root.document;
  const LOG = '[CoM_MOTD_Crowdin_PL_Injector]';
  const LAST_VOICE_KEY = 'CoM_MOTD_PL.lastVoice';
  const SETUP_LATER_KEY = 'CoM_MOTD_PL.setupLater'; // "Not now": the user wants the Polish text only, for now

  const copies = gameFolder.createCopyStore(); // the selected game files, kept so they survive page reloads
  const engine = playback.createPlaybackEngine();
  const polishGuard = util.createLatestGuard();
  const audioGuard = util.createLatestGuard();
  const folderGuard = util.createLatestGuard();
  const copyGuard = util.createLatestGuard();  // the newest copy wins; an older one stops at its next file

  // Firefox content scripts must use content.fetch for same-origin requests that carry the page's cookies.
  // eslint-disable-next-line no-undef
  const pageFetch = typeof content !== 'undefined' && content.fetch ? content.fetch.bind(content) : root.fetch.bind(root);
  // Everything that is asked of Crowdin goes through here.
  const { fetch: fetchFn } = crowdinRequests.create({
    fetchFn: pageFetch,
    storage: { getItem: key => root.localStorage.getItem(key), setItem: (key, value) => root.localStorage.setItem(key, value), removeItem: key => root.localStorage.removeItem(key) },
    onPause: until => console.warn(LOG, `Crowdin turns requests away: nothing more is asked before ${new Date(until).toLocaleTimeString()}`),
  });
  const cookieFn = () => doc.cookie;
  const polish = polishText.createPolishTextService({ fetchFn, cookieFn });

  let copyQueue = Promise.resolve(); // copy saves and clears, one at a time
  let index = null;          // voice index, once the archives are read
  let speakerMap = null;     // who speaks which line, once the game scripts are read
  let folderStatus = null;   // about the game files (shown when there's nothing more specific)
  let lineStatus = null;     // about the current string's audio
  let current = { key: null, stringId: null };
  let entries = [];
  let currentEntry = null;
  let lastAnchorParent = null;
  let termsSeen = '';        // the English line's glossary marks last passed to the player
  let lookSeen = '';         // the English text's font and colour last passed to the player
  let partialDlc = false;    // some voice archives are missing: a missing line may be in one of them
  let indentSeen = null;     // the English text's indent last passed to the player

  const ui = playerUi.createPlayerUi(doc, { onToggle, onSeek, onVoiceStep, onVoicePick, onAction });

  // For names. The section has its own, which drops its requests when the section closes.
  const lookups = crowdinStrings.create({ fetchFn, cookieFn, polish });
  const names = characterNames.create({ strings: lookups });

  const nextFrame = fn => root.requestAnimationFrame(fn);
  let isCompact = false;     // Side-by-Side's rows have their own players: this one only shows messages
  let compactSeen = false;   // what it was when the current string was last loaded

  const section = createSection();
  let rowPlayer = createRowPlayer();

  /** A line's recording, decoded; null when there is none. */
  async function loadAudio(key, voice) {
    const found = index ? index.resolve(key) : [];
    const entry = found.find(e => e.voice === voice) || messages.chooseEntry(found, readLastVoice());
    return entry ? audio.decodeAudio(await voiceIndex.readEntry(entry)) : null;
  }

  // ---------- the Dialogue section ----------

  /** The section, or null if it can't be made: the player works without it. */
  function createSection() {
    try {
      const strings = crowdinStrings.create({ fetchFn, cookieFn, polish });
      const wait = ms => new Promise(done => root.setTimeout(done, ms));
      const isOwn = target => target === ui.host || section.ui.owns(target);
      return dialogue.create({
        createUi: handlers => dialogueUi.create(doc, handlers),
        createJump: onFail => lineJump.create({ doc, page: crowdinPage, bridge: lineJump.createBridge(doc), strings, wait, onFail, isOwn }).jump,
        strings,
        names,
        engine: playback.createPlaybackEngine(),
        hasRecording: key => !!index && index.resolve(key).length > 0,
        loadAudio,
        onPlay: () => { engine.pause(); if (rowPlayer) rowPlayer.pause(); },
        onAction,
        frame: nextFrame,
        wait,
      });
    } catch (err) {
      console.warn(LOG, 'the Dialogue section is not available', err);
      return null;
    }
  }

  /** Whatever goes wrong in the section must not stop the player. */
  function withSection(fn) {
    if (!section) return;
    try { fn(section); } catch (err) { console.warn(LOG, 'the Dialogue section failed', err); }
  }

  const setDialogue = (read, notice) => withSection(s => { s.setNotice(notice); s.setIndex(read); });

  // ---------- the player in Side-by-Side's rows ----------

  /** Or null if it can't be made: then the player under the selected line stays, as in the other view. */
  function createRowPlayer() {
    try {
      return sideBySide.create({
        createUi: handlers => sideBySideUi.create(doc, handlers),
        polishOf: id => polish.get(id),
        names,
        engine: playback.createPlaybackEngine(),
        resolve: key => (index ? index.resolve(key) : []),
        isSpoken: key => !!speakerMap && speakerMap.isSpoken(key),
        speakerOf: key => (speakerMap ? speakerMap.speakerOf(`${key}.WAV`) : null),
        voiceTitle: voice => speakers.voiceTitle(voice, speakerMap),
        loadAudio,
        lastVoice: readLastVoice,
        saveVoice: saveLastVoice,
        termsIn: crowdinPage.termsIn,
        onPlay: () => { engine.pause(); withSection(s => s.pause()); },
        frame: nextFrame,
      });
    } catch (err) {
      console.warn(LOG, 'the player in Side-by-Side is not available', err);
      return null;
    }
  }

  /** If it fails, it is taken away until the page is loaded again, and the usual player takes over. */
  function withRowPlayer(fn) {
    if (!rowPlayer) return;
    try { fn(rowPlayer); } catch (err) {
      console.warn(LOG, 'the player in Side-by-Side failed', err);
      const failed = rowPlayer;
      rowPlayer = null;
      try { failed.sync(null); } catch (_) { /* the usual player works anyway */ }
    }
  }

  let listLook = '';         // the list's background and the English text's look last passed on
  function syncRowPlayer() {
    withRowPlayer(p => {
      const rows = crowdinPage.readRows(doc);
      p.sync(rows);
      if (!p.active) { listLook = ''; return; }
      const color = backgroundOf(rows[0].node), look = util.textStyle(root.getComputedStyle(rows[0].sourceText)), seen = JSON.stringify([color, look]);
      if (seen === listLook) return;
      listLook = seen;
      p.ui.setTheme(util.isDarkColor(color) ? 'dark' : 'light');
      p.ui.setTextStyle(look);
    });
    const next = !!rowPlayer && rowPlayer.active;
    if (next !== isCompact) { isCompact = next; ui.setCompact(next); }
  }

  const setVoicesReady = () => withRowPlayer(p => p.setReady(!!index));

  // ---------- status ----------

  function render() { ui.setStatus(lineStatus || folderStatus); }
  function setFolderStatus(s) { folderStatus = s; render(); }
  function setLineStatus(s) { lineStatus = s; render(); }

  function storageGet(key) { try { return root.localStorage.getItem(key); } catch (_) { return null; } }
  function storageSet(key, value) {
    try { if (value == null) root.localStorage.removeItem(key); else root.localStorage.setItem(key, value); } catch (_) { /* storage blocked */ }
  }

  /** The first-run prompt, or after "Not now" just a quiet link back to it. */
  function setupStatus() {
    return messages.status.noFolder();
  }

  function promptSetup() {
    setFolderStatus(storageGet(SETUP_LATER_KEY) ? messages.status.setupLater() : setupStatus());
    setDialogue(null, messages.dialogue.setup());
  }

  // ---------- theme ----------

  function backgroundOf(node) {
    for (let n = node; n && n.nodeType === 1; n = n.parentElement) {
      const bg = root.getComputedStyle(n).backgroundColor;
      const transparent = !bg || bg === 'transparent' || /rgba\([^)]*,\s*0\)$/.test(bg);
      if (!transparent) return bg;
    }
    return root.getComputedStyle(doc.body).backgroundColor;
  }

  function applyTheme(node) {
    ui.setTheme(util.isDarkColor(backgroundOf(node || doc.body)) ? 'dark' : 'light');
  }

  // ---------- game files ----------

  /** @returns {Promise<boolean>} true when the voice lines are ready to play (all archives, or some) */
  async function useCandidates(candidates, token = folderGuard.next()) {
    setFolderStatus(messages.status.loading());
    setDialogue(null, messages.dialogue.loading());
    const evaluation = await gameFolder.evaluateArchives(candidates);
    if (!folderGuard.isCurrent(token)) return false;
    speakerMap = null;
    partialDlc = evaluation.state === 'dlc-partial';
    if (evaluation.state !== 'ready' && evaluation.state !== 'dlc-partial') {
      index = null;
      setVoicesReady();
      setFolderStatus(messages.status.forEvaluation(evaluation));
      setDialogue(null, messages.dialogue.setup());
      onStringChanged();
      return false;
    }
    const built = await voiceIndex.buildVoiceIndex(evaluation.archives);
    if (!folderGuard.isCurrent(token)) return false;
    index = built;
    setVoicesReady();
    console.info(LOG, `indexed ${built.size} sounds from ${evaluation.archives.length} archives`);
    setFolderStatus(messages.status.forEvaluation(evaluation));
    onStringChanged();
    loadScripts(candidates, token);
    return true;
  }

  /** Reads the speakers, then the conversations, from the game scripts, in the background (playback doesn't wait). */
  async function loadScripts(candidates, token) {
    const archives = scriptFile.scriptArchives(candidates);
    if (!archives.length) { setDialogue(null, messages.dialogue.noScripts()); return; }
    let step = 'speakers';
    try {
      let t0 = Date.now();
      const found = await scriptFile.load(archives);
      if (!found) { if (folderGuard.isCurrent(token)) setDialogue(null, messages.dialogue.noScripts()); return; }
      const { script, subtitles } = found;
      const people = await speakers.analyze(script);
      if (!folderGuard.isCurrent(token)) return;
      speakerMap = people;
      console.info(LOG, `speakers known for ${people.lines} lines (${Date.now() - t0} ms)`);
      if (currentEntry) showLine(currentEntry);
      setVoicesReady();

      step = 'conversations';
      t0 = Date.now();
      const read = await dialogueIndex.build(script, people, { notes: triggerNotes, subtitles: await subtitles() });
      if (!folderGuard.isCurrent(token)) return;
      setDialogue(read, null);
      const { topics, longestSliceMs } = read.stats;
      console.info(LOG, `dialogue index: ${topics} topics (${Date.now() - t0} ms, longest slice ${Math.round(longestSliceMs)} ms)`);
    } catch (err) {
      console.warn(LOG, `reading the ${step} failed`, err);
      if (folderGuard.isCurrent(token)) setDialogue(null, messages.dialogue.readFailed());
    }
  }

  /** The row for an entry: file, voices (each with its characters on hover) and who speaks. */
  function showLine(entry) {
    const shared = entries.length > 1;
    const voiceTitles = {};
    if (shared && speakerMap) for (const e of entries) voiceTitles[e.voice] = speakers.voiceTitle(e.voice, speakerMap);
    ui.setLine({ fileName: entry.name.replace(/\.WAV$/i, ''), voices: shared ? entries.map(e => e.voice) : null, voice: entry.voice, voiceTitles });
    ui.setSpeaker(speakerMap ? speakers.describe(entry, speakerMap, { withVoice: !shared }) : null);
  }

  // ---------- the copy of the selected files ----------

  function queueCopyWork(fn) {
    const run = copyQueue.then(fn, fn);
    copyQueue = run.catch(() => {});
    return run;
  }

  /** Saves the archives the player needs into the browser's storage; they play meanwhile. */
  function keepCopy(candidates) {
    const token = copyGuard.next();
    const stale = () => !copyGuard.isCurrent(token);
    const files = gameFolder.filesToKeep(candidates);
    const settled = folderStatus; // what to show once the copy is saved (nothing, when all is well)
    setFolderStatus(messages.status.copying({ done: 0, total: files.length }));
    return queueCopyWork(async () => {
      if (stale()) return;
      const t0 = Date.now();
      try {
        await copies.save(files, { shouldStop: stale, onProgress: p => { if (!stale()) setFolderStatus(messages.status.copying(p)); } });
        if (stale()) return;
        console.info(LOG, `saved a copy of ${files.length} archives (${Date.now() - t0} ms)`);
        setFolderStatus(settled);
      } catch (err) {
        if (stale() || (err && err.name === 'AbortError')) return;
        console.warn(LOG, 'saving a copy failed', err);
        setFolderStatus(err && err.name === 'QuotaExceededError'
          ? messages.status.copyFailed({ size: util.formatSize(err.needed) })
          : messages.status.copyFailed({ error: (err && err.message) || String(err) }));
      }
    });
  }

  /** @returns {Promise<boolean>} true when a saved copy was found and opened */
  async function openCopy() {
    let candidates = null;
    try { candidates = await copies.load(); } catch (err) { console.warn(LOG, 'could not read the saved copy', err); }
    if (!candidates) return false;
    await useCandidates(candidates);
    return true;
  }

  function onFilesChosen() {
    const files = Array.from(ui.fileInput.files || []);
    ui.fileInput.value = '';
    if (!files.length) return;
    const candidates = gameFolder.candidatesFromFiles(files);
    useCandidates(candidates).then(ready => { if (ready) keepCopy(candidates); }).catch(err => {
      console.warn(LOG, 'reading the selected files failed', err);
      setDialogue(null, messages.dialogue.setup());
      setFolderStatus({ message: `Couldn't read the selected files: ${(err && err.message) || err}`, tone: 'warn', actions: [{ id: 'select-files', label: 'Select files' }] });
    });
  }

  // ---------- actions ----------

  async function onAction(id) {
    try {
      if (id === 'select-files') {
        ui.fileInput.click(); // must stay synchronous: the browser only opens the dialog during the click
      } else if (id === 'not-now') {
        storageSet(SETUP_LATER_KEY, '1');
        setFolderStatus(messages.status.setupLater());
      } else if (id === 'setup') {
        storageSet(SETUP_LATER_KEY, null);
        setFolderStatus(setupStatus());
      }
    } catch (err) {
      console.warn(LOG, `action ${id} failed`, err);
    }
  }

  // ---------- the current string ----------

  function readLastVoice() {
    try {
      const v = Number(root.localStorage.getItem(LAST_VOICE_KEY));
      return Number.isInteger(v) && v > 0 ? v : null;
    } catch (_) { return null; }
  }

  function saveLastVoice(voice) {
    try { if (voice != null) root.localStorage.setItem(LAST_VOICE_KEY, String(voice)); } catch (_) { /* storage blocked */ }
  }

  function onStringChanged() {
    const polishToken = polishGuard.next();
    const audioToken = audioGuard.next();
    engine.unload();
    entries = [];
    currentEntry = null;
    ui.setLine(null);
    ui.setTime(0, 0);
    ui.setControlsEnabled(false);
    lineStatus = null;
    render();

    const { key, stringId } = current;
    compactSeen = isCompact;
    if (isCompact) {
      if (index && messages.looksSpoken(key) && !index.resolve(key).length) setLineStatus(messages.status.noLine(key, { partial: partialDlc }));
      return;
    }
    ui.setPolish(null, 'loading');
    polish.get(stringId, { isUrgent: true }).catch(() => null).then(found => {
      if (!polishGuard.isCurrent(polishToken)) return;
      const text = found || crowdinPage.readPolishFromDom(doc);
      ui.setPolish(text, text ? 'ok' : 'unavailable');
    });

    if (!index || !key) return;
    entries = index.resolve(key);
    if (!entries.length) { setLineStatus(messages.status.noLine(key, { partial: partialDlc })); return; }
    loadEntry(messages.chooseEntry(entries, readLastVoice()), audioToken);
  }

  /** @param {{play?: boolean}} [opts]  play: start once loaded (the user just picked this voice) */
  async function loadEntry(entry, token, { play = false } = {}) {
    currentEntry = entry;
    showLine(entry);
    ui.setControlsEnabled(false);
    try {
      const bytes = await voiceIndex.readEntry(entry);
      if (!audioGuard.isCurrent(token)) return;
      const decoded = await audio.decodeAudio(bytes);
      if (!audioGuard.isCurrent(token)) return;
      engine.load(decoded);
      ui.setTime(0, engine.duration);
      ui.setControlsEnabled(true);
      setLineStatus(null);
      if (play) engine.play();
    } catch (err) {
      if (!audioGuard.isCurrent(token)) return;
      console.warn(LOG, `could not play ${entry.name} from ${entry.archive}`, err);
      const fileName = entry.name.replace(/\.WAV$/i, '');
      setLineStatus(err && err.code === 'stale' ? messages.status.stale() : messages.status.playError(fileName, err));
    }
  }

  /** A voice the user picked (‹ › or the list): load it and play it. */
  function selectEntry(entry) {
    if (!entry || entry === currentEntry) return;
    saveLastVoice(entry.voice);
    const token = audioGuard.next();
    engine.unload();
    ui.setTime(0, 0);
    loadEntry(entry, token, { play: true });
  }

  // ---------- player controls ----------

  function onToggle() { engine.toggle(); }
  function onSeek(fraction) { engine.seek(fraction * engine.duration); }

  function onVoiceStep(delta) {
    if (entries.length < 2) return;
    const i = Math.max(0, entries.indexOf(currentEntry));
    selectEntry(entries[(i + delta + entries.length) % entries.length]);
  }

  function onVoicePick(voice) {
    selectEntry(entries.find(e => e.voice === voice));
  }

  let raf = 0;
  function tick() {
    ui.setTime(engine.position, engine.duration);
    raf = engine.playing ? root.requestAnimationFrame(tick) : 0;
  }
  engine.onChange(() => {
    ui.setPlaying(engine.playing);
    if (engine.playing) { withSection(s => s.pause()); withRowPlayer(p => p.pause()); }
    ui.setTime(engine.position, engine.duration);
    if (engine.playing && !raf) raf = root.requestAnimationFrame(tick);
  });

  // ---------- following the editor ----------

  let panelColor = '';
  function syncSection() {
    const panel = crowdinPage.findRightPanel(doc);
    if (!panel) return;
    section.ui.mount(panel);
    const color = backgroundOf(panel.panes);
    if (color !== panelColor) { panelColor = color; section.ui.setTheme(util.isDarkColor(color) ? 'dark' : 'light', color); }
  }

  function sync() {
    withSection(syncSection);
    syncRowPlayer();
    const cur = crowdinPage.readCurrentString(doc);
    const anchor = cur && crowdinPage.findAnchor(doc, cur.view);
    if (!anchor) {
      if (ui.host.isConnected) { engine.pause(); ui.host.remove(); }
    } else if (!(ui.host.parentNode === anchor.parent && (anchor.before === ui.host || ui.host.nextElementSibling === anchor.before))) {
      anchor.parent.insertBefore(ui.host, anchor.before);
      if (anchor.parent !== lastAnchorParent) { lastAnchorParent = anchor.parent; applyTheme(anchor.parent); }
    }
    if (!cur) return;
    if (cur.key !== current.key || cur.stringId !== current.stringId) {
      current = { key: cur.key, stringId: cur.stringId };
      onStringChanged();
      withSection(s => s.setString(current));
      withRowPlayer(p => p.retry());
    } else if (isCompact !== compactSeen) {
      onStringChanged(); // the other view needs what this one didn't
    }
    // Crowdin marks glossary terms once its glossary has loaded, often after the string shows.
    const terms = crowdinPage.readSourceTerms(doc);
    const seen = terms.map(t => `${t.uid}:${t.text}`).join('|');
    if (seen !== termsSeen) { termsSeen = seen; ui.setTerms(terms); }
    // The Polish text looks like the English text (font, size, colour; follows Crowdin's theme too).
    const src = crowdinPage.sourceElement(doc);
    const look = src ? util.textStyle(root.getComputedStyle(src)) : null;
    const lookKey = JSON.stringify(look);
    if (lookKey !== lookSeen) { lookSeen = lookKey; ui.setTextStyle(look); }
    // The Polish text starts where the English text starts.
    if (src && ui.host.isConnected && !isCompact) {
      const text = src.querySelector('.singular') || src;
      const left = text.getBoundingClientRect().left + (parseFloat(root.getComputedStyle(text).paddingLeft) || 0);
      const indent = Math.round(left - ui.host.getBoundingClientRect().left);
      if (indent !== indentSeen) { indentSeen = indent; ui.setIndent(indent); }
    }
  }

  // ---------- start ----------

  async function init() {
    ui.setControlsEnabled(false);
    ui.fileInput.addEventListener('change', onFilesChosen);
    crowdinPage.observeEditor(doc, sync);
    sync();
    if (!(await openCopy())) promptSetup();
  }

  init().catch(err => console.error(LOG, 'start-up failed', err));
})(globalThis);
