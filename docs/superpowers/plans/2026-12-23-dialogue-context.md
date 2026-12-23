# Dialogue Context Panel Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A "Dialogue" section in Crowdin's right panel that shows the conversation around the selected string, in three languages, with playback, approval marks and one-click jumps.

**Architecture:** The game's compiled scripts give the structure. A light index is built once in short slices, and a full conversation is read only when shown. Crowdin gives the texts and approval. Pure modules (script file, index, conditions, strings, view) do the work and are tested in Node. A thin UI and a controller connect them to the page, and one tiny script in the page's own world calls Crowdin's page functions.

**Tech Stack:** Plain JavaScript (ES2020), Manifest V3 content scripts, Node 22 `node:test`.

**Spec:** `docs/2026-12-23-dialogue-context-design.md` (look and behavior: `docs/2026-12-23-dialogue-context-mockup.html`; where they differ, the spec wins)

## Global Constraints

- **No dependencies, no build step, no new permissions.** Tests use Node built-ins only.
- **Module pattern.** Each `src/*.js` file is an IIFE that registers `globalThis.CoMPL.<module>` and sets `module.exports` when `module` exists. A needed module is `NS.<module> || require('./<file>.js')`. `pageBridge.js` is the exception: it runs in the page's world and shares nothing.
- **Never touch the translation box.** Never type, save, submit or approve anything in Crowdin. Inserted controls are `tabindex="-1"` and call `preventDefault()` on `mousedown`, so the cursor stays where it was.
- **Text safety.** Text from Crowdin or the game goes in through `textContent` only.
- **Never call a line unused when we don't know.** Only the rule in Task 3 may produce `unused`.
- **No requests to Crowdin while the section is closed.**
- **The player must keep working** if anything in this feature fails. Every entry point from `main.js` is wrapped so an error is logged, not thrown.
- **Slices:** no new work over 50 ms at a time. Kept memory: about 60 MB, 100 MB at most.
- **Browsers:** `minimum_chrome_version` `"111"`; Firefox `strict_min_version` stays `128.0`.
- **Version stays 2.0** in the manifest. `tests/manifest.test.js` ties it to a published release, so the bump to 2.1 belongs to the release, which isn't part of this plan.
- **Wording** in quotation marks is exact.
- **Git.** Work on a branch, one commit per task, messages ending with the session's attribution line. Nothing is pushed.

## Review Focus

1. **Switching strings quickly while texts load.** A late answer must not draw the previous conversation. Test in Task 10.
2. **Crowdin answers with an error page or 403, or fails on the second page of results.** The structure stays, with "Couldn't load the texts" and "Try again"; nothing half-loaded counts as complete. Tests in Tasks 6 and 10.
3. **Menus that lead back to themselves**, directly or through another branch. Reading always ends, with "Back to the choices above". Test in Task 2.
4. **Texts with `<`, `&` or line breaks**, such as the orc's `<skřetí zvuky>`. Shown literally. Test in Task 9.
5. **Crowdin redraws its right panel** (view change, another file). The section comes back once, never twice. Test in Task 9.

---

## File Structure

```
CoM_MOTD_Crowdin_PL_Injector/
  manifest.json              + the page-world entry, minimum_chrome_version (Task 8)
  src/scriptFile.js          GOTHIC.DAT and OU.BIN reading, compact (Task 1)
  src/speakers.js            who speaks; its parser moves out (Task 1)
  src/dialogueIndex.js       structure of conversations, places, starts, links (Tasks 2, 3)
  src/triggerNotes.js        trigger descriptions as data, and the header wording (Task 3)
  src/conditionText.js       a script condition in words (Task 4)
  src/crowdinStrings.js      texts, status and Polish from Crowdin (Task 6)
  src/dialogueView.js        conversation + texts -> rows (Task 7)
  src/pageBridge.js          runs in the page's world (Task 8)
  src/lineJump.js            selects a string in Crowdin (Task 8)
  src/dialogueUi.js          draws the section (Task 9)
  src/dialogue.js            controller: selection, loading, clicks, playback (Task 10)
  src/crowdinPage.js         + right panel, row press, String ID search (Tasks 8, 9)
  src/main.js                + starts the index and the controller (Tasks 5, 10)
tests/
  helpers/makeDialogue.js    small made-up conversations as script files (Task 2)
  <module>.test.js           one per module
  realDialogue.test.js       against the installed game, skipped without it (Tasks 2 to 4)
```

`lineJump.js` and `dialogue.js` aren't in the spec's parts table. They keep `main.js` (337 lines) from growing.

## Shared types

```js
Person  = { name: string, instance: string, isHero: boolean }
Links   = { names: string[], sameAsLine: string|null, text: string }
          // Crowdin keys to try in order; the key of Marvin's line with the same text in the game; the game's Czech text
Wording = Array<string | Links>           // a condition in words, e.g. ['after ', links]
Place   = { id: string, kind: 'topic'|'trigger', fn: number, name: string }
Option  = { id: string, links: Links|null, when: Wording|null, steps: Step[] }   // links null: text built at run time
Step    = { t: 'line', key: string, who: Person|null, voice: number|null }
        | { t: 'choices', id: string, options: Option[] }
        | { t: 'oneOf', options: Array<{ when: Wording|null, steps: Step[] }> }  // one option: said only sometimes
        | { t: 'back' }      // to choices already shown
        | { t: 'topics' }    // back to the character's other topics
        | { t: 'end' }       // the conversation ends
Conversation = { place: Place, npc: Person|null, npcStarts: boolean, topic: Links|null, steps: Step[] }
CrowdinString = { id: string, key: string, fileId: string, en: string, cs: string, status: 'approved'|'translated'|'untranslated' }
```

Keys are compared after `trim().toUpperCase()`.

---

### Task 1: Compact script file reader

**Files:**
- Create: `src/scriptFile.js`, `tests/scriptFile.test.js`
- Modify: `src/speakers.js` (parser, `scriptArchives`, `encodingFor` move out), `src/main.js:103-115`, `manifest.json` (list the file before `speakers.js`), `tests/speakers.test.js`, `tests/realGame.test.js`

**Interfaces:**
- Consumes: `vdf.readArchiveIndex(blob)`, `vdf.readEntryBytes(blob, entry)`.
- Produces:
  - `scriptFile.T`, `.F`, `.OP` (type, flag and instruction constants; `OP` gains `RSR: 60, B: 75, BZ: 76`)
  - `scriptFile.parse(buf: ArrayBuffer, encoding?: string): Script`
  - `Script = { count, code: Uint8Array, type(i), flags(i), parent(i), address(i), name(i): string, value(i): string[]|number[]|null, indexOf(name): number, isFunction(i), isInstance(i), functionAt(address): number, endOf(address): number, walk(start, end, visit: (op, arg, index, at) => void) }`. Unknown name, function or address: `-1`.
  - `scriptFile.parseSubtitles(buf: ArrayBuffer, encoding?): Map<string, string>` (upper-case line key without `.WAV` → text)
  - `scriptFile.scriptArchives(candidates)`, `scriptFile.encodingFor(archiveName)` (moved unchanged)
  - `scriptFile.load(archives): Promise<{ script: Script, subtitles: () => Promise<Map<string,string>|null> } | null>` (first archive that has `GOTHIC.DAT`)
  - `speakers.analyze(script: Script, opts)`; its result also has `personAt(symbolIndex): Person|null` and `voiceAt(symbolIndex): number|null`

- [ ] **Step 1: Write the failing tests** in `tests/scriptFile.test.js`, using `buildScenario()` and `encode1250` from the helpers

```js
test('names, values and lookup', () => {
  const s = scriptFile.parse(bytes.buffer, 'windows-1250');
  const hero = s.indexOf('PC_HERO');
  assert.equal(s.name(hero), 'PC_HERO');
  assert.equal(s.indexOf('NO_SUCH_NAME'), -1);
  assert.deepEqual(s.value(s.indexOf('VOICE_CEZARY_ZAK')), [18]);
  assert.ok(Array.from({ length: s.count }, (_, i) => s.value(i)).some(v => v && v[0] === 'Měšťan'));
});
test('functions: address, lookup by address, end of the body', () => {
  const s = scriptFile.parse(bytes.buffer), fn = s.indexOf('B_FREDRIK_HELPER');
  assert.equal(s.isFunction(fn), true);
  assert.equal(s.functionAt(s.address(fn)), fn);
  const ops = []; s.walk(s.address(fn), s.endOf(s.address(fn)), op => ops.push(op));
  assert.equal(ops.at(-1), scriptFile.OP.RSR);
});
test('a truncated file is an error, not a crash later', () => {
  assert.throws(() => scriptFile.parse(bytes.slice(0, 200).buffer), /Not a compiled script file/);
});
test('subtitles: the text and the line name of each entry', () => {
  // makeOu([[text, 'DIA_X_15_01.WAV'], …]) is written in this test file from the format in Step 3
  const m = scriptFile.parseSubtitles(makeOu([['Říkám ti to.', 'DIA_X_15_01.WAV']]).buffer, 'windows-1250');
  assert.equal(m.get('DIA_X_15_01'), 'Říkám ti to.');
});
```

In `tests/speakers.test.js`, replace `speakers.parseDat` with `scriptFile.parse`, move the `scriptArchives` and `encodingFor` tests to the new file, and drop the test `parseDat reads symbols…`. Add:

```js
test('people and voices by symbol', async () => {
  const s = scriptFile.parse(scenarioBytes().buffer, 'windows-1250'), map = await speakers.analyze(s);
  assert.equal(map.personAt(s.indexOf('NONE_2_ALBYN')).name, 'Albyn');
  assert.equal(map.voiceAt(s.indexOf('NONE_2_ALBYN')), 18);
  assert.equal(map.personAt(s.indexOf('C_NPC')), null);
});
```

- [ ] **Step 2: Run** `node --test tests/scriptFile.test.js tests/speakers.test.js`. Expected: FAIL, cannot find `scriptFile.js`.

- [ ] **Step 3: Implement `scriptFile.js` and adapt `speakers.js`**
  - The file has 239,342 symbols (88,456 of them unnamed literals, whose names start with the byte `0xFF`) and 11.2 MB of code. Keep the file's bytes, plus typed arrays for type, flags, parent, address, and the offsets of the name and value. Decode names and values when asked.
  - `indexOf` uses a `Map` built without the unnamed literals; the first symbol with a name wins.
  - Subtitles: `OU.BIN` is a ZenGin "BinSafe" archive. For each `zCEventMessage 0 ` marker, skip to just after the next `]`, then read typed values: type byte `1`, `9` or `16` is followed by a 16-bit length and that many bytes (type `1` is text); other types have fixed sizes `{2:4, 3:4, 4:1, 5:2, 6:4, 7:12, 8:4, 17:4, 18:4}`; anything else ends the entry. The first two texts are the subtitle and the line name.

- [ ] **Step 4: Run** `npm test`. Expected: all pass, including `real scripts: speakers of known lines` with its numbers unchanged.

- [ ] **Step 5: Commit** `refactor: compact script file reader shared by speakers and dialogue`

---

### Task 2: Read a conversation's structure

**Files:**
- Create: `src/dialogueIndex.js`, `tests/helpers/makeDialogue.js`, `tests/dialogueIndex.test.js`, `tests/realDialogue.test.js`
- Modify: `manifest.json` (after `speakers.js`)

**Interfaces:**
- Consumes: `Script`, `speakers.analyze` result.
- Produces:
  - `dialogueIndex.readFunction(script, fn): Node[]`, where `Node = {t:'say', key, speaker: number} | {t:'add', fn, text: string|null, textName: string|null} | {t:'clear'} | {t:'stop'} | {t:'call', fn} | {t:'next', npc: number} | {t:'if', at: number, then: Node[], else: Node[]}`. `text` null: built at run time. `at`: position of the jump, for the condition.
  - `dialogueIndex.readSteps(ctx, fn, npc: number): Step[]` with `ctx = { script, people, wording: (fn, at, negate) => Wording|null, links: (node) => Links|null }`. In this task's tests `wording` returns `null` and `links` returns `{names: [], sameAsLine: null, text}`.
  - Test helper `createDialogueWorld()` with `npc(name, display, voice)`, `variable(name)`, `topic(name, {npc, text, important, body, condition})`, `fn(name, body)`, `script()`, and body items `say(speaker, key)`, `add(text, fnName)`, `clear()`, `stop()`, `call(fnName)`, `next(npcName)`, `iff(condition, then, else?)`, `ret()`, `set(variable, number)`. It builds on `createDatBuilder` and patches jump addresses, laid out as the compiler does: `BZ else; then…; B end; else…; end`, and plain `BZ end; then…; end` without an else.

- [ ] **Step 1: Write the failing tests.** `shape(steps)` in the test file prints steps compactly: a line as its key's last number, `{choices: {text: shape}}`, `{oneOf: [shape]}`, and the names of the other steps.

```js
test('lines in order, then the end', …);                       // ['01', '02', 'end'] for say, say, stop
test('no stop and no choices: back to the topics', …);          // ['01', 'topics']
test('choices keep the order of the script', …);                // {choices: {Ano: […], Ne: […]}}
test('if with lines on both sides: one of these', …);           // ['01', {oneOf: [['02'], ['03']]}, '04', 'topics']
test('if without else: said only sometimes', …);                // [{oneOf: [['02']]}, 'topics']
test('else-if chains are one flat group of three', …);          // {oneOf: [['01'], ['02'], ['03']]}
test('an early return makes the rest the other side', …);       // iff(c, [say 01, ret]), say 02 -> {oneOf: [['01', 'topics'], ['02', 'topics']]}
test('an if around a choice puts its condition on the choice, not a group', …);
test('an if without lines or choices leaves nothing behind', …);
test('two adds of one function with different texts are two options', …);
test('a branch that does not clear the menu goes back to the choices', …);   // option steps end in 'back'
test('two menus that lead to each other end in back', …);                    // terminates; second visit is 'back'
test('branches that end with the same lines rejoin after the choices', …);   // [{choices: {A: ['02'], B: ['03']}}, '09', 'end']
test('a helper function is read in place; one that calls itself is read once', …);
test('next() changes who "self" is until the function ends', …);             // who.name of the following line
```

- [ ] **Step 2: Run** `node --test tests/dialogueIndex.test.js`. Expected: FAIL, cannot find `dialogueIndex.js`.

- [ ] **Step 3: Implement `readFunction`.** The scripts have no backward jumps (81,199 conditional jumps checked), so the code can be read as nested ifs. `L` is the list of instructions with jump targets turned into positions:

```js
function read(L, from, to) {
  const out = [];
  for (let k = from; k < to;) {
    const o = L[k];
    if (o.op === OP.RSR) { out.push({ t: 'ret' }); return out; }
    if (o.op === OP.BZ) {                       // jumps to `target` when the condition is false
      const last = L[o.target - 1];
      const hasElse = last.op === OP.B && last.target >= o.target;
      const end = hasElse ? Math.min(last.target, to) : o.target;
      out.push({ t: 'if', at: o.at, then: read(L, k + 1, hasElse ? o.target - 1 : o.target), else: hasElse ? read(L, o.target, end) : [] });
      k = end;
    } else if (o.op === OP.B) k = o.target;
    else { const n = eventOf(L, k); if (n) out.push(n); k++; }
  }
  return out;
}
```

  Then, wherever one side of an `if` always returns and more nodes follow it, move those nodes to the end of the other side, and drop the `ret` nodes. `eventOf` recognizes `AI_OUTPUT`, `INFO_ADDCHOICE`, `INFO_CLEARCHOICES`, `AI_STOPPROCESSINFOS`, `TRIA_NEXT` and calls to other functions. A choice's text can be a longer expression, so its function is the push right before the call, and its text is a constant only when the push before that is one.

- [ ] **Step 4: Implement `readSteps`.** Keep `menu`, the options on offer. Rules:
  1. `say` adds a line; `clear` empties the menu; `add` appends an option; `call` is read in place.
  2. An `if` where either side says something becomes `oneOf` with only the sides that do. An else side that is just another such `if` joins the same group. Options added inside go to the menu with that side's wording.
  3. An `if` that only adds options gives them its wording. Any other `if` disappears.
  4. At the end: `stop` seen → `end`. Else a menu this function added to → `choices`. Else a menu left as it was → `back`. Else `topics`.
  5. A menu with the same options (function and text) as one already shown in this conversation is `back`.
  6. After reading two or more options, move their longest common ending behind the `choices` step if it contains a line or choices. A `back` and the menu it refers to count as equal here; keep the full one.

- [ ] **Step 5: Run** `node --test tests/dialogueIndex.test.js`. Expected: PASS.

- [ ] **Step 6: Add the installed-game test** in `tests/realDialogue.test.js` (find the game as `realGame.test.js` does; skip without it):

```js
// function MOLERATGUARDS_CUTSCENECHOICES_INFO
assert.deepEqual(choices.options.map(o => o.links.text),
  ['Krysokrti jsou ohrožený druh!', 'Nechte toho chudáka na pokoji.', 'Opečme si ho! (Tasit zbraň)']);
assert.deepEqual(choices.options.map(o => o.steps.filter(s => s.t === 'line').length), [8, 5, 2]);
assert.ok(choices.options.every(o => o.steps.at(-1).t === 'end'));
// function DIA_KURT_Q104_JORN_INFO: four lines, the second by Marvin, then 'topics'
```

- [ ] **Step 7: Run** `npm test`. Expected: PASS. **Commit** `feat: read a conversation's structure from the game scripts`

---

### Task 3: Index: places, starts, links and trigger descriptions

**Files:**
- Create: `src/triggerNotes.js`, `tests/triggerNotes.test.js`
- Modify: `src/dialogueIndex.js`, `tests/dialogueIndex.test.js`, `tests/realDialogue.test.js`, `manifest.json`, the design (link)
- Delete: `docs/2026-12-23-trigger-descriptions.json` (its data moves to `src/triggerNotes.js`, so there is one copy; point the design's link there)

**Interfaces:**
- Consumes: Task 2.
- Produces:
  - `dialogueIndex.build(script, people, { subtitles?: Map, notes, now?, yieldFn?, sliceMs = 30 }): Promise<DialogueIndex>`
  - `DialogueIndex = { status(key): Status, places(key): Place[], conversation(place): Conversation, placeByText(text): Place[], questTitle(code): string|null, stats: { topics, lines, longestSliceMs } }`
  - `Status = 'conversation'|'trigger'|'unused'|'unknown'|'unplaced'|'missing'|'other'`
  - `triggerNotes.functions`, `.lines`, `.startedByLevel` (same shape as the JSON)
  - `triggerNotes.header(fnName, questTitle: (code) => string|null): { text: string, quest: string|null, name: string }`
  - `triggerNotes.lineNote(key): string|null`

- [ ] **Step 1: Write the failing tests**

```js
// index, with made-up scripts
test('a line in a topic has one place: the topic', …);                    // places[0].kind 'topic', id = the topic's name
test('a line in a choice branch belongs to the topic that offers it', …);
test('a helper used by three topics gives three places', …);
test('a choice is found by its constant, <branch>_Choice and <line>_Choice', …);
test('a topic text is found as <topic>_Description, then <topic>_Choice', …);
test('links: names in order, and Marvin\'s line with the same text', …);
  // unnamed 'Ano.' whose branch says DIA_X_15_01 = 'Ano.' -> { names: ['DIA_X_YES_CHOICE', 'DIA_X_CHOICE'], sameAsLine: 'DIA_X_15_01', text: 'Ano.' }
test('a named constant drops DIALOG_ before SVM_', …);                    // DIALOG_SVM_COMMON_NO -> SVM_COMMON_NO
test('the topic of a character who speaks first: npcStarts, topic null', …);   // C_INFO.IMPORTANT = 1
// statuses
test('unused: only in a function named …UNUSED…', …);
test('unused: a DIA_, TRIA_ or FINALBOARD_ function that nothing starts', …);
test('unknown: another function that nothing starts', …);
test('a line said both in an unused and a used function is not unused', …);
test('started: called, passed on, in an object\'s data, or named in a text', …);   // text 'EVT_BED' starts EVT_BED_S1
test('started: <cutscene>_START and _FINISH when a started function uses the cutscene', …);
test('started: everything KM_PERFRAME calls', …);
test('started: functions in startedByLevel', …);
test('missing: DIA_New_Line_15_01; unplaced: DIA_New_Choice; other: ITFO_APPLE_Name', …);
test('build gives the page a turn: no slice over sliceMs by much', …);     // fake now(), counts yieldFn calls
// trigger notes
test('a described function: its text, quest and name', …);
  // header('EVENTSMANAGER_FAQ001', …) and header('KQ406_FINISHCUTSCENE_START', c => c === 'KQ406' ? 'T' : null) -> quest 'T', text 'Cutscene: Grayson finds Anskar alive'
test('general headers for functions without a description', …);
  // NEW_CUTSCENE_X, NEW_THING_START -> 'Cutscene'; NEW_BED_S1 -> 'Not in a conversation: said while using an object'
  // ZS_NEW -> "Not in a conversation: part of a character's routine"; NEW_THING -> 'Not in a conversation'
test('a note for a single line, whatever its case', …);   // dia_marvin_mg103_start_15_01 -> 'A flash of light at the start of the lesson'
```

- [ ] **Step 2: Run** `node --test tests/dialogueIndex.test.js tests/triggerNotes.test.js`. Expected: FAIL.

- [ ] **Step 3: Implement**
  - Read each function once with `walk`, keeping only: line keys, choices (function, text symbol), called functions, pushed functions, pushed instances, pushed name-like texts (`/^[A-Z][A-Z0-9_]{4,}$/i`).
  - Starts, followed until nothing is added: the information function of every `C_INFO`; functions in any instance's data; names in texts, also with `_START _END _S1 _01 _FUNC _STOP`; for a pushed instance `X`, `X_START _APPLY _FINISH _END _STOP _PREPARE`; `ZS_…`; `…_S<digit>`; names starting with `STARTUP_ INIT_ REGISTER PLAYER_ G_ FOCUSNAMES B_`; `KM_PERFRAME`; `startedByLevel`.
  - A place is a topic, or a started or described function outside topics that no other such function calls. `Place.id` is its name.
  - Quest code in a function name: `/(?:^|_)((?:SQ|QA|QM|KQ|CQ|GQ|FAQ|FMQ|MG|Q)\d{3})(?=_|[A-Z]|$)/`; its title is the constant `TOPIC_<code>`.
  - A key ending in `_<digits>_<digits>` that the scripts lack is `missing`; ending in `_Choice` or `_Description`, `unplaced`; else `other`. `placeByText` compares a choice text exactly, for `unplaced` strings.
  - Compare `sameAsLine` with the subtitles during the build, then let the subtitles go.

- [ ] **Step 4: Add installed-game checks** to `tests/realDialogue.test.js`: `stats.topics === 8583`; `stats.lines` within 38,000–39,500; lines with status `unused` within 3,200–3,700; `unknown` at most 20; topics containing a `oneOf` with two or more options within 1,300–1,600; every function in `triggerNotes.functions` exists; every started function outside conversations that says something has a description; the topic `DIA_KURT_SQ116_START` has the text "Psal jsi o nějakým návrhu." and choices inside a choice; build under 3 s.

- [ ] **Step 5: Run** `npm test`. Expected: PASS. **Commit** `feat: find where a line is used and what starts it`

---

### Task 4: Conditions in words

**Files:**
- Create: `src/conditionText.js`, `tests/conditionText.test.js`
- Modify: `src/dialogueIndex.js` (passes `wording`), `tests/realDialogue.test.js`, `manifest.json` (before `dialogueIndex.js`)

**Interfaces:**
- Consumes: `Script`, `Links`, and from the index: `topicLinks(infoIndex): Links|null`, `sources(variable): Array<{ fn: number, value: number|null, always: boolean, links: Links|null }>`.
- Produces: `conditionText.create({ script, people, topicLinks, sources, questTitle }): (fn: number, at: number, negate: boolean) => Wording|null`.

- [ ] **Step 1: Write the failing tests.** `say(cond, negate)` builds a one-`if` function and joins the wording, printing links as `“text”`.

```js
const CASES = [ // condition, in words, negated
  [knows('DIA_KURT_HELLO'), 'after “Ahoj”', 'before “Ahoj”'],
  [knows('DIA_KURT_SILENT'), 'after an earlier conversation with Kurt', 'before an earlier conversation with Kurt'],
  [flag('KURT_SAIDYES', 1), 'after “Ano.”', 'before “Ano.”'],          // set to 1 only in that choice's branch
  [flag('KURT_SAIDYES', 0), 'before “Ano.”', 'after “Ano.”'],
  [items('ITMI_GOLD', '>=', 10), 'if you have 10 gold', "if you don't have 10 gold"],
  [items('ITWR_LETTER', '>=', 1), 'if you have Dopis', "if you don't have Dopis"],
  [quest('MIS_SQ116', 2), 'quest “Nabídka” completed', 'quest “Nabídka” not completed'],
  [guild('GIL_MIL'), 'if Marvin is in the city guard', 'if Marvin is not in the city guard'],
  [armor('GIL_SLD'), 'if Marvin is wearing Araxos armor', "if Marvin isn't wearing Araxos armor"],
  [dead('BLAKE'), 'if Blake is dead', 'if Blake is alive'],
  [chapter('>=', 4), 'from chapter 4', 'before chapter 4'],
  [time(19, 4), 'between 19:00 and 4:00', 'between 4:00 and 19:00'],
  [random(), 'at random', 'at random'],
  [lastAmbient(), 'a different answer each time', 'a different answer each time'],
  [and(dead('BLAKE'), chapter('==', 4)), 'if Blake is dead and in chapter 4', 'if Blake is alive or not in chapter 4'],
];
test('a flag set in two places, counted, or set outside conversations: null', …);
test('a flag set only under a condition: "after" is shown, "before" is null', …);
test('one unreadable part makes the whole condition null', …);
test('a condition that reads past the start of the function: null, no crash', …);
```

- [ ] **Step 2: Run** `node --test tests/conditionText.test.js`. Expected: FAIL.

- [ ] **Step 3: Implement.** Facts the code needs:
  - Read backward from the instruction before the jump. A binary operator's **left** side is on top of the stack: read the left operand first, then the right one before it. Call arguments are pushed in order, so read the last one first.
  - Operators: `7 <`, `8 >`, `11 ||`, `12 &&`, `15 <=`, `16 ==`, `17 !=`, `18 >=`, `32 !`, `0 + 1 - 2 * 3 /`. Writes: `9 =`, `19 +=`, `20 -=` (target on top, value below).
  - A script function's argument count is the number of leading `push parameter; assign` pairs in its body. Engine functions: `NPC_KNOWSINFO 2, NPC_HASITEMS 2, NPC_ISDEAD 1, NPC_GETDISTTOWP 2, NPC_GETDISTTONPC 2, NPC_GETTALENTSKILL 2, NPC_ISINSTATE 2, NPC_GETTRUEGUILD 1, NPC_ISPLAYER 1, NPC_CHECKINFO 2, NPC_REFUSETALK 1, NPC_ISNEAR 2, NPC_GETEQUIPPEDARMOR 1, NPC_HASEQUIPPEDARMOR 1, HLP_RANDOM 1, HLP_GETINSTANCEID 1, HLP_ISVALIDNPC 1, HLP_STRCMP 2, HLP_ISITEM 2, WLD_ISTIME 4, WLD_GETDAY 0`. Any other: null.
  - Quest state: `LOG_GETSTATUS(MIS_<code>)`, `0` not started, `1` in progress, `2` completed, `3` failed. Guild: `NPC_GETTRUEGUILD(...)` or `C_NPC.GUILD` against `GIL_MIL` city guard, `GIL_SLD` Araxos, `GIL_DJG` Vlčí synové, `GIL_NONE` no guild. Armor: `NPC_HASGUILDARMOREQUIPPED(npc, guild)`. Chapter: `KAPITEL`. Small talk: `NPC_GETLASTAMBIENT`. Random: `HLP_RANDOM`, or a variable whose name contains `RND` or `RANDOM`.
  - Item and character names: the first `C_ITEM.NAME` / `C_NPC.NAME` text their instance sets.
  - `always` means the write isn't inside any `if` of its function. A bare value means "is not 0".

- [ ] **Step 4: Add the installed-game check:** of the conditions that decide a line or a choice in reachable conversations, at least 4,000 of about 8,240 have a wording, and none contains `undefined`, `null` or an all-capitals name with an underscore.

- [ ] **Step 5: Run** `npm test`. Expected: PASS. **Commit** `feat: say when a line or choice appears`

---

### Task 5: Build the index in the page and measure it

The spec's risk 2, settled before any panel exists.

**Files:** Modify `src/main.js` (`loadSpeakers`).

**Interfaces:**
- Consumes: `scriptFile.load`, `speakers.analyze`, `dialogueIndex.build`.
- Produces: `loadScripts(candidates, token)` in `main.js`, which sets `speakerMap`, then `dialogueIdx` (null until ready).

- [ ] **Step 1: Implement.** Speakers show as soon as they're known; the index follows. Log `dialogue index: <topics> topics (<ms> ms, longest slice <ms> ms)`. An index failure logs a warning and leaves the player as it is.
- [ ] **Step 2: Run** `npm test`. Expected: PASS.
- [ ] **Step 3: Measure in Chrome and Firefox.** Ask the user to reload the extension and the Crowdin tab. Read the log line, and compare the tab's memory with version 2.0 (Chrome: Task Manager; Firefox: `about:processes`). Expected: longest slice at most 50 ms, at most 100 MB more. If either fails, make slices shorter or drop what's kept before going on; record the numbers in the design under "Facts".
- [ ] **Step 4: Commit** `feat: build the dialogue index in the page`

---

### Task 6: Strings from Crowdin

**Files:** Create `src/crowdinStrings.js`, `tests/crowdinStrings.test.js`. Modify `manifest.json` (after `polishText.js`).

**Interfaces:**
- Consumes: `polishText.readCsrfToken`, `PROJECT_ID`, `TARGET_LANGUAGE_ID`; a Polish service with `get(id): Promise<{text}>`.
- Produces:
  - `crowdinStrings.create({ fetchFn, cookieFn, polish, now = Date.now }): Strings`
  - `Strings = { load(prefixes: string[], { force? }): Promise<void>, get(key): CrowdinString|null, byId(id): CrowdinString|null, findCzech(text): Promise<CrowdinString[]>, refresh(id): Promise<void>, polishOf(id): Promise<string|null>, listPage(params: object, page: number): Promise<CrowdinString[]> }`
  - `crowdinStrings.prefixesFor(keys: string[]): string[]`
  - `crowdinStrings.resolve(links: Links, get): CrowdinString|null` (linking rules 1 to 4: `names` in order, then `sameAsLine`)

- [ ] **Step 1: Write the failing tests** with a fake `fetchFn` that records requests

```js
test('the request: every field the spec lists, form-encoded, with both headers', …);
  // file_id 'all', filter '0'… exactly as in the spec's "Crowdin" facts; X-Csrf-Token from the cookie; page '1'
test('status: approved, translated, untranslated', …);     // is_fully_approved, is_fully_translated
test('a full page of 100 is followed by the next page', …);
test('if page 2 fails, load rejects and the prefix is not marked as loaded', …);
test('a page that is not JSON, and a 403, reject', …);
test('a loaded prefix is not requested again for five minutes; force asks again', …);
test('two loads of one prefix at the same time share a request', …);
test('findCzech returns only _Choice and _Description strings with exactly that text', …);
test('Polish: at most four requests at a time, each string once', …);
test('prefixesFor: one per conversation', …);
  // ['DIA_Kurt_Q104_Jorn_701_01', 'DIA_Kurt_Q104_Jorn_15_02', 'DIA_Kurt_Q104_Jorn_Description'] -> ['DIA_Kurt_Q104_Jorn']
test('resolve: the first name that exists, else the same line, else null', …);
```

- [ ] **Step 2: Run** `node --test tests/crowdinStrings.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement.** `POST /backend/phrases`. A prefix is a key without its trailing number groups, `_Choice` or `_Description`; drop a prefix that starts with another one in the list.
- [ ] **Step 4: Run** `npm test`. Expected: PASS. **Commit** `feat: load a conversation's strings and approval from Crowdin`

---

### Task 7: From conversation to rows

**Files:** Create `src/dialogueView.js`, `tests/dialogueView.test.js`. Modify `manifest.json`.

**Interfaces:**
- Consumes: `Conversation`, `Status`, `triggerNotes.header`/`lineNote`. `input.resolve` is `crowdinStrings.resolve` plus what the controller found by linking rule 5.
- Produces: `dialogueView.build(input): View`
  - `input = { conversation: Conversation|null, status: Status, get, resolve: (links: Links) => CrowdinString|null, polish: (id) => string|undefined, selectedId: string|null, toggled: Map<optionId, boolean>, places: { index, count }, questTitle }`
  - `View = { header: { title: string, detail: string, place: {index, count}|null }, rows: Row[], message: string|null, needPolish: string[] }`. `needPolish`: IDs the warning needs, whether or not they're visible.
  - `Row = { kind: 'line', key, id, who, en, cs, pl, status, indent, selected, chip: string|null, note: string|null, voice, loading } | { kind: 'choice', optionId, id, en, cs, pl, status, indent, selected, open: boolean|null, summary: string|null, warning: string|null, gameText: string|null } | { kind: 'label', text, indent } | { kind: 'group', id, text, allOpen, indent }`. `open` null: no arrow. `gameText` set: unlinked, dimmed, not clickable.
  - `dialogueView.sameText(a, b): boolean`, `dialogueView.wording(when, resolve): string` (a linked text is Crowdin's current Czech, else the game's)

- [ ] **Step 1: Write the failing tests**

```js
test('only the branch with the selected string is open at first', …);
test('the user\'s own opening and closing wins over that', …);
test('a closed branch: "+4 lines, 4 not approved"; all approved: "+4 lines"; one: "+1 line"', …);
test('an open branch starts with the spoken line; same string: chip "Same as choice string"', …);
test('choice and line are two strings: two ids, no chip', …);
test('the selected string marks both the choice and its spoken line', …);
test('a lone choice has no arrow and its line is not indented', …);
test('labels: "Marvin can answer", "After either answer", "Conversation ends", "Back to Kurt\'s other topics", "Back to the choices above"', …);
test('one of these: "One of these, depending on the game", then a condition or "or" between', …);
test('a single conditional group: its condition, else "Only sometimes, depending on the game"', …);
test('"a different answer each time" once for the group', …);
test('a condition on a choice shows above the choice', …);
test('indent stops growing at four levels', …);
test('two different characters with one name are numbered', …);       // 'Zvědavý strážný 1', 'Zvědavý strážný 2'
test('header: "Kurt" with the topic, or "Kurt starts this conversation", or the trigger and its quest', …);
test('messages per status', …);
  // unused 'Seemingly unused in-game', unknown 'Trigger not found', unplaced "Couldn't place this choice",
  // missing "Not in your game's scripts", other 'Not part of a conversation'
  // unused and unknown still show their conversation; the others show no rows
test('an unlinked choice shows the game\'s text', …);
// sameText: brackets, punctuation and case don't count
assert.ok(sameText("Let's roast it! (Draw your weapon)", "let's roast it"));
assert.ok(!sameText('Opečme si ho!', 'Tak si ho opečeme.'));
test('warning "Czech wording differs from the spoken line" only if English and Polish match and Czech does not', …);
test('no warning while Polish is unknown; its ids are in needPolish', …);
test('no warning when English differs, and needPolish stays empty', …);
```

- [ ] **Step 2: Run** `node --test tests/dialogueView.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** as pure functions. The spoken line a choice is compared with is the branch's first line by Marvin.
- [ ] **Step 4: Run** `npm test`. Expected: PASS. **Commit** `feat: turn a conversation into rows`

---

### Task 8: Select a line in Crowdin

**Files:**
- Create: `src/pageBridge.js`, `src/lineJump.js`, `tests/pageBridge.test.js`, `tests/lineJump.test.js`
- Modify: `src/crowdinPage.js`, `tests/crowdinPage.test.js`, `manifest.json`, `tests/manifest.test.js`

**Interfaces:**
- Produces:
  - `pageBridge.js`: listens on `document` for `com-motd-pl:call` with a JSON text `{ id, method, arg }`, answers `com-motd-pl:reply` with `{ id, ok, value }`. Methods: `openFile(fileId)`, `goPage(n)`, `listParams()`. Any other name, or a missing Crowdin function: `ok: false`. JSON text crosses between the worlds in both browsers; objects don't in Firefox.
  - `lineJump.createBridge(doc, { timeoutMs = 3000 }): { call(method, arg?): Promise<any> }` (rejects on `ok: false` or timeout)
  - `lineJump.create({ doc, page: crowdinPage, bridge, strings, wait, onFail }): { jump(string: CrowdinString): Promise<'row'|'page'|'search'|'failed'|'superseded'> }`
  - `crowdinPage.pressRow(doc, id): boolean`, `.openFileId(doc): string|null` (null in "All Strings"), `.searchById(doc, id): boolean`, `.stringUrl(id): string`

- [ ] **Step 1: Write the failing tests** with small fakes, as in `crowdinPage.test.js`

```js
test('normal view: mousedown on #phrase_<id>', …);
test('Side-by-Side: mousedown, mouseup, click on the row\'s translation cell', …);
test('a row in the list is pressed at once, without the bridge', …);            // 'row'
test('another file: openFile, find the page, goPage, press', …);                // 'page'
test('the page is found with the user\'s own filter and order, at most eight pages', …);
test('not on eight pages, or a bridge failure: the String ID search', …);       // 'search'
test('nothing worked: onFail gets the string\'s address', …);                   // 'failed'
test('a newer jump cancels an older one at its next step', …);                  // 'superseded', and nothing pressed
test('the bridge calls only its three methods', …);
```

  In `tests/manifest.test.js`: the first entry lists every `src` file except `pageBridge.js`; a second entry has the same `matches`, `js: ['src/pageBridge.js']`, `world: 'MAIN'`, `run_at: 'document_idle'`; `minimum_chrome_version` is `'111'`; still no permissions. Also: no `src` file contains `innerHTML`.

- [ ] **Step 2: Run** `node --test tests/lineJump.test.js tests/pageBridge.test.js tests/crowdinPage.test.js tests/manifest.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** as the spec's "Selecting a line". Page functions: `crowdin.plugins.open_file.changeFile`, `crowdin.phrases.go_page` (from 1), `crowdin.phrases.buildPhrasesRequestParams`. After opening a file or page, wait up to 5 s for the row. The search sets `#editor_search_bar`, then sends `input` and an Enter key press.
- [ ] **Step 4: Run** `npm test`. Expected: PASS. **Commit** `feat: select a string in Crowdin from the extension`

---

### Task 9: Draw the section

**Files:** Create `src/dialogueUi.js`, `tests/dialogueUi.test.js`, `tests/helpers/fakeDom.js`. Modify `src/crowdinPage.js`, `manifest.json`.

**Interfaces:**
- Consumes: `View`.
- Produces:
  - `crowdinPage.findRightPanel(doc): { tabs: Element, panes: Element }|null` (`#right-panel-tab-list`, `#right_panel .tab-content`)
  - `dialogueUi.create(doc, handlers): { mount(panel), unmount(), readonly visible: boolean, render(view, { playingKey, failed, notice }), setTheme('light'|'dark') }`
  - `handlers = { onLine(id), onPlay(key, voice), onToggle(optionId), onToggleAll(groupId, open), onPlace(delta), onVisible(visible), onRowsShown(ids: string[]), onAction(id) }`
  - Settings kept by the UI in `localStorage` under `CoM_MOTD_PL.dialogue`: `{ layout: 'columns'|'stacked'|'auto', langs: { en, cs, pl } }`. Default `auto`, all on.
  - Test helper `fakeDom()`: a document with `createElement`, `append`, `remove`, `attachShadow`, `textContent`, `className`, `addEventListener`/`dispatch`, attributes, and `querySelector` for `#id`, `.class` and tag.

- [ ] **Step 1: Write the failing tests**

```js
test('text is shown literally', …);                    // en '<b>&amp;\n' ends up as that exact textContent, with no child elements
test('mount twice, or after Crowdin rebuilt its tabs: one icon and one pane', …);
test('opening another Crowdin tab hides our pane; opening ours hides theirs', …);   // onVisible(false) / onVisible(true)
test('the last language cannot be turned off', …);
test('layout and languages survive a new create()', …);
test('Auto: columns from 440 px, stacked below', …);
test('mousedown on any control is prevented', …);
test('a click on a row calls onLine; on a dimmed choice it does not', …);
test('a redraw keeps the clicked row where it was', …);   // the scroll position changes by the row's shift
```

- [ ] **Step 2: Run** `node --test tests/dialogueUi.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement.** Take the look (spacing, icons, colors, columns, chips) from the mockup file's CSS and markup. Follow `playerUi.js` for the shadow root, `noFocus` and themes. Approval symbols on the right: green check, blue square, red mark. Row visibility for Polish comes from an `IntersectionObserver`.
- [ ] **Step 4: Run** `npm test`. Expected: PASS. **Commit** `feat: the Dialogue section`

---

### Task 10: Connect everything

**Files:** Create `src/dialogue.js`, `tests/dialogue.test.js`. Modify `src/main.js`, `manifest.json`.

**Interfaces:**
- Consumes: everything above; `playback.createPlaybackEngine`, `voiceIndex.readEntry`, `audio.decodeAudio`, `util.createLatestGuard`.
- Produces: `dialogue.create({ ui, strings, jump, engine, loadAudio: (key, voice) => Promise<Decoded|null>, onPlay }): { setString({ key, stringId }), setIndex(index|null), setNotice(notice|null), setVisible(boolean), pause() }`. `notice = { message, actions? }` in the player's status format.

- [ ] **Step 1: Write the failing tests** with a recording fake `ui` and hand-resolved promises

```js
test('nothing is requested while the section is closed; opening it loads', …);
test('structure and speakers show before the texts', …);
test('a late answer for the previous string draws nothing', …);
test('the texts fail: the structure stays, "Couldn\'t load the texts", and "Try again" loads', …);
test('moving to another line of the open conversation keeps it, and its opened branches', …);
test('the string just left is requested again', …);
test('a shared line opens at the conversation already shown, else at place 1; ‹ › switches', …);
test('a click on a line of place 5 stays in place 5', …);
test('an unplaced choice is looked up by its Czech text', …);           // index.placeByText
test('an unlinked choice is looked up once with findCzech', …);         // linking rule 5
test('Polish is asked for shown rows and for the warning, nothing else', …);
test('playing a line pauses the player; onPlay of the player pauses the section', …);
test('several voices: the voice of the character who says it here', …);
test('a failed jump shows "Couldn\'t open this line" with a normal link to the string', …);
test('no index: the notice with its action; no scripts: "The game\'s script file is missing"', …);
```

- [ ] **Step 2: Run** `node --test tests/dialogue.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement `dialogue.js`, then wire `main.js`:** mount from `sync()` when the panel exists, pass the current string, the theme, the index from Task 5, and the setup notice. Its own engine; starting either engine pauses the other.
- [ ] **Step 4: Run** `npm test`. Expected: PASS. **Commit** `feat: show the conversation around the selected string`

---

### Task 11: Live checks and documentation

**Files:** Modify `README.md`, the design (results), and whatever the checks turn up (test first).

- [ ] **Step 1: The user's check of unsaved text** (spec, risk 1). First, before the other checks. Ask the user to type an unsaved change in any string, click a line in the section that's in the same file, then repeat with a line in another file. Expected: the same as clicking a string or file in Crowdin itself. If text is lost without Crowdin asking, add a confirmation before a jump to another file (test first in `lineJump.test.js`).
- [ ] **Step 2: Check in Chrome, both views,** without typing in the translation box: a jump on the same page, to another page, to another file, and under a filter that hides the line; the molerat scene; Kurt's proposal (`DIA_Kurt_SQ116_Start_15_01`); `DIA_Kurt_GQ001_AnyInformationJorn_701_01` (one choice with two texts); an orc line with `<skřetí zvuky>`; `EVENTSMANAGER_Q207`'s remarks with their notes; an unused line; the "Expand all" and layout controls; light and dark themes. The console shows no errors from the extension.
- [ ] **Step 3: Repeat the jumps and playback in Firefox** (temporary add-on; the user loads it).
- [ ] **Step 4: Update `README.md`** with a short "Dialogue" part: what the section shows, clicking a line, the switches, and what "Seemingly unused in-game" means and doesn't.
- [ ] **Step 5: Run** `npm test`. Expected: PASS. **Commit** `docs: the Dialogue section`

Releasing 2.1 (version bump, Mozilla signing, GitHub release, the Google Doc guide) is a separate step for the user to start.
