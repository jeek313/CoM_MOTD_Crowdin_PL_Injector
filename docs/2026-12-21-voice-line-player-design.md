# Archolos Voice Line Player for Crowdin — Design

Date: 2026-12-21
Extension name: **CoM_MOTD_Crowdin_PL_Injector**
Status: draft, awaiting approval (reviewer questions answered: SVM key rules and proofreading/Side-by-Side support; Polish reference text added)

## Why

The Czech translation team for *Kroniki Myrtany / The Chronicles of Myrtana: Archolos* translates in Crowdin. Hearing the original Polish voice line next to the string helps with tone, meaning and length. The team had a browser extension that did this, but its files are lost, so this project rebuilds it.

## What it does

On a Crowdin editor page for the project, a compact audio player appears directly below the translation box. It loads the Polish voice line for the selected string straight from the user's installed game files, and switches to the new line when the user moves to another string.

Above the controls, the player shows the **Polish text** of the string for reference. That is the text the voice actors recorded. The controls are the same as the old extension's: a Play/Pause button, a progress bar with a play head, and a time display. Below them is one line of status text.

```
 ┌──────────────────────────────────────────────────────────────────────┐
 │ PL  Zgadza się, co w związku z tym?                                  │
 │ [▶]  ━━━━━━━━━━●─────────────────────────   0:03 / 0:12             │
 │      DIA_FREDRIK_DIA_FREDRIK_AFTERBASTIANE_03_02                     │
 └──────────────────────────────────────────────────────────────────────┘

 A shared line recorded by several voices (svm.d.json):
 │ [▶]  ━━━━●──────────────────   0:01 / 0:02   ‹ Voice 18 (1/4) ▾ ›   │
 │      SVM_18_GOLD_850                                                 │

 Other states (the status line replaces the controls or sits under them):
   No voice line for this string (DIA_SALTWORKER_02_HELLO_03_01)
   Choose your game folder to hear voice lines.        [Choose game folder]
   Allow access to the game folder again.              [Allow access]
   Polish voice lines aren't installed. ... (how to fix) [Choose again]
```

## Goals

- Plays the correct line for the selected string and follows the user as they move between strings.
- Shows the Polish text of the selected string, since that's what the voice line says. It appears even for strings that have no recording.
- Works in Chrome (primary), plus Edge, Brave, Opera and Firefox.
- Setup is one folder pick, remembered across sessions where the browser allows it.
- Tells the user clearly when the Polish voice DLC is missing, and how to fix that.

### Non-goals

- Automatic discovery of the game folder. Browsers don't let extensions scan the disk, and the user picked the folder picker over a helper program.
- Safari. The game only runs on Windows.
- Autoplay, keyboard shortcuts, playback speed and waveforms. None are in v1, and all are cheap to add later.
- Publishing to the Chrome Web Store or Firefox Add-ons in v1 (see Packaging).

### Anti-goals (a failure even if it plays audio)

- Changing anything in Crowdin other than inserting the player: never typing into, saving or submitting translations, and never stealing keyboard shortcuts or focus from the translation box.
- Sending game files anywhere. Everything stays local. The only network request the extension makes is the read-only Polish-text lookup, sent to Crowdin itself.
- Making the editor sluggish, for example by doing heavy work on every page change.

## Facts established during recon

### Game files

- Install checked: `D:\Games\SteamLibrary\steamapps\common\TheChroniclesOfMyrtana` (Steam app 1467450).
- Voice lines are in `Data\KM_Speech1PL.mod` … `Data\KM_Speech6PL.mod`, about 4.7 GB in total. They come from the free Steam DLC "Polish voice", app 1495950. Without the DLC these files are absent.
- `Data\KM_Sound.mod` holds 495 sound effects (DOG_, BAT_, FLUTE_ …) and no dialogue names. It is searched as a cheap fallback source anyway.
- The archive format is Gothic VDFS v2, uncompressed, little-endian:
  - Header, 296 bytes: a 256-byte comment; a 16-byte signature `PSVDSC_V2.00\n\r\n\r` (also accept `PSVDSC_V2.00\r\n\r\n`); then uint32 values for numEntries @272, numFiles @276, timestamp @280, dataSize @284, rootOffset @288 (=296) and entrySize @292 (=80).
  - Entries, 80 bytes each, starting at rootOffset: a 64-byte name (ASCII, space-padded), then uint32 offset, size, type and attributes. Type bit `0x80000000` marks a directory; `0x40000000` marks the last entry in a directory. File data sits at an absolute offset in the archive.
  - About 8,480 entries per speech archive and 51,399 audio files in total (32,450 `DIA_`, 18,026 `SVM_`, plus `TRIA_`, `INFO_` and others).
- The audio is RIFF/WAVE with format tag `0x0011` (IMA ADPCM), 4-bit, mono, 44.1 kHz. Browsers can't play this, so it is decoded in JavaScript. Only about 22 files per archive were sampled, so the decoder should also handle plain PCM (tag 1) and fail gracefully on anything else.
- **Changed by the game's December 2026 update:** all 60,868 voice lines are now Ogg Vorbis (mono, 44.1 kHz), still named `.WAV`. The player tells the two apart by their first bytes (`OggS` / `RIFF`): Ogg goes to the browser's own decoder (`OfflineAudioContext.decodeAudioData`, no user gesture needed, made at the file's rate so nothing is resampled), WAV to the JavaScript decoder, so older installs keep working. The same update sets each character's voice through a constant named after the voice actor (`voice = VOICE_CEZARY_ZAK;` = 18) instead of a plain number; the speaker reader resolves those constants, and shows the actor next to the voice number ("Voice 18 · Cezary Zak: Měšťan, Ergo, …"; a style suffix like _BADASS or _OLDMAN becomes "(badass)", "(old man)"; the names have no diacritics).

### Crowdin editor

- URL: `https://crowdin.com/editor/the-chronicles-of-myrtana/<fileId>/en-cs?...`. Files are JSON exports of Daedalus scripts, e.g. `/Scripts/Content/Story/Dialoge/Part1b/DIA_BAU_11320_Worker.d.json`.
- The selected string's key is in `.string-key-container--text` (inside `#source_context_container`), e.g. `Dia_Fredrik_ArmourSale_03_02`.
- Mapping, part 1 (direct): `key.toUpperCase() + ".WAV"` is the archive entry name. This was verified on about 12 lines from `DIA_NONE_6252_Fredrik.d.json` (DIA_), and on `SVM_10_CARAMON_QA302_RunAway`, `SVM_63_GAMEMASTER_BYEIDIOT` and `SVM_8_KUNO_KILLSLEON` from `svm.d.json`. `TRIA_` and `INFO_` audio names follow the same dialogue-ID pattern.
- Mapping, part 2 (`svm.d.json`, shared lines recorded by several voices): Gothic stores one recording per voice as `SVM_<voice>_<NAME>.WAV`, with 74 voices numbered 1–74. Crowdin's keys leave the voice number out:
  - `SVM_Common_<NAME>`: a line many voices say. For example, `SVM_Common_Guards` matches `SVM_1_GUARDS.WAV` … `SVM_74_GUARDS.WAV` (about 70 recordings), and `SVM_Common_GOLD_850` matches only voices 18, 22, 41 and 54.
  - `SVM_<NAME>` without a number: for example, `SVM_Q406_KESSEL_RUNAWAY_V1` matches `SVM_27_Q406_KESSEL_RUNAWAY_V1.WAV`.
  - Rule: if there is no direct match and the key starts with `SVM_`, drop `SVM_` and an optional `COMMON_` to get `<NAME>`, then collect every `SVM_<number>_<NAME>.WAV`.
- Some keys have no audio: `*_Description` (dialogue choice text), items, and some unvoiced lines. For example, `DIA_SaltWorker_02_HELLO_03_01` is not in the current archives, even though the game and DLC were updated on 2026-12-21.
- Moving between strings swaps content in place without a page reload. The key element briefly disappears during the swap.
- Insertion point: inside `.translation-suggestions-wrapper`, after `#translation_container` and before `#suggestions-wrapper`. That puts the player under the translation box and its buttons, above QA issues and suggestions.
- **Proofreading.** Crowdin no longer has a separate proofreading mode. Approvals happen in the same editor, and the old `https://crowdin.com/proofread/<project>/<fileId>/en-cs` address redirects to the editor in the **Side-by-Side** view (`?view=side-by-side`). The player must work in both the **Comfortable** view (above) and the **Side-by-Side** view:
  - Side-by-Side is a table: `ul#texts_list` holds one `div.proofread-string-wrapper` per string. On the left, `div.phrase-left` > `div#phrase_<id>.proofread-string-source-wrapper` contains the key as text in `.source-string-key`. On the right, `div.proofread-string-translations.phrase-right` holds the inline editor (`textarea.side-by-side-textarea`).
  - The current string's translation cell has `.proofread-string-translation.selected`, and exactly one cell has it. Its row's `.source-string-key` is the current key.
  - Insertion point: inside the selected row's `.phrase-right`, after the selected `.proofread-string-translation`. That's directly under the inline translation box, matching the Comfortable view. The player moves with the selection.
  - That view has no `#translation_container`. A `.string-key-container--text` also exists in the hidden right-hand suggestions tab, but use the row's `.source-string-key` instead, because it's visible and certain to be current.
- Multilingual views (Multilingual, Multilingual (Grid)) are out of scope.
- **Polish text.** The project's source language is English. Polish is one of its languages and shows under "Other languages" in the editor, e.g. *"Bastian wspominał, że niedawno przybyłaś do wioski."* The installed game can't supply it: it only contains the scripts for the language set in Steam (here Czech, `KM_ScriptsCS.mod`).
  - The editor loads other languages from its own backend: `GET https://crowdin.com/backend/suggestions/all_languages?project_id=489635&target_language_id=9&translation_id=<stringId>&plural_id=-1`.
  - The request must be same-origin with the user's session cookies, plus the header `X-Csrf-Token` set to the value of the `csrf_token` cookie. Without that header Crowdin answers 403.
  - The response JSON is `{ success, data: { other: [ { language_code, language, text, ... } ] } }`. Polish is the entry with `language_code === "pl"`.
  - `489635` is this project's ID and `9` is Czech's language ID; both were seen in the editor's own requests.
  - Current string ID:
    - Comfortable view: `#source_phrase_container[data-translation-id]`, e.g. `567140`.
    - Side-by-Side view: the `#phrase_<id>` element in the selected row.
  - This is an internal Crowdin endpoint, not a public API, so it can change. Fallback when it fails: if the editor's own "Other languages" section is expanded, read the Polish entry from the page. Otherwise show "Polish text unavailable" and keep the audio working.
- These selectors are Crowdin internals and can change. Keep them in one place, with one small adapter per view: find the current key, find the insertion point.

## Approaches considered

1. **Folder picker (chosen).** The user picks the game folder once and the extension remembers it. Nothing to install besides the extension.
   - Cost: no automatic detection.
   - Cost: Firefox can't remember folder access.
   - Cost: Chrome refuses folders under Program Files (see below).
2. **Helper program (native messaging host).** Detects the game automatically in any Steam library and behaves the same in every browser.
   - Cost: every translator runs an unsigned installer, and there are more pieces that can break. Not chosen.
3. **Rejected outright:**
   - Chrome's `file://` access: a hidden per-extension toggle, Chrome only, and it can't read part of a file, so it would load whole 900 MB archives.
   - A local web server: someone has to keep it running.
   - Extracting the audio first: not needed, and it would mean distributing 51k files.

## How it works

### File access

- **Chromium browsers (Chrome, Edge, Brave, Opera): a remembered folder.**
  - The content script calls `showDirectoryPicker({ mode: "read" })` when the user clicks in the player.
  - The handle is saved in IndexedDB. Content scripts share the page's storage, so this is crowdin.com's IndexedDB under a database name of our own. Handles can't go into `chrome.storage`.
  - On each page load, call `queryPermission`:
    - `granted`: use the folder.
    - `prompt` (typical after a browser restart): show **Allow access**, which calls `requestPermission`. Chrome then offers "Allow on every visit", which stops future prompts.
  - Consequence: the browser's prompt names crowdin.com as the site asking for the folder. The player text explains that this is the voice line player asking.
- **Fallback: pick the files for this session.**
  - A standard `<input type="file" multiple accept=".mod">`. The user selects the `KM_Speech*PL.mod` files (and optionally `KM_Sound.mod`) in the `Data` folder.
  - The files are kept in memory until the page reloads. Used when:
    - The browser has no folder picker (Firefox).
    - Chrome refuses the chosen folder. Chrome blocks folder access under `C:\Program Files` and `C:\Program Files (x86)`, which is Steam's default library location.
  - In that second case the player explains what happened and offers two ways out: select the files for this session, or move the game to another Steam library to get the remembered setup (Steam: game Properties → Installed Files → Move install folder).
- Accept the game folder itself, its `Data` folder, or the `steamapps\common` folder above it (look one level down for `TheChroniclesOfMyrtana`).
- Hint text shows typical locations, since the picker can't be pre-filled with a path:
  - `…\Steam\steamapps\common\TheChroniclesOfMyrtana`
  - `<library>\steamapps\common\TheChroniclesOfMyrtana`

### Validation and the DLC notice

After a folder or files are chosen, look for `KM_Speech1PL.mod` … `KM_Speech6PL.mod`. A file only counts if it is non-empty and has a valid VDFS signature.

- **All 6 found:** ready.
- **Game recognised but none found:** the game is recognised by, for example, `Data\KM_Scripts.mod` or `System\Gothic2.exe`. The player shows: "Polish voice lines aren't installed. They're a free DLC on Steam: open the game's Properties → DLC and enable 'Polish voice'." It also links to https://store.steampowered.com/app/1495950.
- **Some found:** "Only N of 6 voice archives were found. The voice DLC may still be downloading."
- **Not a game folder:** "This doesn't look like the Archolos game folder. Pick the folder that contains `Data` and `System`."
- **Fallback file selection:** the same checks, run on the selected files. If none of the selected files is a speech archive, show the DLC notice.

### Index

- Once files are available, read each archive's entry table (numEntries × 80 bytes at rootOffset) with `File.slice`. Build a `Map` from the upper-case name to `{ file, offset, size }`, skipping directories.
- If a name appears twice, keep the first match and log the duplicate to the console.
- Also build a second map from `<NAME>` to its list of `(voice number, entry)` for every `SVM_<number>_<NAME>.WAV`, sorted by voice number. This serves the shared SVM lines.
- Rebuild the index on every page load. That is about 4 MB of reads and takes well under a second, so there's no persistent cache.

### Detecting the current string

- A `MutationObserver` watches the editor pane. Each time it fires, ask the active view's adapter for the current key and act only when the key text actually changed, debounced to about 100 ms. Ignore the brief moments when the element is missing.
  - Comfortable view: the key is `.string-key-container--text` under `#source_context_container`.
  - Side-by-Side view: the key is `.source-string-key` in the row that holds `.proofread-string-translation.selected`.
  - Detect the view from the DOM (`#translation_container` versus `#texts_list .proofread-string-wrapper`), not from the URL, because the user can switch views without a reload.
- If Crowdin re-renders and removes the player, or the Side-by-Side selection moves to another row, move or re-insert the same player element. Playback state isn't lost when that happens; it is reset by a key change.
- The player must never take focus from the translation box. Its buttons don't steal focus on mouse-down, and it registers no keyboard shortcuts.
- A string with no key element shows "No voice line for this string".

### Polish text

- When the current string changes, request its Polish text from the endpoint above, using the string ID from the active view's adapter. Show it in the top line of the player, marked `PL`. Use text only (never HTML), so the page can't be injected into.
- Cache results by string ID for the page's lifetime, so moving back and forth doesn't refetch. Ignore a response that arrives after the user has already moved to another string.
- This doesn't depend on the game folder. The Polish text shows even before setup, when the voice DLC is missing, and for strings with no recording.
- The extension only ever reads from Crowdin with this request. It never writes.
- Firefox: content-script `fetch` there runs with the extension's identity rather than the page's, so use `content.fetch` (the page's `fetch`) to get the same same-origin request with cookies. In Chromium, a plain `fetch` from the content script is already same-origin.
- Long text wraps. Keep the line selectable, so translators can copy from it.

### Playback

- When the key changes: stop current playback, look up the key, read the file's slice, decode it (Ogg: by the browser; WAV: parse the RIFF chunks (`fmt `, `data`), and decode the IMA ADPCM to Float32 samples (block size from the `fmt ` chunk's `nBlockAlign`)).
- Play through Web Audio (an `AudioContext` and an `AudioBuffer`). Web Audio isn't subject to Crowdin's media CSP, which could block `blob:` audio URLs.
- No autoplay. Play/Pause toggles. Click or drag on the bar to seek. The time display reads `m:ss / m:ss`. At the end, playback resets to the start.
- Show who speaks at the end of the controls row; the matched file name is in its tooltip (and shown in its place, muted, until the speaker names are known), so the user can confirm it's the right line. (Changed after the UX review: Crowdin already prints the key right under the player.)
- Picking a voice (‹ ›, or the list, where each number lists its characters on hover) plays it: the user chose it, so this isn't autoplay.
- **Lines with several voices** (shared SVM lines): add a compact voice switcher next to the time display (`‹ Voice 18 (1/4) ›`, plus a dropdown of the available voices). Remember the last chosen voice number across strings, and use it whenever that voice recorded the new line; otherwise start at the first available voice. (Builder's call; listed for the user to check.)
- A decode failure shows an error for that line only.

### Placement and speaker names (added after the first live test, at the user's request)

- **Placement.** The player sits right above the Context section: in Comfortable, between the English source and the "CONTEXT / REQUEST" header; in Side-by-Side (no Context header), above the selected row's key line.
- **Speaker names.** The file-name line starts with who speaks: `Petra · DIA_FREDRIK_ARMOURSALE_03_02`, or for shared lines the characters using that voice set: `Voice 18: Měšťan, Ergo, Albyn, Kanálník · SVM_18_GUARDS` (at most 6 names, the rest on hover).
- **Where the names come from.** The compiled scripts (`GOTHIC.DAT` inside `KM_Scripts??.mod`, e.g. `KM_ScriptsCS.mod`). Every line is played by `AI_Output(speaker, listener, "LINE")`: `other` is the hero (`PC_HERO`, Marvin), `self` is the dialog's NPC (from the `C_INFO` instance, carried into its choice and helper functions; `TRIA_Next(npc)` hands `self` to another NPC). Names are in the installed script language (Czech here), decoded from its Windows code page.
- **Why not the number in the file name.** In Archolos the `_NN_` in `DIA_…_NN_MM` is not the voice set: `_15_` means Marvin speaks and `_03_` any NPC (Fredrik's NPC "Petra" uses voice 40). Voice sets (SVM numbers) are shared by several characters, so they identify a voice, not a character.
- **Keyword marks in the Polish line** (from the 2022 plugin, which put the Polish text inside Crowdin's English box). Crowdin now builds its glossary marks from the string's own text, so placement alone no longer marks anything. Instead the player copies each `span.term_item` Crowdin made in the English line onto the matching Polish word(s): whole words, case ignored, Polish endings allowed (up to 4 letters; a final vowel may change, `Myrtana` → `Myrtanie`); the longer term wins an overlap. Only words spelled alike match, mostly names and places. The Polish text sits in the page (slotted into the player's shadow root) so Crowdin's styling and hover card reach it; clicks still stop at the player, so clicking a mark never inserts anything into the translation. Marks are refreshed when Crowdin adds them, which is often after the string shows.
- **Old links.** The extension also runs on `/translate/…` and `/proofread/…` addresses: Crowdin still opens the editor there and rewrites the address to `/editor/…` without loading a new page.
- **Coverage, measured on the installed game.** 32,178 of 32,450 DIA files and all 215 TRIA files get a speaker; reading and analysing the scripts takes under a second, in the background after the voice index. Developer test characters (`PC_*` other than the hero, names with digits) are left out of voice lists. Actor names are not shown: the credits give roles for only about 30 main characters.

### Look

- The player renders in a Shadow DOM root so Crowdin's CSS and ours don't affect each other.
- Styling is neutral and fits Crowdin's light editor. If Crowdin's dark theme is active (detected from the editor's background colour), use a dark variant.
- It is light (changed after the UX review, in all views): no box. The Polish line sits under the English text in the same font, size and colour, with the Polish text starting exactly under the English text (neither view has room for a label beside it); under it one compact row ("PL", play, bar, time rounded up for the length, voice switcher, speaker), always shown so the player is easy to find, and greyed out when nothing can play (no game folder yet, no recording, loading) (user's request). The voice list opens in the flow under the row (a floating list was cut off by Crowdin's panel). Status notes are muted grey unless something needs fixing (orange). It must also fit the narrow Side-by-Side column (about 400 px) without overflowing, so the row wraps.
- Clicking anywhere in the player except the Polish text keeps the focus in Crowdin's translation box (the Polish text stays selectable for copying).

### Setup wording (after the UX review)

- The first prompt explains the browser's "let crowdin.com view files" question (only read, never uploaded) and warns that a game under C:\Program Files can't be picked, before the user tries. "Select files" says how in one step: open the Data folder, Ctrl+A, Open.
- Ways out everywhere: unreadable files offer Retry and Choose game folder; "Allow access" also offers Choose game folder; DLC messages offer Check again (or select the files again). Picking the Steam library or steamapps folder also works.
- "Not now" turns the prompt into a quiet "Set up voice lines" link (remembered in localStorage) for translators without the game.
- (User's decisions, later; they replace the line above.) Chromium setup goes straight to **Choose game folder**, with no mention of Program Files and no Select files: selected files are forgotten on every page reload, which is no way to work. The page can't see why a pick came back empty (Chrome's "contains system files" refusal looks like a cancel), so an empty pick shows **No folder chosen** with numbered steps to move the game out of Program Files in Steam (and how to add a library), then Choose game folder again. Firefox, which has no folder picker, keeps Select files and says it forgets them on reload.
- (User's decision, later; replaces the forgetting.) Selected files are kept as a copy in the browser's IndexedDB for crowdin.com (same database as the folder handle): only the archives the player reads (KM_Speech1–6PL, KM_Sound, KM_Scripts*; about 2.5 GB of the Data folder's 9+), one archive per transaction with progress ("Saving a copy… n of 9 files", lines play meanwhile), the file list written last so a half-made copy is never used, a space check up front (navigator.storage.estimate, counting the old copy as free), pieces removed on failure, and a newer choice stops an older copy at its next file. Start-up opens the remembered folder, else the copy, else the setup. Picking a folder removes the copy; saving a copy forgets the folder. A missing recording from a copy offers "Game updated? Select the files again". Chromium's empty folder pick ("contains system files") offers Select files (kept as a copy), with moving the game as the alternative. Checked in Chromium: a 300 MB file and a picked game archive read back intact after a reload, the picked one after its original was deleted.
- (User's decision, later; replaces the folder picker.) **Select files is the only setup, in every browser**, and the copy is always kept: one flow, no browser permission prompts, no "Allow access" after a restart, and no Program Files dead end (a page can't tell where picked files live, so copying only for Program Files wasn't possible). Costs accepted: about 2.5 GB of disk per translator, and after a game update the copy is stale until the files are selected again (a dialogue line, key ending in _NN_NN, with no recording offers "Game updated? Select the files again"; a re-recorded line would play the old take). The folder picker, its permissions, and the "Allow access", "No folder chosen" and folder-specific messages are gone; an unreadable copy says the browser may have cleared it. Long messages are structured: a bold heading, the message, numbered steps, the buttons right under them (an answer sits by its question, user's feedback), then smaller notes; button names are **bold** and paths `code`. Messages with a heading (the setup screens, DLC missing, no folder chosen) sit in a faint yellow box (user's request); one-line notes stay plain.
- (User's decision, later.) **Distribution:** releases on GitHub (`jeek313/CoM_MOTD_Crowdin_PL_Injector`, public), tagged `v<version>`, carrying the zip (Chromium, Load unpacked) and the Firefox `.xpi` signed on addons.mozilla.org as an unlisted add-on. Firefox updates itself: the manifest's `gecko.update_url` is `updates.json` on the `main` branch via raw.githubusercontent.com, and each entry links to its release's `.xpi`; a test checks `updates.json` lists the manifest's version. Google Drive was ruled out for the update file (a share link serves a viewer page, and the direct-download link is undocumented).

### Packaging and distribution

- One plain-JavaScript codebase with no build step and no dependencies, so teammates can read what it does.
- Manifest V3 with a single content script matching `https://crowdin.com/editor/the-chronicles-of-myrtana/*`. It requests no extension permissions.
- Chromium: load the folder unpacked (developer mode).
- Firefox: the same files plus `browser_specific_settings.gecko.id`. A permanent install needs the add-on signed through addons.mozilla.org. Unlisted signing is free, but it needs the user's own Mozilla account, so the user does that step. For testing, `about:debugging` loads it temporarily.
- A README covers installing it in each browser and first-time setup.

### Testing

- Automated tests for the VDFS parser and the ADPCM decoder: synthetic data, plus an optional test against the real archives when the game is present locally.
- Manual check in Chrome on the real Crowdin page, in both the Comfortable and Side-by-Side views:
  - switching between the two views without a reload
  - the Polish text appears and matches what is heard, including for a string with no recording and before the game folder is set up
  - play, pause and seek
  - switching strings
  - a string with no audio
  - setup, a browser restart, and the reconnect prompt
  - the DLC-missing message, using a test folder without the speech files
- Firefox check if Firefox is installed.

## Risks to settle early in the build

1. Confirm that the content script can call `showDirectoryPicker`, store the handle in IndexedDB, and get it back with `requestPermission` after a restart in Chrome. If not, move the picker and handle to an extension page; the rest of the design stays the same.
2. Confirm Chrome's Program Files block and how the error surfaces, so the message is accurate.
3. Find out whether Crowdin reloads the page when switching files. This decides how often fallback users have to select files again.
4. Confirm that the decoded audio sounds right (the exact IMA ADPCM variant and block layout).
5. Confirm that the Polish-text request works from the content script without extra extension permissions, in both Chrome and Firefox.

## Left to the builder

File layout, exact visual styling, how dark mode is detected, debounce details, the test harness, and the exact wording of messages within the meaning above.
