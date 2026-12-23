# Side-by-Side Player, Percentages and Editing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Play and compare every line in Crowdin's Side-by-Side view, and in the Dialogue section show names per language, percentages and neighbouring conversations, reorder the columns, and correct the Czech text.

**Architecture:** Pure modules (names, word counts, a character's conversations) feed the existing Dialogue controller. Side-by-Side gets its own small controller and drawing module that add cells to Crowdin's rows and put them back when Crowdin replaces them. Editing mirrors Crowdin's own text box and presses Crowdin's own Save. It is tried by the user before its last part is built.

**Tech Stack:** Plain JavaScript (ES2020), Manifest V3 content scripts, Node 22 `node:test`.

**Spec:** `docs/2026-12-23-side-by-side-and-editing-design.md` (approved 2026-12-23). It builds on `docs/2026-12-23-dialogue-context-design.md`; where they differ, the newer one wins.

## Global Constraints

- **No dependencies, no build step, no new permissions.** Chrome `"111"`, Firefox `128.0`. Version stays `2.0`; the release is separate.
- **Module pattern.** Each `src/*.js` is an IIFE that registers `globalThis.CoMPL.<module>` and sets `module.exports`. A new file also goes into the first content-script entry of `manifest.json`, before the files that use it (`tests/manifest.test.js` checks this).
- **Text safety.** Texts from Crowdin or the game go in through text nodes only.
- **Never save by itself.** The extension writes into Crowdin's box only what the user types in the section's box, and presses Save only after the user's Ctrl+Enter or click.
- **The assistant never types, saves or approves in Crowdin.** Tests use fakes; the live trial is the user's.
- **Cursor.** Added controls are `tabIndex = -1` and call `preventDefault()` on `mousedown`. The section's own text box is the only exception.
- **No work over 50 ms at a time.** The Dialogue section requests nothing while it is closed.
- **Failing alone.** Entry points called from `main.js` are wrapped: errors are logged, the player keeps working.
- **Wording** in quotation marks is exact.
- **Test sketches.** `…` stands for a body that the test's name and comment settle. Where they don't, the values are given.
- **Tests.** Each task ends with the whole suite, in three parts at the same time: `node --test $(cat .superpowers/fast.txt)`, `node --test tests/realGame.test.js`, `node --test tests/realDialogue.test.js`. New fast test files are added to `.superpowers/fast.txt`. All must pass.
- **Git.** Branch `dialogue-context`, one commit per task, ending with the session's attribution line. Nothing is pushed.

## Review Focus

1. **Crowdin replaces its rows while a Polish text or recording is on its way.** The answer must never land in another string's row. Test in Task 6.
2. **"Next Dialogue" pressed twice quickly.** It ends two conversations further, and only that one's first line is opened in Crowdin. Test in Task 3.
3. **Texts arrive while the user is typing in the section's box.** Neither the text nor the caret moves. Test in Task 8.
4. **The selected string changes just as the user types or saves.** The text never goes into another string's box. Test in Task 8.
5. **A heading is let go outside the window, or the drag ends over its own button.** The order stays, nothing is left drawn, and no language is switched off. Test in Task 4.

---

## File Structure

```
CoM_MOTD_Crowdin_PL_Injector/src/
  speakers.js         + nameKey of a person (Task 1), isSpoken (Task 6)
  characterNames.js   new: names in three languages (Task 1)
  wordCount.js        new: Crowdin's word rule and percentages (Task 2)
  dialogueIndex.js    + siblings of a conversation (Task 3)
  columnDrag.js       new: order of languages, dragging of headings (Task 4)
  dialogueView.js     names in rows and header (Task 1)
  dialogueUi.js       names, percentages, footer, order, text box (Tasks 1 to 4, 8, 9)
  dialogue.js         loads names, percentages, neighbours; moves between lines (Tasks 1 to 3, 8, 9)
  termMarks.js        + the marked text as nodes, moved out of playerUi.js (Task 5)
  crowdinPage.js      + rows of Side-by-Side (Task 5), boxes and Save buttons (Task 8)
  sideBySideUi.js     new: cells in Crowdin's rows (Task 5)
  sideBySide.js       new: what the cells show, playback, loading (Task 6)
  playerUi.js         + compact form: messages only (Task 6)
  pageBridge.js       + "saved" event, "moves on" setting (Task 8)
  crowdinBox.js       new: Crowdin's own box and Save (Task 8)
  lineEditor.js       new: state of the section's text box (Tasks 8, 9)
  main.js             wiring (Tasks 1, 6, 8)
```

## Shared types

```js
Person    = { name: string, instance: string, isHero: boolean, nameKey: string|null }   // nameKey: "NPCNAME_KURT"
Names     = { en: string, cs: string, pl: string }
Progress  = { words, translatedWords, approvedWords, translated, approved }             // the last two in %
Neighbour = { text: string|null, progress: Progress|null|undefined }
Lang      = 'en' | 'cs' | 'pl'
```

`Progress` in any `state`: `undefined` is still loading ("…"), `null` is left out.

---

### Task 1: Names in each language

**Files:**
- Create: `src/characterNames.js`, `tests/characterNames.test.js`
- Modify: `src/speakers.js`, `src/dialogueView.js`, `src/dialogueUi.js`, `src/dialogue.js`, `src/main.js`, `manifest.json`
- Test: `tests/speakers.test.js`, `tests/dialogueView.test.js`, `tests/dialogueUi.test.js`, `tests/dialogue.test.js`, `tests/realDialogue.test.js`

**Interfaces:**
- Produces: `characterNames.create({ strings }) -> { of(person: Person) -> Names, load(people: Person[]) -> Promise<boolean> }`. `of` answers at once, with the game's name where nothing better is known. `load` never rejects; `true` means something new arrived.
- Produces: `dialogueView.build({ …, names: person => Names })`, by default the game's name in every language. A line row's `who` is `Names | null`.
- `dialogue.create({ …, names })`.

- [ ] **Step 1: Failing tests for the name's constant.** In `makeDialogue.js`, `npc()` accepts `{ constant: name }` as the display name, through the existing `text()`.

```js
test('a person knows the constant their name comes from', async () => {
  const w = createDialogueWorld();
  w.constant('NPCNAME_KURT', 'Kurt');
  w.npc('BAU_701_KURT', { constant: 'NPCNAME_KURT' }, 1);
  w.npc('BAU_702_JORN', 'Jorn', 3);
  const s = w.script(), people = await speakers.analyze(s);
  assert.equal(people.personAt(s.indexOf('BAU_701_KURT')).nameKey, 'NPCNAME_KURT');
  assert.equal(people.personAt(s.indexOf('BAU_702_JORN')).nameKey, null);
});
```

In `realDialogue.test.js`: Kurt's `nameKey` is `NPCNAME_KURT`, Marvin's is `NPCNAME_HERO`.

- [ ] **Step 2:** Run both files. Expected: FAIL, `nameKey` is `undefined`.
- [ ] **Step 3: Implement** in `speakers.analyze`: a symbol for which `script.isNamed(symbol)` is true gives `nameKey = script.name(symbol)`. Existing `deepEqual`s of a person gain `nameKey`.
- [ ] **Step 4: Failing tests for the names** in `characterNames.test.js`, with a fake `strings` (`load`, `get`, `polishOf`):

```js
test('before loading, and without a string in Crowdin: the game\'s name everywhere', …);
  // of(KURT) -> { en: 'Kurt', cs: 'Kurt', pl: 'Kurt' }, also after load() when get() gives null, and for nameKey null (no request)
test('English, current Czech and Polish from Crowdin', …);
  // of(WOLF) -> { en: 'Eager Wolf Son', cs: 'Horlivý Vlčí syn', pl: 'Gorliwy Wilczy Syn' }
test('a name is asked for once, also for two people who share it; a failure is asked for again', …);
  // load([A, B]) with one nameKey -> 1 load call; load again -> still 1; after a rejection -> 2, and load() resolved false
test('an untranslated or missing Polish name falls back to the game\'s', …);
```

- [ ] **Step 5:** Run. Expected: FAIL, module not found.
- [ ] **Step 6: Implement** `characterNames.js`. Per key: `strings.load([nameKey])`, `strings.get(nameKey)`, then `strings.polishOf(id)`.
- [ ] **Step 7: Failing tests for the view and the drawing:**

```js
// dialogueView.test.js
test('names in each language, numbered the same everywhere', …);
  // two different guards: who -> { en: 'Guard 1', cs: 'Stráž 1', pl: 'Strażnik 1' } and … 2
test('the header and labels use the English name', …);
  // 'Eager Wolf Son starts this conversation'; "Back to Eager Wolf Son's other topics"
// dialogueUi.test.js
test('columns: the name is in every column', …);          // cells: ['Eager Wolf Son: en 1', 'Horlivý Vlčí syn: cs 1', 'Gorliwy Wilczy Syn: pl 1']
test('stacked: the name again only where it differs from the first', …); // Marvin: ['Marvin: en 1', 'cs 1', 'pl 1']; Wolf Son: all three
```

- [ ] **Step 8:** Run. Expected: FAIL.
- [ ] **Step 9: Implement.** `createNames(steps, names)` appends the number to each language. Conditions keep the game's names.
- [ ] **Step 10: Failing controller test,** then implement: after `load()` starts, `names.load()` gets everyone in the conversation and its `npc`, and `true` leads to `drawSoon()`.

```js
test('names are loaded with the conversation, and a late answer for another one draws nothing', …);
test('no names are requested while the section is closed', …);
```

- [ ] **Step 11: Wire** in `main.js`: `names` gets its **own** `crowdinStrings.create(...)` (called `lookups`), because closing the section calls `cancel()` on the section's. Task 6 uses the same `lookups` and `names`.
- [ ] **Step 12:** Whole suite passes. Commit: `feat: speaker names in each column's language`.

### Task 2: Percentages of the current conversation

**Files:**
- Create: `src/wordCount.js`, `tests/wordCount.test.js`
- Modify: `src/dialogue.js`, `src/dialogueUi.js`, `manifest.json`
- Test: `tests/dialogue.test.js`, `tests/dialogueUi.test.js`

**Interfaces:**
- Produces: `wordCount.count(text: string) -> number`; `wordCount.progress(strings: {en, status}[]) -> Progress|null` (null without words).
- Produces in `dialogue.js`: `loadTexts(conversation, force) -> Promise<void>` (all prefixes, then the choices found by their Czech text; rejects if any part failed) and `progressOf(conversation) -> Progress|null`.
- `ui.render(view, state)`: `state.progress`.

- [ ] **Step 1: Failing tests**

```js
test('a word is anything between spaces with a letter or digit in it', () => {
  for (const [text, n] of [['Oh, wait a moment.', 4], ['Well - no...', 2], ['...', 0], ['', 0], ['10 gold!', 2], ['a\nb\u00a0c', 3], ["don't", 1], ['<sound> Hm?', 2]]) assert.equal(count(text), n, text);
});
test('percentages are rounded down, and approved counts as translated', () => {
  const s = (words, status) => ({ en: 'w '.repeat(words), status });
  assert.deepEqual(progress([s(199, 'approved'), s(1, 'translated')]), { words: 200, translatedWords: 200, approvedWords: 199, translated: 100, approved: 99 });
  assert.deepEqual(progress([s(2, 'translated'), s(1, 'untranslated')]), { words: 3, translatedWords: 2, approvedWords: 0, translated: 66, approved: 0 });
  assert.equal(progress([{ en: '...', status: 'approved' }]), null);
});
```

- [ ] **Step 2:** Run. Expected: FAIL. **Step 3:** Implement. **Step 4:** Run. Expected: PASS.
- [ ] **Step 5: Failing controller tests**

```js
test('percentages count every string once: closed branches, opening words, a choice that is also said', …);
test('undefined until everything is there, also the choices found by their words', …);
test('left out when a request fails; there after "Try again"', …);     // state.progress null, then a Progress
test('they follow the string just left, as the marks do', …);          // refresh() changes a status -> new numbers
```

- [ ] **Step 6: Implement.** `progressOf` takes the strings of `partsOf(conversation)` through the existing `lineString` and `resolve`, once per ID.
- [ ] **Step 7: Failing drawing test, then implement.** At the right of the title: `100% · 96%`, translated in `--todo` (blue), approved in `--ok` (green), 0% in `--muted`. Tooltip: "Translated: 240 of 240 words. Approved: 231 of 240." `undefined` shows "…", `null` nothing. The pair is a function `progressMark(progress)`, which Task 3 uses too.
- [ ] **Step 8:** Whole suite passes. Commit: `feat: translated and approved percentages of a conversation`.

### Task 3: Previous and next dialogue

**Files:**
- Modify: `src/dialogueIndex.js`, `src/dialogue.js`, `src/dialogueUi.js`
- Test: `tests/dialogueIndex.test.js`, `tests/realDialogue.test.js`, `tests/dialogue.test.js`, `tests/dialogueUi.test.js`

**Interfaces:**
- Consumes: `Person.nameKey`, `loadTexts`, `progressOf`, `progressMark`.
- Produces: `index.siblings(place) -> { previous: Place|null, next: Place|null } | null`. Null for triggers, topics without a known character, and characters with a single conversation.
- `state.neighbours: { previous: Neighbour|null, next: Neighbour|null } | null`; handler `onNeighbour(delta: -1|1)`.

- [ ] **Step 1: Failing index tests**

```js
test('siblings: the same character\'s conversations in script order, without silent ones', …); // A, END (no line), B -> A.next = B, B.previous = A, B.next = null
test('siblings: one person under two script names', …);        // both NPCNAME_RUPERT -> one row of conversations
test('siblings: a general name does not join people', …);       // both NAME_HOBO -> separate; each with one conversation -> null
test('siblings: null for a trigger, a topic without a character, a single conversation', …);
```

In `realDialogue.test.js`, following `next` from the first of each person: 6,021 conversations and 889 people in total; Kurt has 27, from `DIA_KURT_Q103_HELLO` to `DIA_KURT_AMBIENT`; Rupert 30. (The spec's 5,994 and 886 leave out 27 developers' menus that only test characters have.) If the game has been updated since, the totals become lower bounds: at least 5,900 and 850.

- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3: Implement.** Group topics by `nameKey` if it starts with `NPCNAME_`, else by instance, in the order of `topics`. Whether a topic has a line is found by reading it, only when a neighbour is asked for, and remembered.
- [ ] **Step 4: Failing controller tests** (the fake index gains `siblings`)

```js
test('a neighbour shows its opening words, or its first spoken line', …);
  // text: the Crowdin string's Czech; until it is there or if it has none, the game's text; null when neither is known
test('neighbours load after the conversation itself, and a failure only leaves out their percentages', …);
test('Next shows that conversation and opens its first line in Crowdin', …);     // jumps: one, its string
test('the first line is not one that many characters share, unless there is nothing else', …);
test('Next twice quickly: two further, and only the last one\'s line is opened', …);
test('the line can\'t be opened: the conversation stays, with the message', …);
test('nothing more is requested once the section is closed', …);
```

- [ ] **Step 5: Implement** `onNeighbour(delta)`: `enter('conversation', [place], 0)`, draw, `load()`, then `onLine(firstString.id)` unless something newer was shown meanwhile. `firstString(conversation)`: of the opening words and the lines, in order, the first whose string is in the file of the first unshared line; else the first that has a string. No string at all: the conversation shows and nothing is opened.
- [ ] **Step 6: Failing drawing tests, then implement.** A footer under `.conv` that doesn't scroll, with two buttons: "‹ Previous Dialogue" and "Next Dialogue ›", each with its `progressMark` and a second, cut-off line of Czech text (full text in the tooltip). `null` neighbour: disabled. `neighbours` null: no footer.
- [ ] **Step 7:** Whole suite passes. Commit: `feat: previous and next dialogue of the same character`.

### Task 4: Column order in Dialogue

**Files:**
- Create: `src/columnDrag.js`, `tests/columnDrag.test.js`
- Modify: `src/dialogueUi.js`, `manifest.json`, `tests/helpers/fakeDom.js` (elements get a settable `rect` for `getBoundingClientRect()`)
- Test: `tests/dialogueUi.test.js`

**Interfaces:**
- Produces: `columnDrag.validOrder(saved: any, fallback: Lang[]) -> Lang[]` (a saved order counts only if it has exactly the three languages).
- Produces: `columnDrag.moved(order: Lang[], id: Lang, before: Lang|null) -> Lang[]`.
- Produces: `columnDrag.create(doc, { items: () => {id, node}[], onDrop: (id, before) => void }) -> { attach(node, id) }`.

- [ ] **Step 1: Failing tests**

```js
test('moved', () => {
  assert.deepEqual(moved(['en', 'cs', 'pl'], 'pl', 'cs'), ['en', 'pl', 'cs']);
  assert.deepEqual(moved(['en', 'cs', 'pl'], 'en', null), ['cs', 'pl', 'en']);
  assert.deepEqual(moved(['en', 'cs', 'pl'], 'en', 'en'), ['en', 'cs', 'pl']);
});
test('validOrder: anything but the three languages gives the default', …);      // undefined, 'en', ['en','cs'], ['en','cs','cs'], ['en','cs','pl','de']
test('dragging past the middle of another heading marks the place, and dropping moves', …);
test('under 4 px it stays a click', …);
test('Esc cancels, and the key does not reach Crowdin', …);
test('let go outside the window, or pointercancel: nothing moves, no mark is left', …);
test('the click that ends a drag does nothing', …);
```

- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3: Implement** with pointer events: `pointerdown` on the heading, the rest as capturing listeners on `doc`, there only during a drag. The place is marked with `data-drop="before"` or `"after"` on a heading, drawn by each UI's CSS as a 2 px `--accent` line.
- [ ] **Step 4: Failing drawing tests, then implement.** `settings.order` in `CoM_MOTD_PL.dialogue`, default `['en', 'cs', 'pl']`. `shownLanguages()` and the EN / CS / PL buttons follow it. Column headings and those buttons can be dragged.

```js
test('dropping a heading reorders columns, stacked texts and buttons, and is remembered', …);
test('settings saved by the version before keep their languages and layout', …);
test('dragging a language button does not switch the language off', …);
test('a hidden language keeps its place in the order', …);
```

- [ ] **Step 5:** Whole suite passes. Commit: `feat: language columns can be dragged into another order`.

### Task 5: Cells in Side-by-Side rows

**Files:**
- Create: `src/sideBySideUi.js`, `tests/sideBySideUi.test.js`
- Modify: `src/crowdinPage.js`, `src/termMarks.js`, `src/playerUi.js`, `manifest.json`
- Test: `tests/crowdinPage.test.js`, `tests/termMarks.test.js`

**Interfaces:**
- Consumes: `columnDrag`, `Names`.
- Produces: `termMarks.nodes(doc, text, terms) -> Node[]` (moved from `playerUi.js`, which now uses it) and `crowdinPage.termsIn(element) -> Term[]` (the body of `readSourceTerms`).
- Produces: `crowdinPage.readRows(doc) -> Row[] | null`, `Row = { node, id, key, source, translation, sourceText }`. Null outside Side-by-Side, and when a row lacks one of its parts.
- Produces: `sideBySideUi.create(doc, handlers) -> { update(rows: Row[]|null), setRow(id, RowState), setProgress(id, fraction), setTextStyle(look), setTheme(theme) }`; handlers `onPlay(id)`, `onVoice(id, voice)`, `onSeen(id)`, `onHidden(id)`.

```js
RowState = {
  play: 'none' | 'disabled' | 'ready' | 'playing', playTitle: string,
  names: Names | null,
  polish: string | null | undefined,      // null: unavailable, undefined: loading
  terms: Term[],
  voices: { list: number[], current: number, titles: {[voice]: string} } | null,
  problem: string | null,
}
```

Crowdin's row, as seen on 2026-12-23 (its own list has the class `side-by-side--bilingual`, the Multilingual views don't):

```
#phrases .proofread-phrases-inner-wysiwyg            the part that scrolls
  .proofread-phrases-title  > .phrase-left, .phrase-right        the headings
  ul#texts_list > .proofread-string-wrapper.side-by-side--bilingual      flex; .checked when ticked
    .phrase-left  > #phrase_<id> … .source-string-container, .source-string-key
    .phrase-right > .proofread-string-translation … textarea#area-<id>_-1
```

- [ ] **Step 1: Failing test for `readRows`,** with a `sideBySideList(doc, ids)` helper in `tests/helpers/fakeRows.js` that builds the structure above (Task 6 and 8 use it too): two rows read; null in the normal view, in a Multilingual view, and when `.phrase-right` is missing.
- [ ] **Step 2:** Run. Expected: FAIL. **Step 3:** Implement; the selectors go into `SELECTORS.sideBySide`. **Step 4:** PASS.
- [ ] **Step 5: Failing drawing tests**

```js
test('each row gets a play cell, a Polish cell and three names; Crowdin\'s halves stay the same nodes in the same place', …);
test('update() again adds nothing twice, and puts back what Crowdin removed', …);
test('update(null) takes everything away', …);
test('pressing play reaches onPlay, and neither Crowdin nor the focus', …);     // mousedown prevented and stopped, no "selected"
test('Polish: "…" while loading, "Polish text unavailable" for null, marks for terms, "<" and line breaks literally', …);
test('no button for a string that isn\'t spoken; greyed with "No recording"', …);
test('the voice button says "Voice 1 (1/11) ▾" and lists all voices with their titles; picking one reaches onVoice', …);
test('the headings have "Polish", and dragging one sets the order for list and headings', …);
test('the order is remembered; the default is English, Polish, Czech', …);
test('a row on screen for 200 ms reaches onSeen, one scrolled past does not; leaving the screen reaches onHidden', …);
```

- [ ] **Step 6: Implement.** Decisions:
  - Plain elements with `com-motd-` classes in the page and one `<style id="com-motd-pl-side-by-side">`, no shadow roots: glossary marks and fonts then work as in Crowdin's own cells.
  - The container that scrolls gets `data-com-motd-side-by-side` and the variables `--com-motd-en`, `--com-motd-pl`, `--com-motd-cs`, which are the flex `order` of the three columns in rows and headings. The play column (36 px) is always first. The three columns are `flex: 1 1 0`.
  - Names go before `.source-string-container`, as first child of `.phrase-right`, and on top of the Polish cell. The Czech half keeps Crowdin's spelling button.
  - The Polish text can be selected with the mouse. Only the play and voice buttons keep their events from Crowdin.
  - Progress is a 2 px line at the row's bottom edge, moved with `transform`, so the page's observer isn't woken.
  - Order in `localStorage` under `CoM_MOTD_PL.sideBySide`, `{ order }`.
- [ ] **Step 7:** Whole suite passes. Commit: `feat: cells for Polish, names and playback in Side-by-Side rows`.

### Task 6: The Side-by-Side player

**Files:**
- Create: `src/sideBySide.js`, `tests/sideBySide.test.js`
- Modify: `src/speakers.js`, `src/playerUi.js`, `src/messages.js`, `src/main.js`, `manifest.json`
- Test: `tests/speakers.test.js`, `tests/messages.test.js`

**Interfaces:**
- Consumes: `sideBySideUi` and `Row` (Task 5), `names`, `lookups.polishOf(id)` (Task 1).
- Produces: `people.isSpoken(key) -> boolean` in `speakers.js`: the scripts say this line, or it is a shared one.
- Produces: `sideBySide.create({ createUi, polishOf, names, engine, resolve, isSpoken, speakerOf, voiceTitle, loadAudio, lastVoice, saveVoice, termsIn, onPlay, frame, wait }) -> { ui, sync(rows|null), setReady(isReady), pause(), get active() }`. `resolve(key)` gives the voice index's entries.
- Produces: `playerUi.setCompact(isCompact)`: without Polish text and controls; the host is hidden while there is no status.

- [ ] **Step 1: Failing tests**

```js
test('Polish is asked for rows that have been seen, once each, also after Crowdin draws them again', …);
test('an answer that arrives after the rows were replaced goes only to a row with that string', …);
test('five failures in a row: no requests for 30 s, "Polish text unavailable"; then rows on screen ask again', …);
test('play, pause, another row: one recording at a time, and the row that stops loses its line', …);
test('a recording still loading when its row goes away does not start', …);
test('a recording that fails shows why under that row\'s Polish text', …);
test('a shared line: the last voice is offered, picking another plays and remembers it, and there are no names', …);
test('before setup: Polish works, spoken-looking keys (…_15_01, SVM_…) have a greyed button', …);
test('names are loaded for the speakers of rows on screen only', …);
test('sync(null) stops playing and is no longer active', …);
```

- [ ] **Step 2:** Run. Expected: FAIL. **Step 3:** Implement. Before setup the button's tooltip is "Complete the setup first: select a line to see how". **Step 4:** PASS.
- [ ] **Step 5: `setCompact`, test first:** compact hides the Polish text and controls and, without a status, the host; a status brings the host back with only the message; `setCompact(false)` restores everything.
- [ ] **Step 6: Wire** in `main.js`:
  - `sync()` calls `sideBySide.sync(crowdinPage.readRows(doc))`, wrapped like the section. If it throws, `sync(null)` runs and the old player returns.
  - While active: `ui.setCompact(true)`, and `onStringChanged` loads neither Polish nor audio for the selected string. It still sets `messages.status.noLine(...)`.
  - The three engines pause each other. Theme and text style as for the player.
- [ ] **Step 7:** Whole suite passes. Commit: `feat: play every line in Side-by-Side without selecting it`.

### Task 7: Live check in Chrome of Tasks 1 to 6

**Files:** none, except fixes. Each fix is a failing test first.

- [ ] **Step 1:** Ask the user to reload the extension. Work in a tab of our own, restore changed settings, close the tab.
- [ ] **Step 2: Dialogue.** Names, percentages and neighbours in Kurt's file (15922), in columns and stacked. In a file with a single conversation, the pair is the same as in the Files tab. Next and Previous three times, once into another file. Dragging in both layouts, Esc.
- [ ] **Step 3: Side-by-Side.** A page of 100 rows: time of the first `update()` (under 50 ms), requests while scrolling quickly, no jumping of the list while texts arrive. Another page, a search, a changed filter, a bulk tick, switching views and back. Play, pause, a shared line in file 16158, a glossary term. Column order kept after a reload. Width with both side panels open. Light and dark theme.
- [ ] **Step 4:** Multilingual views are untouched, and the normal view's player works as before.
- [ ] **Step 5:** Write the results into the ledger. Commit fixes, if any.

### Task 8: The section's text box, and the trial with the user

**Files:**
- Create: `src/crowdinBox.js`, `src/lineEditor.js`, `tests/crowdinBox.test.js`, `tests/lineEditor.test.js`
- Modify: `src/crowdinPage.js`, `src/pageBridge.js`, `src/dialogueUi.js`, `src/dialogue.js`, `src/main.js`, `manifest.json`
- Test: `tests/pageBridge.test.js`, `tests/dialogueUi.test.js`, `tests/dialogue.test.js`

**Interfaces:**
- Produces in `crowdinPage.js`: `translationBox(doc, id) -> HTMLTextAreaElement|null` (`#translation` if `id` is the open string, or `#area-<id>_-1`), `saveButton(doc)` (`#suggest_translation`, or `#suggestion-actions-panel-root .suggest_translation`), `tickedIds(doc) -> string[]`.
- Produces: `crowdinBox.create({ doc, page, bridge }) -> Box`:

```js
Box = {
  read(id) -> { text, isEditable } | null       // null: this string isn't open
  write(id, text) -> boolean                    // sets the value and sends a bubbling "input"
  save(id) -> 'pressed' | 'several' | 'unavailable'
  onSaved(fn: (id) => void) -> stop
  movesOn() -> Promise<boolean>
}
```

- Produces: `lineEditor.create({ box, savedText: id => string, onChange, wait }) -> { select(id|null), type(text), save(), get state() }`, `state = { id, text, isEditable, isChanged, isBusy, message } | null`. `select` and a check every 300 ms take over what Crowdin's box shows.
- `pageBridge` methods `watchSaves` (once: jQuery's `update_translation` on `document` is passed on as the event `com-motd-pl:saved` with the string's ID as JSON text) and `movesOn` (`crowdin.user.settings.editor_auto_move_next_string === true`).
- `state.editor` in `ui.render`; handlers `onType(text)`, `onSave()`, and `onLine(id, isEdit)`.

- [ ] **Step 1: Failing tests** for the page and Crowdin's box

```js
// pageBridge.test.js: 'the bridge calls only its five methods', 'a save is passed on once, with the string\'s ID', 'movesOn is false when the setting is missing'
// crowdinBox.test.js, each in both views
test('write() fills the box of that string and tells Crowdin', …);
test('write() to a string that isn\'t open changes nothing and says so', …);
test('save() presses Crowdin\'s Save once', …);
test('save() with other strings ticked presses nothing: "several"', …);       // Side-by-Side only
test('save() without an enabled button: "unavailable"', …);
test('a read-only or disabled box is not editable', …);
```

- [ ] **Step 2:** Run. Expected: FAIL. **Step 3:** Implement. **Step 4:** PASS.
- [ ] **Step 5: Failing tests** for `lineEditor`

```js
test('shows what Crowdin\'s box holds, also a suggestion picked there later', …);
test('typing goes to Crowdin\'s box of the same string only', …);
test('the string changed under the user\'s hands: the text goes nowhere', …);
test('isChanged compares with the saved Czech text', …);
test('save: several ticked, or no saved event in 2 s: the message', …);
```

Messages: "Several strings are selected in Crowdin. Save there, or select only this one." and "Crowdin hasn't saved this yet. See its message next to the translation."

- [ ] **Step 6:** Implement; run; PASS.
- [ ] **Step 7: Failing drawing tests**

```js
test('the selected line\'s Czech text is a box, in columns and stacked; others are text', …);
test('a string that is there twice has the box only in the clicked row', …);
test('typing survives a redraw: same node, same caret, same text', …);
test('Ctrl+Enter and "Save" reach onSave; no key reaches Crowdin', …);         // keydown, keypress, keyup, paste, cut stop at the host
test('"Save" is there only after a change', …);
test('a click on Czech text asks for the box, elsewhere in the row not', …);    // onLine(id, true) / onLine(id, false)
test('not editable: plain text, as before', …);
```

- [ ] **Step 8: Implement.** `.go` becomes a `div`, since a box can't be inside a button; rows without a string keep not reacting. One `textarea` element lives as long as the UI and moves into the selected row. It isn't part of a row's `look`, so typing redraws nothing. After it had to move, focus and caret are put back. The host lets `mousedown` through on the box only.
- [ ] **Step 9: Controller,** test first: selecting a string calls `lineEditor.select`; `onLine(id, true)` puts the cursor into the section's box once Crowdin is there; a saved event refreshes that string's text, mark and percentages.
- [ ] **Step 10:** Whole suite passes. Commit: `feat: a text box for the selected line in Dialogue`.
- [ ] **Step 11: STOP. The trial, done by the user** after a reload, on lines that really need a correction, in both views:
  1. Type in the section's box. Does Crowdin's box show the text, and does its Save light up?
  2. Save. Is it in Crowdin's history once, with the right text?
  3. Change a line, then click another, once in the same file and once in another. Same behavior as with Crowdin's own box?
  4. Side-by-Side: leave a changed line unsaved, change and save another. Is only the second saved?
- [ ] **Step 12: Decide.** All pass: Task 9. Saving fails: `Box.save` calls a new bridge method `save` with `{ id, text }`, which uses `crowdin.editor.api.translations.save(id, text, { languageId: 9, pluralId: -1 })`, and the user repeats steps 2 to 4. If that fails too: remove the box (revert this task's commits), skip Task 9, and tell the user.

### Task 9: On to the next line after saving

**Files:**
- Modify: `src/lineEditor.js`, `src/crowdinBox.js`, `src/dialogue.js`, `src/dialogueUi.js`
- Test: `tests/lineEditor.test.js`, `tests/crowdinBox.test.js`, `tests/dialogue.test.js`

**Interfaces:**
- Consumes: `Box` and `lineEditor` (Task 8), `onLine` and its waiting (`opening`, `deferred`).
- Produces: `Box.holdFocus(node) -> release`: while held, focus that arrives in one of Crowdin's translation boxes goes back to `node`. A real press of the mouse in Crowdin releases it.

- [ ] **Step 1: Failing tests**

```js
// crowdinBox.test.js
test('held focus comes back from Crowdin\'s box, but not from its search field', …);
test('a real click in Crowdin lets go', …);
// dialogue.test.js
test('saved, and Crowdin moves on: the next line of the conversation opens, with the cursor in its box', …);
test('the next line skips closed branches, the same string again and shared lines', …);
test('the setting is off, or nothing was saved: it stays on the line', …);
test('after the last line it stays, or comes back if Crowdin has moved on', …);
test('Crowdin\'s own next string arrives late: the wanted line is opened once more', …);
test('while the next line opens, the box is read-only and the row is marked as opening', …);
test('saving in Crowdin\'s own box: the section follows Crowdin', …);
```

- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3: Implement** in this order after the user's save: hold the focus and remember the next line; wait for the saved event; if `movesOn()`, wait until Crowdin has left the string (at most 500 ms), then `onLine(next, true)`; one second later, if another string is selected, once more; release. The section doesn't draw Crowdin's string in between, as with other jumps.
- [ ] **Step 4:** Whole suite passes. Commit: `feat: saving in Dialogue goes on to the next line of the conversation`.
- [ ] **Step 5: The user tries it** after a reload: three lines in a row in both views, the last line of a conversation, one with a failed check, and one with "move to the next string" off.

### Task 10: Firefox, and the end

**Files:** `README.md`; fixes, each with a failing test first.

- [ ] **Step 1:** With the user, as a temporary add-on: everything in Task 7 and Task 9 step 5, and what the earlier plan left for Firefox: setup, jumps, playback, time to read the scripts, memory. Look closely at `CustomEvent` details crossing worlds, setting a React box's value, pointer dragging, and the scrolling list while texts arrive.
- [ ] **Step 2:** `README.md`: the new parts of the section under "Dialogue", a section "Side-by-Side" after it, and the three new messages ("Several strings are selected…", "Crowdin hasn't saved this yet…", "Complete the setup first…") in the table under "Messages".
- [ ] **Step 3:** Whole suite passes. Commit: `docs: Side-by-Side player and editing in the README`.
- [ ] **Step 4:** Final review of the branch, then superpowers:finishing-a-development-branch. The 2.1 release (version, signing, GitHub, Google Doc) waits for the user's word.
