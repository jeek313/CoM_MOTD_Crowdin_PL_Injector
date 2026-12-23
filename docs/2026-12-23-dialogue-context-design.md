# Dialogue context panel: design

Date: 2026-12-23
Extension: **CoM_MOTD_Crowdin_PL_Injector**, planned as version 2.1
Status: approved by the user on 2026-12-23, with conditions and trigger descriptions extended the same day
Mockup: [2026-12-23-dialogue-context-mockup.html](2026-12-23-dialogue-context-mockup.html) (open it in a browser). It shows the agreed look and behavior. Where the two differ, this text wins. Known differences: the mockup's English speaker names, quest title and raw script conditions, and its "shared by 16 choices" note.

Points marked **(my call)** were proposals. The user approved the design with them in it.

## Why

Crowdin shows strings as a flat list, so a translator can't see what a line replies to, which choice triggers it, or what comes next. That makes tone, references and matching wording hard to get right. The game's compiled scripts, which the extension already keeps a copy of, contain the whole dialogue structure.

## What it does

A new **Dialogue** section in Crowdin's right panel shows the conversation around the selected string. It works the same in the normal and Side-by-Side views.

```
 DIALOGUE                             [|||][≡][Auto]  [EN CS PL]
 Cutscene with the two guards and the molerat
 MoleratGuards_CutsceneChoices
 ───────────────────────────────────────────────────────────────
  ▶  Guard 1: Right, now let's kill it.                       ✓
     Dobře, a teď ho zabijeme.
     Dobra, a teraz go zabijmy.
  Marvin can answer                                  Expand all
 > ↳ [Choice] Molerats are an endangered species!  +8 lines   ✓
     …
 v ↳ [Choice] Leave that poor animal alone.                   ✓   <- selected
     …
       ▶  Marvin: Leave that poor animal alone.               ✓   <- selected
          [Same as choice string]
       ▶  Marvin: You've tormented it enough.                 ✓
     Conversation ends
```

### Lines

- Each row shows the speaker, the text in English, Czech and Polish, a play button for the Polish recording, and the approval mark.
- The three languages are all on by default. EN / CS / PL buttons turn each one off; at least one stays on.
- A layout switch offers **Columns**, **Stacked** (both icons) and **Auto** (text). Auto is the default: columns when the section is at least 440 px wide, stacked below that. The width is the user's to change by dragging Crowdin's own panel edge.
- The layout and language settings are remembered, and shared by both views.
- The approval mark sits on the right and uses Crowdin's own symbols: green check for approved, blue square for translated but not approved, red mark for not translated.
- Clicking a row's text selects that string in Crowdin, even in another file (see "Selecting a line"). The clicked row stays where it is on screen.
- The selected string is highlighted. If one string appears twice (as a choice and as the spoken line), both rows are highlighted.

### Choices

- Every choice is drawn the same way: arrow icon, "Choice" chip, no speaker name, no play button.
- Where there are several choices, each one's branch can be opened and closed. Only the branch with the selected string is open at first. Branches that are open stay open while the user moves within the conversation. "Expand all" / "Collapse all" sits above the group.
- A closed branch shows its size, and what still needs approval: "+4 lines, 4 not approved".
- An open branch starts with the spoken line. If the choice and the spoken line are the same Crowdin string, the spoken line has a "Same as choice string" chip. If they are two strings, each row selects its own.
- A lone choice, and the choice that starts a topic, has no arrow. Its spoken line always shows below it, not indented.
- Warning on the choice: **"Czech wording differs from the spoken line"**. It shows only when the choice and the spoken line say the same thing in both English and Polish but not in Czech. Text in brackets, punctuation and upper/lower case are ignored. It stays visible when the branch is closed.

### Labels and other cases

- Above the rows: who the conversation is with and its topic, "Kurt starts this conversation", or what triggers the line (see "Naming the trigger").
- Within the rows: "Marvin can answer", "After either answer" ("After any answer" when there are more than two), "Conversation ends", "Back to Kurt's other topics".
- **"Seemingly unused in-game"** when the line is only in a function named `…UNUSED…`, or in a dialogue function (`DIA_…`, `TRIA_…`) that nothing in the scripts starts, or on an epilogue slide (`FINALBOARD_…`) that nothing adds to the epilogue (19 slides).
- "Trigger not found" when another kind of function has no known starting point. 17 lines are like this in the current game; 14 of them follow a choice that the script takes away at once.
- "Couldn't place this choice" for a `…_Choice` or `…_Description` string that matches nothing in the scripts. It is never called unused.
- "Not in your game's scripts" for a spoken line's key (ending in voice and line numbers) that the installed game doesn't have. The game may be older or newer than Crowdin.
- "Not part of a conversation" for item names, journal entries and similar strings.

**(my call)** Cases the mockup doesn't show:

- *Lines that replace each other.* In more than one topic in five, the game says one line or another depending on earlier events. Listing them in a row would make one look like a reply to the other. They are grouped under "One of these, depending on the game", with "or" between them, indented one step, and the conversation then continues below. Each one shows its condition above it when we can put it in words (see "Conditions"). All of them are always shown.
- *Choices within choices* indent one step per level, up to four levels. 90% of topics have at most one level.
- *Returning menus*: when a branch leads back to choices already shown, it ends with "Back to the choices above" instead of repeating them.
- *A string used in several places* (about 1,100 spoken lines, and shared choices such as "Teď nemám čas.") gets a "Place 1 of 16 ‹ ›" switcher in the header. Clicking such a line inside a conversation keeps that conversation open.
- *Conditions* are shown above a line or choice when they can be put in words. Others are left out rather than shown as code. The rules are under "Wording a condition".
- *A choice with no matching Crowdin string* shows the game's Czech text, dimmed and not clickable.
- *Names* of speakers are the game's Czech ones, as in the player today. Two different characters with the same name in one conversation are numbered ("Zvědavý strážný 1", "Zvědavý strážný 2").
- *Without the Polish voice DLC* the section doesn't work either. It points to the player's own notice, because the extension keeps no game files in that case.

## Goals

- A translator can see, without leaving the string, what comes before it and what can follow.
- Going to a neighboring line takes one click, without a page reload.
- Texts and approval marks come live from Crowdin, never from the installed game's older translation.
- People who already use version 2.0 get this without any new setup.
- Nothing is requested from Crowdin while the section isn't open. Closing it drops the requests that haven't been sent yet.

### Non-goals (this version)

- Playing through conversations interactively. The user wants this perhaps later, so the conversation data must not depend on how the panel draws it.
- Editing, approving or commenting from the panel.
- Searching or browsing all conversations.
- Reading the 419 MB level file to find more triggers.

### Anti-goals (a failure even if it shows the conversation)

- Typing, saving or losing a translation.
- Taking the cursor out of the translation box, other than by selecting a line the user clicked.
- Breaking the existing player when Crowdin or the game changes.
- Calling a line unused when we just don't know.

## Facts established during recon

Measured on the installed Steam version and the live project, 22–23 December 2026.

### Game scripts

- `GOTHIC.DAT` (29.5 MB, in `KM_ScriptsCS.mod`) is in the saved copy already. It holds 8,583 dialogue topics (`C_INFO`) and 39,764 spoken-line calls covering about 38,480 different lines.
- Another 2,745 calls say a line by its name: `B_Say(self, other, "$WEATHER")`. The game then plays `SVM_<voice>_WEATHER`, in the voice of whoever says it. There are 1,053 such lines, from "Come back when you have more experience" to whole talks with townsfolk.
- What matters in a function's code: `AI_Output` (a spoken line), `B_Say` and `B_Say_Overlay` (a line by its name), `Info_AddChoice`, `Info_ClearChoices`, `AI_StopProcessInfos` (conversation ends), calls to other functions, and jumps. `Npc_KnowsInfo` in a topic's condition names an earlier topic.
- 86% of the `AI_Output` lines belong to conversations the game can start. About 3,400 look unused by the rule above. About 1,900 are cutscenes, routines, events and object use.
- Size of one topic with all its branches: half have up to 2 lines, 90% up to 11, 99% up to 34, the largest 131.
- 1,857 of the 8,583 topics contain lines that replace each other.
- About 11,900 conditions decide what is said or offered, scenes outside conversations included. The rules below put about 5,500 of them (46%) in words. Most of the rest are counters and flags set outside conversations.
- As built, measured in Chromium on a page of its own: reading the scripts takes 0.1 s and the speakers 0.5 s, as before. The conversations then take about 3 s in the background, never more than 50 ms at a time. In Node the index keeps about 70 MB, the scripts themselves included. The slowest conversation in the game takes about 60 ms to read, nearly all others under 10 ms.
- `OU.BIN` (18.6 MB, same archive) holds the Czech text of every spoken line. Reading it takes about 0.1 s in Node.
- The prototype needed 1.2 s and about 740 MB in Node to analyze everything at once. That is too much for a page. Today's parser alone runs for about 0.25 s without a break.

### Linking script lines to Crowdin strings

- A spoken line's name in the script is its Crowdin key, ignoring case.
- A line said by its name has up to seven strings in Crowdin, all in one file (`svm.d.json`, ID 16158, 2,081 strings): one for each group of voices with the same words. A string is named after one of its voices (`SVM_6_Weather`, 1,256 strings), after a group (`SVM_MaleVariant1_Weather`, 779), or after everyone (`SVM_Common_Weather`, 44; two have no form at all). Which voices each of the six groups stands for isn't written anywhere. It was worked out by comparing Crowdin's Czech texts with the subtitles of each voice. With that, 6,588 of the 6,590 lines that can be compared get the string with the game's own words.
- 302 of these strings aren't said anywhere in the scripts by a fixed name.
- Two sets of remarks have a page of their own instead of a dozen or more "maybe" rows in each conversation that may include them: the 28 amounts of gold, and what people say when Marvin has committed a crime (216 conversations may start with it).
- For the 6,748 fixed-text choices in reachable conversations:

| The choice's text in the script | Count | Its Crowdin string |
|---|---|---|
| Named constant | 3,026 | The constant's name, ignoring case, without `DIALOG_` before `SVM_` |
| Unnamed, same text as the first spoken line | 2,726 | The spoken line's string |
| Unnamed, different text | 996 | `<branch function>_Choice`, else `<spoken line's name without its numbers>_Choice` |

- In a sample of 56 from the last group, 47 followed the naming rule. Most of the other nine need a match by text. Named constants matched 11 of 11.
- The text that opens a topic is `<topic>_Description`, else `<topic>_Choice`, when it differs from the spoken line. In a sample of 13, eight followed this.
- Some choices' texts are built at run time (prices, amounts). These have no single string.

### Crowdin

- `POST /backend/phrases` with `file_id=all` and a key prefix as `query` returns every matching string in the project, 100 per page, in about 1 s. Each has its key, ID, file, English text (HTML-escaped, unlike the Czech), current Czech text (`top_suggestion_text`) and status (`is_fully_translated`, `is_fully_approved`). One request covers 63% of the conversations, up to four cover 96%, and the largest needs 43 (at most four run at a time). `query` also finds strings by their Czech text, and with `search_strict` `1` only those whose whole text matches.
- Polish can't be fetched that way: asking for Polish as the target language gives a 403. It takes one `all_languages` request per string, as the player does today (about 0.2 s each, eight at once in 0.5 s).
- The request is form-encoded with the `X-Csrf-Token` (from the `csrf_token` cookie) and `X-Requested-With` headers. Fields: `project_id`, `target_language_id`, `file_id`, `filter` (`all`), `custom_filter`, `query`, `search_option`, `case_sensitive`, `search_full_match`, `search_strict`, `show_contextual_strings` (all `0`), `page` (from 1), `request` (`1`). Strings are in `data.phrases`.
- `crowdin.phrases.buildPhrasesRequestParams()` returns the same fields for the list the user sees, with their filter and search. Sent with another `page`, it returns that page in the list's own order. `crowdin.phrases.go_page(n)` counts from 1, and `crowdin.plugins.open_file.changeFile(fileId)` takes the string's `file_id`.
- The String ID search: put the ID in `#editor_search_bar`, send `input`, then an Enter key press. It finds only strings in the open file.
- A string's `index` is **not** its place in the list, because Crowdin lists unapproved strings first.
- The right panel's tab list is `#right-panel-tab-list`, its panes are in `#right_panel .tab-content`. An added icon and pane work in both views and survive file changes. Crowdin doesn't hide an added pane by itself when another tab is opened, so the extension must.

## Approaches considered

**Where it goes**

| Option | Trade-off |
|---|---|
| A tab beside Files and Strings on the left | Close to the strings list, but Side-by-Side view has no tabs there |
| **A section in the right panel (chosen by the user)** | Same place in both views, resizable, leaves "File context" alone. Narrow in the normal view |
| Inside the player, under the source text | Always visible, but pushes the translation box down |

**How a click selects a line**

| Option | Trade-off |
|---|---|
| Link to the string's address | Simple, but reloads the page |
| Crowdin's "String ID" search | In place in about 0.5 s and works under any filter, but the strings list shrinks to one string, so "next string" stops working |
| **Open the right file and page, then press the row as a mouse click would (chosen)** | Keeps the list and everything in step. Needs two of Crowdin's own page functions. The ID search is the fallback |

**Where texts come from**

| Option | Trade-off |
|---|---|
| The installed game | Instant, but shows old translations and no approval |
| **Crowdin, using the game only for structure (chosen)** | Always current. About a second for the first look at a conversation |

## How it works

### Parts

| Part | Job |
|---|---|
| `scriptFile.js` (new) | Reads `GOTHIC.DAT` once for both speakers and dialogue. Replaces the parser in `speakers.js` with one that keeps less in memory |
| `sharedLines.js` (new) | Lines said by name: which voices a Crowdin string stands for, and which string fits a speaker |
| `triggerNotes.js` (new) | The descriptions above, as data |
| `conditionText.js` (new) | Turns a script condition into words, or says that it can't |
| `dialogueIndex.js` (new) | From the scripts: where each line is used, what starts it, and the full conversation for one place. No page or Crowdin knowledge |
| `crowdinStrings.js` (new) | Fetches strings by key prefix, their status and Polish text; links choices to strings; keeps results in memory |
| `dialogueView.js` (new) | Turns a conversation and its strings into the list of rows, labels, warnings and counts. Pure functions |
| `dialogueUi.js` (new) | Draws the section in a shadow root and reports clicks |
| `pageBridge.js` (new) | The only script running in the page's own world. Opens a file, goes to a list page, and reports the list's current filter and order |
| `lineJump.js` (new) | Selects a string in Crowdin: opens its file and list page, then presses its row |
| `dialogue.js` (new) | Runs the section: which conversation, loading, clicks and playback |
| `crowdinPage.js` | Gains the right panel's selectors and the row press |
| `voiceIndex.js` | Also finds the recordings of `SVM_MaleVariant…` and `SVM_FemaleVariant…` strings, which the player said had none |
| `main.js` | Connects them |

### Reading the scripts

After the speakers are read, build a light index in short slices so the page stays responsive: for each spoken line, the functions that say it; for each function, what calls it or offers it as a choice; for each choice, the names its string could have. Read `OU.BIN` once, and keep only a yes or no per unnamed choice: does one of the branch's lines by Marvin have the same text? Analyze a full conversation only when it is shown.

Targets: no new work over 50 ms at a time, and about 60 MB kept (100 MB at most). The first parse may take as long as today's.

A conversation is a sequence of steps. A step is a line, a set of choices (each with its own sequence), a set of alternatives (each with its own sequence), or an ending. Choices and alternatives carry their condition, if any. This is what a later play-through would use too.

### Naming the trigger

A function counts as started when it is a topic, is offered as a choice, is called or passed on by a started function, is set in an object's or character's data, or is named in a text the scripts use (also with `_START`, `_END`, `_S1`, `_01`, `_FUNC` or `_STOP` added). A cutscene is a named object in the scripts, and the game runs `<cutscene>_START`, `_APPLY`, `_FINISH`, `_END`, `_STOP` and `_PREPARE` by its name. So those functions count as started when a started function uses the cutscene. Routines (`ZS_…`), object functions (`…_S1`) and the engine's own entry points (`KM_PERFRAME`, which runs every frame and leads to all the event remarks, `STARTUP_`, `INIT_`, `B_`, `G_`, `PLAYER_` and similar) count as started too.

Outside topics, the header is a description written for that function, with the quest's Czech title from the scripts when the name has a quest code (253 titles), and the function's name below it. [triggerNotes.js](../CoM_MOTD_Crowdin_PL_Injector/src/triggerNotes.js) has them:

- `functions`: 813 descriptions, one for every function outside conversations that says something. 285 of them are epilogue slides (the 19 unused ones included), described by what they show and when.
- `lines`: 76 notes for single lines, for functions that hold several unrelated remarks and for small scenes that run inside a bigger one. The note is shown above that line.
- `startedByLevel`: 96 functions that only the level file starts, as far as they lead to spoken lines. The extension doesn't read that file, so it takes them from this list.

A description says what a scene is, not that the game uses it. The 19 unused slides show both their description and "Seemingly unused in-game".

They were written from the scripts and the Czech lines, not from playing the game. The user doesn't plan to add more, so the extension has no way to edit them. A function missing from the file (after a game update, for example) gets a general header:

| Function name | Header |
|---|---|
| Contains `CUTSCENE` or ends in `_START` | "Cutscene" |
| Ends in `_S1` or another state number | "Not in a conversation: said while using an object" |
| Starts with `ZS_` | "Not in a conversation: part of a character's routine" |
| Anything else that is started | "Not in a conversation" |

### Wording a condition

| The script checks | Shown as |
|---|---|
| An earlier topic (`Npc_KnowsInfo`) | "after “topic's text”", or "after an earlier conversation with Kurt" when the topic has no text |
| A flag set in exactly one place in conversations | "after “that choice or topic”" |
| An item or gold | "if you have 10 gold", "if you don't have Dopis" |
| A quest's state | "quest “Skřetí mor” in progress", or not started, completed, failed |
| Guild, or the guild armor Marvin wears | "if Marvin is in the city guard", "if Marvin is wearing Araxos armor" |
| Someone's death | "if Blake is dead", "if Blake is alive" |
| Chapter, time of day | "from chapter 4", "between 19:00 and 4:00" |
| A random number | "at random" |
| The last small-talk answer given | "a different answer each time", once for the group |

- The opposite of "after" is "before". For a flag, "before" is used only when the place always sets it.
- A flag that is later reset, or that takes several values, shows "after" only. "Before" could be false then.
- Conditions joined with "and" / "or" are shown only if every part can be put in words. Part of a condition would mislead. "And" mixed with "or" isn't shown either, because a reader couldn't tell which parts belong together.
- Topic and choice texts are Crowdin's current Czech ones when they are loaded, otherwise the game's.
- Items, quests and characters have the game's Czech names.

### Showing a conversation

1. The selected string's key gives its places, as a spoken line or as a choice. If a `…_Choice` or `…_Description` key isn't found, its Czech text is compared with the game's choice texts. The place is the conversation already open if it contains the line, otherwise the first. A string of one voice, or a group of voices, gets only the places where such a voice says it. A string with more than 300 places (only "Back") gets all of them unchecked, because checking takes a second.
2. Structure and speakers show at once, with placeholders for the texts.
3. English, Czech and approval arrive with one request per key prefix. Lines said by name are searched for by that name in their own file, since a name like `YES` is in thousands of keys.
4. Polish is loaded for visible rows only, at most four requests at a time.
5. The warning needs Polish only where English matches and Czech doesn't, so only those pairs are requested for it.

Results are kept in memory for the session. **(my call)** When the user moves to another string, the one they left is requested again a moment later, since that's the one they probably edited. The whole conversation is requested again if it's older than five minutes.

### Linking a choice

In this order:

1. The constant's name.
2. `<branch function>_Choice`. For a topic's opening text: `<topic>_Description`, then `<topic>_Choice`.
3. `<spoken line's name without its numbers>_Choice`.
4. The branch's spoken line by Marvin with the same text **in the installed game**.
5. Any `…_Choice` or `…_Description` string whose current Czech text is exactly the game's. If several match, only the selected one or one from the conversation's file counts.

Otherwise the choice stays unlinked. Only rule 5 depends on Crowdin's Czech text, so editing a translation can break only those few links.

### Selecting a line

1. If the string's file is open and the row is in the list, press it: `mousedown` on `#phrase_<id>` in the normal view; `mousedown`, `mouseup` and `click` on the row's translation cell in Side-by-Side.
2. Otherwise open the string's file if it's another one, or if the user is in "All Strings" (`crowdin.plugins.open_file.changeFile`). Find the list page by requesting Crowdin's list with the user's current filter and order, at most eight pages. Go there (`crowdin.phrases.go_page`) and press the row.
3. If it isn't found, or step 2 fails, use Crowdin's String ID search in that file. The user's filter returns when they clear the search. In the normal view the search box exists only while the left panel shows "Strings". If "Files" is open, the strings are shown for the moment it takes, then "Files" again.
4. If that fails too, show "Couldn't open this line" with a normal link to the string.

Opening a file takes Crowdin about two seconds, a list page up to three. The clicked row is marked meanwhile, and the section ignores the strings Crowdin selects on the way. A newer click cancels an older one, and so does any click or key press in Crowdin itself, so a slow jump never pulls the user away from what they're doing. The extension never touches the translation box. Unsaved text is left to Crowdin, exactly as when the user clicks another string or file.

### Playing

The section has its own playback engine, so the main player keeps showing its own line. Starting one pauses the other. A line recorded by several voices plays the voice of the character who says it here. A line without a recording has a disabled button.

### When something is missing

| Situation | The section shows |
|---|---|
| No game files, or no Polish voice DLC | A short text pointing to the player's setup notice, with its action |
| Game files without scripts | "The game's script file is missing", and how to select it |
| Crowdin request fails | The structure, "Couldn't load the texts", and "Try again" |
| Page functions changed by Crowdin | Lines in the open file still work through the ID search. Others get a normal link |
| Right panel not found | Nothing. The player keeps working |

### Browsers

The page-world script is declared in the manifest (`"world": "MAIN"`). Firefox supports this from 128, which is already the extension's minimum. Chrome supports it from 111, set as `minimum_chrome_version`. No new permissions. `tests/manifest.test.js` expects every source file in one entry, so it changes too.

## Testing

- Unit tests with small made-up script files: straight lines, choices, choices within choices, lines that replace each other, returning menus, branches that rejoin, shared lines, unused and unknown triggers.
- Unit tests for wording: each row of the table, its opposite, joined conditions, and one that can't be put in words.
- A test that every function name in the trigger descriptions exists in the installed game, and that every function outside conversations has one.
- Unit tests for linking (each rule, and unlinked), the warning rule (including choices meant to differ), counts and labels.
- Page tests with small handmade page fakes, like the existing ones, for the panel and for pressing a row in both views.
- Tests against the installed game, skipped where it isn't present: Kurt's proposal (`DIA_KURT_SQ116_START`), the molerat cutscene, Kurt's question about Jorn, and the totals above.
- Live check in both views, in Chrome and Firefox: jump on the same page, to another page, to another file, and under a filter that hides the line.
- **Needs the user:** type an unsaved change, click a line in the panel, and confirm Crowdin treats it as it does a normal click. The assistant doesn't type into Crowdin's translation box.

## Risks to settle early in the build

1. **Unsaved text when jumping to another file.** Do the user's check as soon as jumping works. If Crowdin would drop the text, ask before jumping.
2. **Script analysis in the page.** Measure time and memory in Chrome and Firefox before building the panel.
3. **Crowdin's page functions are internal** and can change without notice. The bridge checks that they exist, and the ID search needs none of them, except to open another file.

## Left to the builder

Internal data formats, how messages pass between the page script and the extension, exact slice sizes, keyboard handling beyond standard buttons, and the wording of small labels not quoted here.
