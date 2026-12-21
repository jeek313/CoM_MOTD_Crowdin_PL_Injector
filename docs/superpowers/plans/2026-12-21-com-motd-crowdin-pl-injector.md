# CoM_MOTD_Crowdin_PL_Injector Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A browser extension that shows each Crowdin string's Polish text and plays its Polish voice line, read straight from the user's local Archolos install, directly below the translation box.

**Architecture:** A Manifest V3 extension made only of content scripts. Pure modules do the work: a VDFS archive reader, a WAV / IMA ADPCM decoder, a voice index, game-folder validation, a Polish-text service and a playback engine. These are unit-tested in Node. Thin browser-facing modules (Crowdin page adapters, Shadow-DOM player UI, `main.js` wiring) are verified on the live Crowdin page.

**Tech Stack:** Plain JavaScript (ES2020), Web Audio, the File System Access API (Chromium) with an `<input type=file>` fallback, IndexedDB, and Node 22 `node:test` for tests.

**Spec:** `docs/2026-12-21-voice-line-player-design.md`

## Global Constraints

- **Name and folder.** The extension's name is exactly `CoM_MOTD_Crowdin_PL_Injector`. It lives in the folder `CoM_MOTD_Crowdin_PL_Injector/` at the repo root; that folder is what users load unpacked.
- **No dependencies.**
  - No build step and no runtime dependencies.
  - Tests use only Node 22 built-ins (`node:test`, `node:assert/strict`, `node:fs`). No `npm install`.
- **Module pattern.** Every `src/*.js` file is a classic script: an IIFE that registers its API on `globalThis.CoMPL.<module>`, and also sets `module.exports` when `module` exists, so Node tests can `require` it.
  - A file that needs another module gets it as `NS.<module> || require('./<file>.js')`. In the browser, `NS.<module>` is already set because the manifest loads files in order.
- **Manifest.**
  - Manifest V3.
  - One `content_scripts` entry matching `https://crowdin.com/editor/the-chronicles-of-myrtana/*`, with `run_at: "document_idle"`.
  - No `permissions` and no `host_permissions`.
- **Read-only towards Crowdin.**
  - Never click, type, save or submit anything in Crowdin.
  - The only network request is `GET /backend/suggestions/all_languages?...` (see Task 5).
- **Player controls.**
  - `tabindex="-1"`.
  - `mousedown` calls `preventDefault()`, so the translation box keeps focus.
  - No keyboard shortcuts.
- **Text safety.** Any text from Crowdin or the game is inserted with `textContent` only, never `innerHTML`.
- **Git.** The repo is local only, with a commit per task (`git init` in Task 1). Nothing is pushed.
- **Values pinned by the spec:**
  - Project ID `489635`, target language ID `9` (Czech).
  - Speech archives `KM_Speech1PL.mod` … `KM_Speech6PL.mod`; sound archive `KM_Sound.mod`.
  - Steam DLC page `https://store.steampowered.com/app/1495950`.

## Review Focus

1. **Rapid string switching.** Previous audio stops immediately, and a late Polish-text or audio response for an older string never overwrites the current one. Tests: Task 6 engine `load()` while playing, and Task 5 `createLatestGuard`.
2. **Key text with stray whitespace or different casing.** `' dia_fredrik_armoursale_03_02 '` still resolves. Test: Task 3.
3. **Polish text with `<`, `&` or quotes.** It is shown literally, never as HTML. Tests: Task 5 `extractPolish` returns raw text; Task 8 manual check with a string containing quotes.
4. **Zero-byte or truncated speech archives** (a Steam placeholder or a half-finished download). They count as missing, and the remaining archives are still used (`dlc-partial`). Test: Task 4.
5. **Game files replaced on disk while Crowdin is open** (a Steam update). Reads fail with `NotReadableError`. The player shows "The game files changed on disk." with a Retry action, rather than failing silently. Test: Task 3 `readEntry` stale mapping.

---

## File Structure

```
package.json                         test script only
.gitignore                           dist/
README.md                            install + setup (Task 9)
scripts/package.ps1                  zips the extension folder into dist/ (Task 9)
CoM_MOTD_Crowdin_PL_Injector/
  manifest.json                      (Task 8)
  src/vdf.js                         VDFS v2 header/entry parsing, entry reads (Task 1)
  src/wav.js                         RIFF/WAVE parse, PCM + IMA ADPCM decode (Task 2)
  src/voiceIndex.js                  key → archive entries, SVM voice variants (Task 3)
  src/gameFolder.js                  folder/file access, validation, handle store (Task 4)
  src/util.js                        createLatestGuard, debounce, formatTime, isDarkColor (Task 5)
  src/polishText.js                  Polish text from Crowdin backend + DOM fallback (Task 5)
  src/playback.js                    Web Audio playback engine (Task 6)
  src/crowdinPage.js                 view adapters: current key/id, insertion point, DOM Polish (Task 7)
  src/playerUi.js                    Shadow-DOM player UI (Task 8)
  src/main.js                        wiring and state machine (Task 8)
tests/
  helpers/makeVdf.js                 builds synthetic VDFS archives
  helpers/imaEncode.js               builds synthetic IMA ADPCM WAVs
  vdf.test.js, wav.test.js, voiceIndex.test.js, gameFolder.test.js,
  util.test.js, polishText.test.js, playback.test.js
  realGame.test.js                   runs against the real install; skipped if absent
```

Manifest load order: `util.js, vdf.js, wav.js, voiceIndex.js, gameFolder.js, polishText.js, playback.js, crowdinPage.js, playerUi.js, main.js`.

---

### Task 1: Scaffold and VDFS archive reader

**Files:**
- Create: `package.json`, `.gitignore`
- Create: `CoM_MOTD_Crowdin_PL_Injector/src/vdf.js`
- Test: `tests/helpers/makeVdf.js`, `tests/vdf.test.js`

**Interfaces:**
- Produces `CoMPL.vdf`:
  - `HEADER_SIZE = 296`, `ENTRY_SIZE = 80`
  - `parseHeader(buf: ArrayBuffer) -> {comment, numEntries, numFiles, timestamp, dataSize, rootOffset, entrySize}`. Throws `Error('Not a VDFS archive')` on a bad signature or `entrySize !== 80`.
  - `parseEntries(buf: ArrayBuffer, count: number) -> Array<{name: string, offset: number, size: number, isDir: boolean}>`. `name` is upper-cased, with trailing spaces and NULs stripped.
  - `async readArchiveIndex(blob: Blob) -> {header, files: Array<{name, offset, size}>}`. Directories are excluded.
  - `async readEntryBytes(blob: Blob, entry: {offset, size}) -> ArrayBuffer`
- Produces `tests/helpers/makeVdf.js`:
  - `makeVdf(files: Array<{name: string, data: Uint8Array}>, opts?: {signature?: string, dirs?: string[]}) -> Uint8Array`

- [ ] **Step 1: Scaffold**
  - `git init`.
  - `package.json`: `{"name":"com-motd-crowdin-pl-injector","private":true,"scripts":{"test":"node --test tests/"}}`.
  - `.gitignore` containing `dist/`.
  - Commit the existing `docs/`.

- [ ] **Step 2: Write `makeVdf` and the failing tests**

  `makeVdf` lays out the archive like this:
  - A 296-byte header: the comment padded with `0x1A`; the signature (default `'PSVDSC_V2.00\n\r\n\r'`); then uint32 LE values for numEntries, numFiles, timestamp 0, dataSize, rootOffset 296 and entrySize 80.
  - Directory entries for `opts.dirs` (default `['_WORK','DATA','SOUND','SPEECH']`), with type `0x80000000`.
  - File entries, each with a 64-byte space-padded name, an absolute offset, the size, type 0 and attributes 0.
  - The data blobs, in order.

```js
test('parseHeader reads counts and root offset', () => {
  const buf = makeVdf([{ name: 'A.WAV', data: new Uint8Array([1, 2]) }]).buffer;
  const h = vdf.parseHeader(buf);
  assert.equal(h.numEntries, 5); assert.equal(h.rootOffset, 296); assert.equal(h.entrySize, 80);
});
test('parseHeader accepts the \\r\\n\\r\\n signature variant', () => {
  assert.doesNotThrow(() => vdf.parseHeader(makeVdf([], { signature: 'PSVDSC_V2.00\r\n\r\n' }).buffer));
});
test('parseHeader rejects non-VDFS data', () => {
  assert.throws(() => vdf.parseHeader(new Uint8Array(400).buffer), /Not a VDFS archive/);
});
test('readArchiveIndex skips directories and upper-cases names', async () => {
  const blob = new Blob([makeVdf([{ name: 'dia_x_03_01.wav', data: new Uint8Array([9, 8, 7]) }])]);
  const { files } = await vdf.readArchiveIndex(blob);
  assert.deepEqual(files.map(f => f.name), ['DIA_X_03_01.WAV']);
});
test('readEntryBytes returns exactly the entry data', async () => {
  const blob = new Blob([makeVdf([{ name: 'A.WAV', data: new Uint8Array([1]) }, { name: 'B.WAV', data: new Uint8Array([4, 5, 6]) }])]);
  const { files } = await vdf.readArchiveIndex(blob);
  assert.deepEqual([...new Uint8Array(await vdf.readEntryBytes(blob, files[1]))], [4, 5, 6]);
});
```

- [ ] **Step 3: Run `npm test`.** Expected: FAIL (`Cannot find module .../vdf.js`).
- [ ] **Step 4: Implement `src/vdf.js`.** Use these offsets: signature at 256..272; numEntries @272, numFiles @276, timestamp @280, dataSize @284, rootOffset @288, entrySize @292. In each entry, offset, size, type and attributes follow the 64-byte name. Read the header with `blob.slice(0, 296)` and the entry table with `blob.slice(rootOffset, rootOffset + numEntries * 80)`.
- [ ] **Step 5: Run `npm test`.** Expected: all `vdf` tests PASS.
- [ ] **Step 6: Commit.** `git add -A && git commit -m "feat: VDFS archive reader"`

---

### Task 2: WAV decoder (PCM and IMA ADPCM)

**Files:**
- Create: `CoM_MOTD_Crowdin_PL_Injector/src/wav.js`
- Test: `tests/helpers/imaEncode.js`, `tests/wav.test.js`

**Interfaces:**
- Produces `CoMPL.wav`:
  - `decodeWav(buf: ArrayBuffer) -> {sampleRate: number, channels: Float32Array[], length: number}`
  - Throws `Error('Not a WAV file')` or `Error('Unsupported WAV format 0x<hex>')`.
- Produces `tests/helpers/imaEncode.js`:
  - `encodeImaWav(samples: Int16Array, opts?: {sampleRate?: number, blockAlign?: number}) -> Uint8Array`. Mono, format tag 17, `cbSize` 2, samplesPerBlock in the fmt extra field, with a `fact` chunk.
  - `makePcmWav(samples: Int16Array, sampleRate: number, extraChunk?: {id: string, data: Uint8Array}) -> Uint8Array`

- [ ] **Step 1: Write the helpers and the failing tests**

```js
test('IMA ADPCM fixed vector: nibble order and step tables', () => {
  // one block: header pred=0 idx=0, data byte 0x07 -> samples [0, 11, 13]
  const wav = buildImaWav({ blockAlign: 5, samplesPerBlock: 3, factSamples: 3, data: [0, 0, 0, 0, 0x07] });
  const d = wav.decodeWav(wav.buffer);
  assert.deepEqual([...d.channels[0]].map(v => Math.round(v * 32768)), [0, 11, 13]);
});
test('IMA ADPCM round trip of a 440 Hz sine stays close', () => {
  const pcm = sine(440, 44100, 9000, 0.5);           // Int16Array, 9000 samples
  const d = wav.decodeWav(encodeImaWav(pcm).buffer);
  assert.equal(d.sampleRate, 44100); assert.equal(d.length, 9000);
  assert.ok(rmsError(d.channels[0], pcm) < 0.02);
});
test('length is truncated to the fact sample count', () => { /* 2 full 1024-byte blocks, fact = 3000 -> length 3000 */ });
test('PCM 16-bit decodes exactly and skips an odd-length LIST chunk', () => {
  const d = wav.decodeWav(makePcmWav(new Int16Array([0, 16384, -32768]), 22050, { id: 'LIST', data: new Uint8Array(3) }).buffer);
  assert.deepEqual([...d.channels[0]], [0, 0.5, -1]); assert.equal(d.sampleRate, 22050);
});
test('unsupported format throws', () => { /* tag 0x55 (MP3) -> /Unsupported WAV format 0x55/ */ });
```

- [ ] **Step 2: Run `npm test`.** Expected: the `wav` tests FAIL.
- [ ] **Step 3: Implement `src/wav.js`**

  - **Chunks.** Walk the chunks from byte 12. Each chunk is `id` (4 ASCII bytes) plus a uint32 LE length; advance by `8 + len + (len & 1)`. Read `fmt `, `fact` (uint32 sampleCount) and `data`.
  - **PCM (tag 1).** Supports 16-bit (`/32768`) and 8-bit (`(b-128)/128`).
  - **IMA ADPCM (tag 0x11).**
    - Read `samplesPerBlock` from fmt bytes 18..20 when `cbSize >= 2`. Otherwise use `((blockAlign - 4*ch) * 8) / (4*ch) + 1`.
    - Each block starts with a header per channel: int16 predictor (this is also the first output sample), uint8 step index, uint8 reserved.
    - Then come nibbles, low nibble first. Stereo data interleaves 4-byte groups per channel.
    - Per nibble `n`:

      ```
      step = STEP[idx]; diff = step >> 3
      if (n & 1) diff += step >> 2
      if (n & 2) diff += step >> 1
      if (n & 4) diff += step
      pred = n & 8 ? pred - diff : pred + diff
      pred = clamp(pred, -32768, 32767)
      idx = clamp(idx + INDEX[n & 7], 0, 88)
      ```

      `INDEX` is `[-1,-1,-1,-1,2,4,6,8]` and `STEP` is the standard 89-entry IMA table.
    - Output is `pred / 32768`.
    - The last block may be shorter than `blockAlign`. The final length is `fact.sampleCount` when present.
- [ ] **Step 4: Run `npm test`.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -am "feat: WAV decoder with IMA ADPCM"` (after `git add` of the new files)

---

### Task 3: Voice index and real-game check

**Files:**
- Create: `CoM_MOTD_Crowdin_PL_Injector/src/voiceIndex.js`
- Test: `tests/voiceIndex.test.js`, `tests/realGame.test.js`

**Interfaces:**
- Consumes `CoMPL.vdf.readArchiveIndex` and `readEntryBytes`, and `CoMPL.wav.decodeWav` (real-game test only).
- Produces `CoMPL.voiceIndex`:
  - `createVoiceIndex() -> VoiceIndex`, where `VoiceIndex = {add(archive: string, blob: Blob, files: Array<{name,offset,size}>): void, resolve(key: string): VoiceEntry[], readonly size: number}`
  - `VoiceEntry = {name: string, voice: number|null, archive: string, blob: Blob, offset: number, size: number}`
  - `async buildVoiceIndex(archives: Array<{name: string, blob: Blob}>) -> VoiceIndex`
  - `async readEntry(entry: VoiceEntry) -> ArrayBuffer`. Throws an `Error` with `.code === 'stale'` when the read rejects with a `NotReadableError` or `NotFoundError` (checked by `err.name`). Other errors are rethrown unchanged.

- [ ] **Step 1: Write the failing tests** (build indexes from `makeVdf` blobs)

```js
test('direct key match is case- and whitespace-insensitive', () => {
  assert.equal(idx.resolve(' dia_fredrik_armoursale_03_02 ')[0].name, 'DIA_FREDRIK_ARMOURSALE_03_02.WAV');
});
test('numbered SVM key matches directly', () => { assert.equal(idx.resolve('SVM_8_KUNO_KILLSLEON').length, 1); });
test('SVM_Common_<NAME> returns every voice, numerically sorted', () => {
  // archive has SVM_10_GUARDS, SVM_2_GUARDS, SVM_1_GUARDS, SVM_15_MARVIN_TELLMEABOUTKINGGUARDS
  assert.deepEqual(idx.resolve('SVM_Common_Guards').map(e => e.voice), [1, 2, 10]);
});
test('SVM_<NAME> without a number finds the voiced variant', () => {
  assert.deepEqual(idx.resolve('SVM_Q406_KESSEL_RUNAWAY_V1').map(e => e.voice), [27]);
});
test('SVM name match is exact, not a suffix', () => {   // archive has SVM_18_XGOLD_850 only
  assert.deepEqual(idx.resolve('SVM_Common_GOLD_850'), []);
});
test('unknown key returns []', () => { assert.deepEqual(idx.resolve('DIA_SaltWorker_02_HELLO_03_01'), []); });
test('first archive wins on duplicate names', () => { assert.equal(idx.resolve('DIA_DUP_03_01')[0].archive, 'KM_Speech1PL.mod'); });
test('readEntry maps NotReadableError to code "stale"', async () => {
  const bad = { slice: () => ({ arrayBuffer: () => Promise.reject(Object.assign(new Error('x'), { name: 'NotReadableError' })) }) };
  await assert.rejects(voiceIndex.readEntry({ blob: bad, offset: 0, size: 1 }), e => e.code === 'stale');
});
```

`tests/realGame.test.js` uses `{ skip: !gameDir }`. `gameDir` is `process.env.COM_GAME_DIR` or `D:\Games\SteamLibrary\steamapps\common\TheChroniclesOfMyrtana` when that folder exists. Archives are opened with `fs.openAsBlob`.

```js
test('real archives: index and known lines', { skip }, async () => {
  const t0 = Date.now(); const idx = await buildVoiceIndex(archivesInOrder);   // Speech1..6 then KM_Sound
  assert.ok(Date.now() - t0 < 3000); assert.ok(idx.size >= 51000);
  assert.equal(idx.resolve('Dia_Fredrik_ArmourSale_03_02')[0].archive, 'KM_Speech2PL.mod');
  assert.ok(idx.resolve('SVM_Common_Guards').length >= 70);
  assert.deepEqual(idx.resolve('SVM_Common_GOLD_850').map(e => e.voice), [18, 22, 41, 54]);
  assert.deepEqual(idx.resolve('SVM_Q406_KESSEL_RUNAWAY_V1').map(e => e.voice), [27]);
  assert.deepEqual(idx.resolve('DIA_SaltWorker_02_HELLO_03_01'), []);
  const d = decodeWav(await readEntry(idx.resolve('Dia_Fredrik_ArmourSale_03_02')[0]));
  assert.equal(d.length, 140811); assert.equal(d.sampleRate, 44100);
  const peak = d.channels[0].reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  assert.ok(peak > 0.05 && peak <= 1 && !d.channels[0].some(Number.isNaN));
});
```

- [ ] **Step 2: Run `npm test`.** Expected: the `voiceIndex` and `realGame` tests FAIL.
- [ ] **Step 3: Implement `src/voiceIndex.js`.**
  - Normalise the key with `key.trim().toUpperCase()`.
  - Direct lookup is `<KEY>.WAV` in a `Map`.
  - Fallback, only when the key starts with `SVM_`: strip `SVM_`, then an optional `COMMON_`, and look up an SVM map. That map is built from names matching `/^SVM_(\d+)_(.+)\.WAV$/` and goes from `<NAME>` to entries sorted by voice number.
  - On duplicate names keep the first entry and log it with `console.debug`.
- [ ] **Step 4: Run `npm test`.** Expected: PASS, with the real-game test running (not skipped) on this machine.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "feat: voice index with SVM voice variants"`

---

### Task 4: Game folder access and validation

**Files:**
- Create: `CoM_MOTD_Crowdin_PL_Injector/src/gameFolder.js`
- Test: `tests/gameFolder.test.js`

**Interfaces:**
- Consumes `CoMPL.vdf.parseHeader`.
- Produces `CoMPL.gameFolder`:
  - **Constants:** `SPEECH_ARCHIVES = ['KM_Speech1PL.mod', …, 'KM_Speech6PL.mod']`, `SOUND_ARCHIVE = 'KM_Sound.mod'`
  - **Candidates:**
    - `async findDataDir(handle) -> FileSystemDirectoryHandle|null`. Name matching is case-insensitive. Accepts:
      - the Data folder itself (it contains any `km_*.mod`)
      - the game root (it has a `data` child)
      - `steamapps\common` (it has a `thechroniclesofmyrtana` child with a `data` child)
    - `async candidatesFromDir(dataDir) -> Map<string, File>`. Keys are lower-cased `*.mod` names.
    - `candidatesFromFiles(files: Iterable<File>) -> Map<string, File>`
  - **Evaluation:** `async evaluateArchives(candidates: Map<string, Blob>) -> Selection`, where `Selection = {state: 'ready'|'dlc-partial'|'dlc-missing'|'not-game', foundSpeech: number, archives: Array<{name: string, blob: Blob}>}`
    - An archive counts only if it is larger than 296 bytes and `parseHeader` succeeds.
    - `archives` lists the valid speech archives (1..6, in order), then `KM_Sound.mod` if valid.
    - States:
      - `ready`: all 6 found
      - `dlc-partial`: 1 to 5 found
      - `dlc-missing`: 0 found, but some `km_*.mod` is present
      - `not-game`: otherwise
  - **Handle store:** `createHandleStore(idb = indexedDB) -> {save(handle): Promise<void>, load(): Promise<handle|null>, clear(): Promise<void>}`. DB `'CoM_MOTD_Crowdin_PL_Injector'`, store `'kv'`, key `'gameFolder'`.
  - **Picker and permissions:**
    - `supportsFolderPicker(win = window) -> boolean`
    - `async pickGameFolder(win = window) -> handle|null`. Calls `showDirectoryPicker({ id: 'com-motd-game', mode: 'read' })`; returns `null` on `AbortError`.
    - `async ensurePermission(handle, { request }) -> 'granted'|'prompt'|'denied'`. Uses `queryPermission` / `requestPermission` with `{ mode: 'read' }`.

- [ ] **Step 1: Write the failing tests.** Use fake directory handles: objects with `kind`, `name`, `async *values()` and `getFile()` returning Node `File`. Archives come from `makeVdf`.

```js
test('six valid speech archives -> ready, sound archive appended last', async () => {
  const s = await gf.evaluateArchives(cands({ speech: [1,2,3,4,5,6], sound: true }));
  assert.equal(s.state, 'ready'); assert.equal(s.foundSpeech, 6);
  assert.deepEqual(s.archives.map(a => a.name), [...gf.SPEECH_ARCHIVES, 'KM_Sound.mod']);
});
test('zero-byte KM_Speech1PL.mod counts as missing -> dlc-partial with 5', async () => { /* foundSpeech 5, archives exclude Speech1 */ });
test('no speech but KM_Scripts.mod present -> dlc-missing', async () => { /* state 'dlc-missing' */ });
test('no KM_*.mod at all -> not-game', async () => { /* state 'not-game' */ });
test('findDataDir accepts game root, Data, and steamapps/common (case-insensitive)', async () => {
  for (const h of [gameRoot, dataDir, commonDir]) assert.equal((await gf.findDataDir(h)).name.toLowerCase(), 'data');
  assert.equal(await gf.findDataDir(unrelatedDir), null);
});
test('candidatesFromFiles lower-cases names and ignores non-.mod files', () => { /* keys ['km_speech1pl.mod'] */ });
```

- [ ] **Step 2: Run `npm test`.** Expected: the `gameFolder` tests FAIL.
- [ ] **Step 3: Implement `src/gameFolder.js`** to the interface above. The store and picker functions aren't unit-tested; they are verified in Task 8.
- [ ] **Step 4: Run `npm test`.** Expected: PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "feat: game folder access and validation"`

---

### Task 5: Utilities and Polish-text service

**Files:**
- Create: `CoM_MOTD_Crowdin_PL_Injector/src/util.js`, `CoM_MOTD_Crowdin_PL_Injector/src/polishText.js`
- Test: `tests/util.test.js`, `tests/polishText.test.js`

**Interfaces:**
- Produces `CoMPL.util`:
  - `createLatestGuard() -> {next(): number, isCurrent(token: number): boolean}`
  - `debounce(fn, ms) -> fn`
  - `formatTime(seconds: number) -> 'm:ss'`
  - `isDarkColor(css: string) -> boolean`. Parses `rgb()`/`rgba()`; true when relative luminance is below 0.5.
- Produces `CoMPL.polishText`:
  - `PROJECT_ID = '489635'`, `TARGET_LANGUAGE_ID = '9'`
  - `buildPolishUrl(stringId: string) -> string`
  - `readCsrfToken(cookie: string) -> string|null`
  - `extractPolish(json: any) -> string|null`
  - `createPolishTextService({ fetchFn, cookieFn, domFallbackFn }) -> { get(stringId: string): Promise<{ text: string|null, source: 'api'|'dom'|'none' }> }`
    - Request options: `{ credentials: 'same-origin', headers: { 'X-Requested-With': 'XMLHttpRequest', 'X-Csrf-Token': token } }`.
    - Only `api` results are cached, keyed by string ID.

- [ ] **Step 1: Write the failing tests**

```js
test('latest guard: older tokens stop being current', () => { const g = util.createLatestGuard(); const a = g.next(); const b = g.next(); assert.equal(g.isCurrent(a), false); assert.equal(g.isCurrent(b), true); });
test('formatTime', () => { assert.equal(util.formatTime(0), '0:00'); assert.equal(util.formatTime(3.19), '0:03'); assert.equal(util.formatTime(75), '1:15'); });
test('isDarkColor', () => { assert.equal(util.isDarkColor('rgb(255, 255, 255)'), false); assert.equal(util.isDarkColor('rgb(30, 30, 30)'), true); });
test('buildPolishUrl', () => {
  assert.equal(pt.buildPolishUrl('567140'), '/backend/suggestions/all_languages?project_id=489635&target_language_id=9&translation_id=567140&plural_id=-1');
});
test('readCsrfToken finds and decodes csrf_token among other cookies', () => {
  assert.equal(pt.readCsrfToken('a=1; csrf_token=ab%2Fc; aws-waf-token=z'), 'ab/c'); assert.equal(pt.readCsrfToken('a=1'), null);
});
test('extractPolish returns raw pl text, or null', () => {
  assert.equal(pt.extractPolish({ success: true, data: { other: [{ language_code: 'de', text: 'x' }, { language_code: 'pl', text: 'Zgadza się, <co> & "to"?' }] } }), 'Zgadza się, <co> & "to"?');
  assert.equal(pt.extractPolish({ success: false }), null);
});
test('service caches api results and sends the CSRF header', async () => { /* fake fetchFn called once for two get('1'); header X-Csrf-Token === token */ });
test('service falls back to DOM, then none, on 403 or network error', async () => { /* source 'dom' when domFallbackFn returns text; 'none' when it returns null */ });
```

- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement `src/util.js` and `src/polishText.js`** to the interfaces above.
- [ ] **Step 4: Run `npm test`.** Expected: PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "feat: Polish text service and utilities"`

---

### Task 6: Playback engine

**Files:**
- Create: `CoM_MOTD_Crowdin_PL_Injector/src/playback.js`
- Test: `tests/playback.test.js` (with a fake `AudioContext`: settable `currentTime`, a `state`, `resume()`, and `createBuffer` / `createBufferSource` that record `start(when, offset)` and `stop()` calls)

**Interfaces:**
- Produces `CoMPL.playback`:
  - `createPlaybackEngine(createContext: () => AudioContext) -> Engine`
  - `Engine = { load(decoded: {sampleRate, channels, length}): void, unload(): void, play(): void, pause(): void, toggle(): void, seek(seconds: number): void, readonly duration: number, readonly position: number, readonly playing: boolean, onChange(cb: () => void): void }`
  - The context is created lazily on the first `play()`, and `resume()` is called if it is suspended.

- [ ] **Step 1: Write the failing tests**

```js
test('play from 0, position follows the clock, pause freezes it', () => { /* load 3 s; play; ctx.currentTime += 1.5; position 1.5; pause; ctx.currentTime += 5; position 1.5 */ });
test('resume starts the source at the paused offset', () => { /* last start() offset === 1.5 */ });
test('seek clamps to [0, duration] and restarts the source while playing', () => { /* seek(10) -> position 3 ... seek(-1) -> 0 */ });
test('natural end resets to 0 and stops playing', () => { /* fire source.onended -> playing false, position 0, onChange called */ });
test('load() while playing stops the old source; its late onended has no effect', () => { /* old.stop called; calling old.onended?.() leaves new state untouched */ });
```

- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement `src/playback.js`.**
  - The `AudioBuffer` comes from `createBuffer(channels.length, length, sampleRate)` plus `copyToChannel`.
  - While playing, `position` is `offset + (ctx.currentTime - startedAt)`, clamped.
  - Before a manual stop, set `source.onended = null`.
- [ ] **Step 4: Run `npm test`.** Expected: PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "feat: Web Audio playback engine"`

---

### Task 7: Crowdin page adapters

**Files:**
- Create: `CoM_MOTD_Crowdin_PL_Injector/src/crowdinPage.js`

**Interfaces:**
- Produces `CoMPL.crowdinPage`:
  - `detectView(doc) -> 'comfortable'|'side-by-side'|null`. Returns comfortable when `#translation_container` exists, and side-by-side when `#texts_list .proofread-string-wrapper` exists.
  - `readCurrentString(doc) -> {view, key: string|null, stringId: string|null}|null`
    - Comfortable: `key` is `#source_context_container .string-key-container--text`; `stringId` is `#source_phrase_container[data-translation-id]`.
    - Side-by-side: in the row (`.proofread-string-wrapper`) that contains `#texts_list .proofread-string-translation.selected`, `key` is `.source-string-key` and `stringId` is the `[id^="phrase_"]` id minus `phrase_`.
  - `findAnchor(doc, view) -> {parent: Element, before: Element|null}|null`
    - Comfortable: `parent` is `#translation_container.parentElement`; `before` is `#translation_container.nextElementSibling`.
    - Side-by-side: `parent` is the selected cell's `parentElement`; `before` is the selected cell's `nextElementSibling`.
  - `readPolishFromDom(doc) -> string|null`. Looks at the container after `#all-languages-toggler`'s parent. Each child's `innerText` is split on newlines; the last line is the language name, and the line(s) before it are the text. Returns the text for `Polish`.
  - `observeEditor(doc, onChange: () => void) -> () => void`. A `MutationObserver` on `doc.body` (`childList`, `subtree`, `characterData`, `attributes` limited to `['class','data-translation-id']`) debounced by 100 ms. Returns a disconnect function.

- [ ] **Step 1: Implement `src/crowdinPage.js`** to the interface. Every selector lives in one `SELECTORS` object at the top.
- [ ] **Step 2: Live check, Comfortable view.**
  - In the Chrome profile signed in to Crowdin, open `https://crowdin.com/editor/the-chronicles-of-myrtana/16002/en-cs?view=comfortable&filter=basic&value=0`.
  - Use the browser JavaScript tool to evaluate the file's source, then `CoMPL.crowdinPage.readCurrentString(document)`.
  - Expected: `{view:'comfortable', key:'Dia_Fredrik_AfterBastian_Description', stringId:'567136'}`. `findAnchor` gives a non-null `parent` whose class contains `translation-suggestions-wrapper`.
  - `readPolishFromDom` returns `null` while "Other languages" is collapsed. Don't expand it.
- [ ] **Step 3: Live check, Side-by-Side view.**
  - Same file with `?view=side-by-side`. Expected: the same key and ID; `findAnchor.parent` has class `phrase-right`.
  - Afterwards, navigate back to `?view=comfortable` to restore the user's view.
  - Don't click inside the table. The inline textarea has focus, so no typing.
- [ ] **Step 4: Commit.** `git add -A && git commit -m "feat: Crowdin page adapters"`

---

### Task 8: Player UI, wiring and manifest (end-to-end in Chrome)

**Files:**
- Create: `CoM_MOTD_Crowdin_PL_Injector/src/playerUi.js`, `CoM_MOTD_Crowdin_PL_Injector/src/main.js`, `CoM_MOTD_Crowdin_PL_Injector/manifest.json`

**Interfaces:**
- Consumes everything above.
- Produces `CoMPL.playerUi`:
  - `createPlayerUi(doc, handlers: { onToggle(), onSeek(fraction: number), onVoiceStep(delta: -1|1), onVoicePick(voice: number), onAction(id: 'choose-folder'|'allow-access'|'select-files'|'retry') }) -> PlayerUi`
  - `PlayerUi = { host: HTMLElement, setPolish(text: string|null, state: 'loading'|'ok'|'unavailable'), setLine(line: {fileName: string, voices: number[]|null, voice: number|null}|null), setTime(position: number, duration: number), setPlaying(playing: boolean), setControlsEnabled(enabled: boolean), setStatus(status: {message: string, link?: {href, label}, actions?: Array<{id, label}>}|null), setTheme(theme: 'light'|'dark') }`
  - `host` is `<div id="com-motd-pl-injector">` with an open shadow root.
  - Layout, top to bottom:
    - the `PL` line (selectable)
    - the control row: ▶/❚❚ button, bar with play head (click or drag sets the seek fraction), `m:ss / m:ss`
    - the voice switcher `‹ Voice 18 (1/4) ▾ ›`, only when there are 2 or more voices
    - the file-name line
    - the status line with action buttons
  - Wrap under ~420 px wide.
  - It contains a hidden `<input type=file multiple accept=".mod">` used by `select-files`.

**Status copy** (exact strings):

| Situation | Message | Actions |
|---|---|---|
| No folder (Chromium) | `Choose your game folder to hear voice lines. Usually …\steamapps\common\TheChroniclesOfMyrtana` | Choose game folder, Select files instead |
| No folder (no picker) | `Select the KM_Speech1PL.mod … KM_Speech6PL.mod files from the game's Data folder (needed each time the page loads).` | Select files |
| Access needs renewing | `Allow access to the game folder again.` | Allow access |
| Picker cancelled | `No folder chosen. If Chrome said the folder contains system files, the game is under Program Files: select the voice files for this session instead, or move the game to another Steam library (Steam: Properties → Installed Files → Move install folder).` | Choose game folder, Select files instead |
| `not-game` | `This doesn't look like the Archolos game folder. Pick the folder that contains Data and System.` | Choose game folder |
| `dlc-missing` | `Polish voice lines aren't installed. They're a free DLC on Steam: open the game's Properties → DLC and enable "Polish voice".` + link `Steam DLC page` → `https://store.steampowered.com/app/1495950` | Choose game folder |
| `dlc-partial` | `Only N of 6 voice archives were found. The voice DLC may still be downloading.` (playback still works) | — |
| Loading | `Loading voice lines…` | — |
| No line | `No voice line for this string (<KEY>).` | — |
| Decode/read error | `Couldn't play <FILE>: <error message>` | — |
| Stale files | `The game files changed on disk.` | Retry |
| Polish text missing | Shown in the PL line: `Polish text unavailable` | — |

- [ ] **Step 1: Implement `src/playerUi.js`.** Neutral light styling with a dark variant through a `data-theme` attribute on the host. Every control has `tabindex="-1"`, and `mousedown` calls `preventDefault()`.
- [ ] **Step 2: Implement `src/main.js`**
  1. **`init`.**
     - Create the UI and set the theme from `isDarkColor(getComputedStyle(editor pane or body).backgroundColor)`.
     - If `supportsFolderPicker`: load the stored handle. If there is one, call `ensurePermission(…, {request:false})`: `granted` → `openFolder`; `prompt` → "Access needs renewing". With no stored handle, show "No folder (Chromium)".
     - Without the picker, show "No folder (no picker)".
  2. **`openFolder(handle)`.** `findDataDir` → `candidatesFromDir` → `evaluateArchives` → status. Then, on `ready` or `dlc-partial`, `buildVoiceIndex(archives)` and re-run the current string.
  3. **Actions.**
     - `choose-folder`: `pickGameFolder`. `null` → "Picker cancelled"; otherwise `store.save` and `openFolder`.
     - `allow-access`: `ensurePermission({request:true})` → `openFolder`.
     - `select-files`: `input.click()`, then on `change` → `candidatesFromFiles` → evaluate → build the index.
     - `retry`: re-run `openFolder` with the stored handle, or show the file-select status.
  4. **`observeEditor` callback.**
     - `readCurrentString`. If null, detach the host.
     - Otherwise get `findAnchor`. If the host isn't already at `(parent, before)`, `parent.insertBefore(host, before)`.
     - If `key` or `stringId` changed, call `onStringChanged`.
  5. **`onStringChanged`.**
     - `token = guard.next()`, `engine.unload()`, `ui.setTime(0,0)`.
     - Polish: `ui.setPolish(null,'loading')`, then `service.get(stringId)`; apply the result only if `guard.isCurrent(token)`.
     - Audio, only if the index is built: `resolve(key)`. If empty → "No line". Otherwise pick the voice: `localStorage['CoM_MOTD_PL.lastVoice']` if that voice is among the entries, else the first. Then `loadEntry`.
  6. **`loadEntry(entry, token)`.**
     - `readEntry` → `decodeWav` → if current: `engine.load`, `ui.setLine({fileName: name minus .WAV, voices, voice})`, `ui.setTime(0, engine.duration)`.
     - A `stale` error → "Stale files"; any other error → "Decode/read error".
     - Voice step or pick → `loadEntry` for that voice and store it in `localStorage`.
  7. **Engine `onChange`.** `ui.setPlaying`. While playing, a `requestAnimationFrame` loop calls `ui.setTime(engine.position, engine.duration)`.
  8. **`fetchFn`.** `typeof content !== 'undefined' && content.fetch ? content.fetch.bind(content) : fetch.bind(globalThis)`. `cookieFn` is `() => document.cookie`.
- [ ] **Step 3: Write `manifest.json`**

```json
{
  "manifest_version": 3,
  "name": "CoM_MOTD_Crowdin_PL_Injector",
  "version": "1.0.0",
  "description": "Shows the Polish text and plays the Polish voice line (from your local Archolos install) under the translation box in Crowdin.",
  "content_scripts": [{
    "matches": ["https://crowdin.com/editor/the-chronicles-of-myrtana/*"],
    "js": ["src/util.js", "src/vdf.js", "src/wav.js", "src/voiceIndex.js", "src/gameFolder.js", "src/polishText.js", "src/playback.js", "src/crowdinPage.js", "src/playerUi.js", "src/main.js"],
    "run_at": "document_idle"
  }],
  "browser_specific_settings": { "gecko": { "id": "com-motd-crowdin-pl-injector@jeek313", "strict_min_version": "128.0", "data_collection_permissions": { "required": ["none"] } } }
}
```

- [ ] **Step 4: Run `npm test`.** Expected: every unit test still PASSes.
- [ ] **Step 5: User step.** Ask the user to:
  1. open `chrome://extensions`
  2. turn on Developer mode
  3. use **Load unpacked** with `CoM_MOTD_Crowdin_PL_Injector/`
  4. open the Crowdin editor and click **Choose game folder** (the native dialog is theirs to operate)

  Chrome may warn about the unrecognised `browser_specific_settings` key. That's expected.
- [ ] **Step 6: End-to-end checks** on the live page (inspect the host's open shadow root with the browser JS tool; don't touch Crowdin's own controls). Each one must hold:
  - **Comfortable view.**
    - The Fredrik file plays `DIA_FREDRIK_ARMOURSALE_03_02` with duration `0:03`.
    - The time advances while playing, pause freezes it, and clicking the bar seeks.
    - The PL line shows the Polish text, and a quote character renders literally.
  - **Switching strings.** Switching quickly never leaves two lines playing, and the PL text always belongs to the selected string.
  - **No recording.** `DIA_SaltWorker_02_HELLO_03_01` (file 15134) → "No voice line…", and the PL text still shows.
  - **svm.d.json.** `SVM_Common_Guards` shows the voice switcher. After choosing voice 18, a string that voice 18 recorded opens on voice 18.
  - **Side-by-Side view.** The player sits under the selected row's translation box and moves with the selection. Restore the Comfortable view afterwards.
  - **Persistence.** After a reload, playback works without re-picking. After a browser restart, "Allow access" appears and one click restores it.
  - **Focus.** Clicking ▶ leaves keyboard focus in Crowdin's translation textarea (`document.activeElement`).
  - **DLC missing.** Pick a test folder (made in the scratchpad) that contains only a `Data\KM_Scripts.mod` copy of any small file with a valid VDFS header (use `makeVdf` output). The DLC message and the Steam link appear.
  - **Sound check (user).** The user listens to two or three lines and confirms the audio sounds right: no noise, correct speed (design risk 4).
  - **Program Files (user).** The user tries to pick any folder under `C:\Program Files (x86)`. Record exactly what Chrome shows. Then confirm the "Picker cancelled" message and that **Select files instead** works. If Chrome's behaviour differs from the copy, adjust the copy (design risk 2).
- [ ] **Step 7: Commit.** `git add -A && git commit -m "feat: player UI, wiring and manifest"`

---

### Task 9: Firefox, packaging and README

**Files:**
- Create: `scripts/package.ps1`, `README.md`

- [ ] **Step 1: `scripts/package.ps1`.** Run `Compress-Archive` on the contents of `CoM_MOTD_Crowdin_PL_Injector/`, so that `manifest.json` sits at the zip root, into `dist/CoM_MOTD_Crowdin_PL_Injector-<version from manifest>.zip`. Run it. Expected: the zip exists and lists `manifest.json` at its root.
- [ ] **Step 2: User step (Firefox).**
  - In Firefox, open `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on…** → pick `CoM_MOTD_Crowdin_PL_Injector/manifest.json`.
  - Open the Crowdin editor (sign in if needed), click **Select files**, choose the six `KM_Speech*PL.mod` files, then play a line and confirm the PL text.
  - Expected: it works. If `content.fetch` fails, report what the PL line shows.
  - Also open a different file from Crowdin's file tree and note whether the selected files survive. This tells us whether Crowdin reloads the page on a file switch (design risk 3). Put the answer in the README's Firefox notes.
- [ ] **Step 3: `README.md`.** About 60 lines covering:
  - what it does
  - install for Chrome/Edge/Brave/Opera (load unpacked) and Firefox (temporary load for testing; a permanent install needs signing via addons.mozilla.org, unlisted)
  - first-time setup and the Program Files caveat
  - troubleshooting, using the status messages from Task 8
  - credits: author jeek313; special thanks: L-Titan (original CoM_MOTY_Crowdin_PL_injector)
- [ ] **Step 4: Commit.** `git add -A && git commit -m "docs: README and packaging script"`

---

### Task 10: Rewrite the team's Google Doc guide

**Target:** `https://docs.google.com/document/d/1qN_PfgpPrzgKQLEg6MkNkfoPyKwLo_3P-76K7H_g4Hw/edit` (the user asked for this edit).

The current guide has these sections: title "CoM_MOTY_Crowdin_PL_injector"; Authors: L-Titan, jeek313; Date 13.10.2022; Description; Installation (zip downloads from Drive, chrome://extensions, Load unpacked); How to use (console log lines, 'undefined' when missing).

- [ ] **Step 1: Draft the new guide.**
  - Make it succinct, about one page, adapted from the README. Sections:
    - Title `CoM_MOTD_Crowdin_PL_Injector`
    - `Author: jeek313`, `Special thanks: L-Titan (original injector)`
    - Date `21.12.2026`
    - What it does
    - Requirements (the game with the free "Polish voice" DLC)
    - Install (Chrome / Edge / Firefox)
    - First-time setup
    - Using it (Comfortable and Side-by-Side views, the voice switcher)
    - Troubleshooting (the status messages)
  - Drop the old Drive zip downloads and audio-extraction notes.
  - The download location for the new zip is the user's call: ask whether to keep using the same Drive folder.
- [ ] **Step 2: Show the draft to the user and get approval before editing the shared doc.**
- [ ] **Step 3: Apply it in the Chrome profile that can edit the doc.**
  - Select all, then type the new content. Use Google Docs heading shortcuts (Ctrl+Alt+1/2) for headings.
  - Afterwards, verify with the `/mobilebasic` view's page text that the doc matches the draft.
