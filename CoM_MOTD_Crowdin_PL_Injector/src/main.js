// Wires everything together on the Crowdin editor page.
(function (root) {
  'use strict';
  const NS = root.CoMPL;
  const { util, gameFolder, voiceIndex, audio, polishText, playback, crowdinPage, playerUi, messages, speakers } = NS;
  const doc = root.document;
  const LOG = '[CoM_MOTD_Crowdin_PL_Injector]';
  const LAST_VOICE_KEY = 'CoM_MOTD_PL.lastVoice';
  const SETUP_LATER_KEY = 'CoM_MOTD_PL.setupLater'; // "Not now": the user wants the Polish text only, for now

  const canPick = gameFolder.supportsFolderPicker(root);
  const store = canPick ? gameFolder.createHandleStore() : null;
  const copies = gameFolder.createCopyStore(); // selected files, kept so they survive page reloads
  const engine = playback.createPlaybackEngine();
  const polishGuard = util.createLatestGuard();
  const audioGuard = util.createLatestGuard();
  const folderGuard = util.createLatestGuard();
  const copyGuard = util.createLatestGuard();  // the newest copy wins; an older one stops at its next file

  // Firefox content scripts must use content.fetch for same-origin requests that carry the page's cookies.
  // eslint-disable-next-line no-undef
  const fetchFn = typeof content !== 'undefined' && content.fetch ? content.fetch.bind(content) : root.fetch.bind(root);
  const polish = polishText.createPolishTextService({
    fetchFn,
    cookieFn: () => doc.cookie,
    domFallbackFn: () => crowdinPage.readPolishFromDom(doc),
  });

  let storedHandle = null;   // the remembered folder (Chromium)
  let source = null;         // 'folder' | 'files' — where the current archives came from
  let fromCopy = false;      // the archives are the browser's saved copy (a game update leaves it behind)
  let copyQueue = Promise.resolve(); // copy saves and clears, one at a time
  let index = null;          // voice index, once the archives are read
  let speakerMap = null;     // who speaks which line, once the game scripts are read
  let folderStatus = null;   // about the game folder (shown when there's nothing more specific)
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
    return messages.status.noFolder({ canPick });
  }

  function promptSetup() {
    setFolderStatus(storageGet(SETUP_LATER_KEY) ? messages.status.setupLater() : setupStatus());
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

  // ---------- game folder ----------

  async function openFolder(handle) {
    const token = folderGuard.next();
    source = 'folder';
    fromCopy = false;
    setFolderStatus(messages.status.loading());
    try {
      const dataDir = await gameFolder.findDataDir(handle);
      const candidates = dataDir ? await gameFolder.candidatesFromDir(dataDir) : new Map();
      await useCandidates(candidates, token);
    } catch (err) {
      if (!folderGuard.isCurrent(token)) return;
      console.warn(LOG, 'reading the game folder failed', err);
      if (err && err.name === 'NotAllowedError') setFolderStatus(messages.status.renewAccess());
      else if (err && (err.name === 'NotFoundError' || err.name === 'NotReadableError')) setFolderStatus(messages.status.stale({ canPick }));
      else setFolderStatus({ message: `Couldn't read the game folder: ${(err && err.message) || err}`, tone: 'warn', actions: [{ id: 'choose-folder', label: 'Choose game folder' }] });
    }
  }

  /** @returns {Promise<boolean>} true when the voice lines are ready to play (all archives, or some) */
  async function useCandidates(candidates, token = folderGuard.next()) {
    setFolderStatus(messages.status.loading());
    const evaluation = await gameFolder.evaluateArchives(candidates);
    if (!folderGuard.isCurrent(token)) return false;
    speakerMap = null;
    partialDlc = evaluation.state === 'dlc-partial';
    const how = { canPick, source };
    if (evaluation.state !== 'ready' && evaluation.state !== 'dlc-partial') {
      index = null;
      setFolderStatus(messages.status.forEvaluation(evaluation, how));
      onStringChanged();
      return false;
    }
    const built = await voiceIndex.buildVoiceIndex(evaluation.archives);
    if (!folderGuard.isCurrent(token)) return false;
    index = built;
    console.info(LOG, `indexed ${built.size} sounds from ${evaluation.archives.length} archives`);
    setFolderStatus(messages.status.forEvaluation(evaluation, how));
    onStringChanged();
    loadSpeakers(candidates, token);
    return true;
  }

  /** Reads who speaks which line from the game scripts, in the background (playback doesn't wait). */
  function loadSpeakers(candidates, token) {
    const archives = speakers.scriptArchives(candidates);
    if (!archives.length) return;
    const t0 = Date.now();
    speakers.loadSpeakers(archives).then(map => {
      if (!map || !folderGuard.isCurrent(token)) return;
      speakerMap = map;
      console.info(LOG, `speakers known for ${map.lines} lines (${Date.now() - t0} ms)`);
      if (currentEntry) showLine(currentEntry);
    }).catch(err => console.warn(LOG, 'reading speakers failed', err));
  }

  /** The row for an entry: file, voices (each with its characters on hover) and who speaks. */
  function showLine(entry) {
    const shared = entries.length > 1;
    const voiceTitles = {};
    if (shared && speakerMap) for (const e of entries) voiceTitles[e.voice] = speakers.voiceTitle(e.voice, speakerMap);
    ui.setLine({ fileName: entry.name.replace(/\.WAV$/i, ''), voices: shared ? entries.map(e => e.voice) : null, voice: entry.voice, voiceTitles });
    ui.setSpeaker(speakerMap ? speakers.describe(entry, speakerMap, { withVoice: !shared }) : null);
  }

  // ---------- the copy (no folder access: Firefox, or a game under Program Files) ----------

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
        fromCopy = true;
        if (storedHandle) { // the copy is the newer choice
          storedHandle = null;
          try { await store.clear(); } catch (err) { console.warn(LOG, 'could not forget the folder', err); }
        }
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

  /** Stops any copy in progress and removes the saved one (a folder was chosen instead). */
  function dropCopy() {
    copyGuard.next();
    queueCopyWork(() => copies.clear()).catch(err => console.warn(LOG, 'could not remove the copy', err));
  }

  /** @returns {Promise<boolean>} true when a saved copy was found and opened */
  async function openCopy() {
    let candidates = null;
    try { candidates = await copies.load(); } catch (err) { console.warn(LOG, 'could not read the saved copy', err); }
    if (!candidates) return false;
    source = 'files';
    fromCopy = true;
    await useCandidates(candidates);
    return true;
  }

  function onFilesChosen() {
    const files = Array.from(ui.fileInput.files || []);
    ui.fileInput.value = '';
    if (!files.length) return;
    source = 'files';
    fromCopy = false;
    const candidates = gameFolder.candidatesFromFiles(files);
    useCandidates(candidates).then(ready => { if (ready) keepCopy(candidates); }).catch(err => {
      console.warn(LOG, 'reading the selected files failed', err);
      setFolderStatus({ message: `Couldn't read the selected files: ${(err && err.message) || err}`, tone: 'warn', actions: [{ id: 'select-files', label: 'Select files' }] });
    });
  }

  // ---------- actions ----------

  async function onAction(id) {
    try {
      if (id === 'select-files') {
        ui.fileInput.click(); // must stay synchronous: the browser only opens the dialog during the click
      } else if (id === 'choose-folder') {
        const handle = await gameFolder.pickGameFolder(root);
        if (!handle) { setFolderStatus(messages.status.pickerCancelled()); return; }
        storedHandle = handle;
        try { await store.save(handle); } catch (err) { console.warn(LOG, 'could not remember the folder', err); }
        dropCopy();
        await openFolder(handle);
      } else if (id === 'allow-access') {
        if (!storedHandle) { setFolderStatus(setupStatus()); return; }
        const state = await gameFolder.ensurePermission(storedHandle, { request: true });
        if (state === 'granted') await openFolder(storedHandle);
        else setFolderStatus(messages.status.renewAccess());
      } else if (id === 'retry' || id === 'check-again') {
        setLineStatus(null);
        if (source === 'folder' && storedHandle) await openFolder(storedHandle);
        else if (!(fromCopy && await openCopy())) { index = null; setFolderStatus(setupStatus()); onStringChanged(); }
      } else if (id === 'not-now') {
        storageSet(SETUP_LATER_KEY, '1');
        setFolderStatus(messages.status.setupLater());
      } else if (id === 'setup') {
        storageSet(SETUP_LATER_KEY, null);
        setFolderStatus(setupStatus());
      }
    } catch (err) {
      console.warn(LOG, `action ${id} failed`, err);
      if (id === 'choose-folder') setFolderStatus(messages.status.pickerCancelled());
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
    ui.setPolish(null, 'loading');
    polish.get(stringId).then(result => {
      if (polishGuard.isCurrent(polishToken)) ui.setPolish(result.text, result.text ? 'ok' : 'unavailable');
    });

    if (!index || !key) return;
    entries = index.resolve(key);
    if (!entries.length) { setLineStatus(messages.status.noLine(key, { partial: partialDlc, copy: fromCopy })); return; }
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
      setLineStatus(err && err.code === 'stale' ? messages.status.stale({ canPick }) : messages.status.playError(fileName, err));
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
    ui.setTime(engine.position, engine.duration);
    if (engine.playing && !raf) raf = root.requestAnimationFrame(tick);
  });

  // ---------- following the editor ----------

  function sync() {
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
    if (src && ui.host.isConnected) {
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
    if (canPick) {
      try { storedHandle = await store.load(); } catch (err) { console.warn(LOG, 'could not read the remembered folder', err); }
    }
    if (!storedHandle) {
      if (!(await openCopy())) promptSetup();
      return;
    }
    let state = 'prompt';
    try { state = await gameFolder.ensurePermission(storedHandle, { request: false }); } catch (_) { /* treat as prompt */ }
    if (state === 'granted') await openFolder(storedHandle);
    else setFolderStatus(messages.status.renewAccess());
  }

  init().catch(err => console.error(LOG, 'start-up failed', err));
})(globalThis);
