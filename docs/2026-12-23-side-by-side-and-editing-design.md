# Side-by-Side player, percentages, and editing in Dialogue: design

Date: 2026-12-23
Extension: **CoM_MOTD_Crowdin_PL_Injector**, planned for version 2.1 together with the Dialogue section
Status: approved by the user on 2026-12-23
Builds on: [2026-12-23-dialogue-context-design.md](2026-12-23-dialogue-context-design.md) (the Dialogue section, built on branch `dialogue-context`). Where the two differ, this one wins.
Mockup of the Side-by-Side view: [2026-12-23-side-by-side-mockup.png](2026-12-23-side-by-side-mockup.png)

Points marked **(my call)** are proposals the user hasn't been asked about separately.

## Why

The user likes the Dialogue section's compact player and wants the same convenience where most of the reading and proofreading happens: hear and compare every line without selecting it first, move through a character's conversations, see how finished each one is, and correct a line where they notice the problem.

## What was asked for

1. The compact player in Crowdin's Side-by-Side view: a Polish column, a small column on the left with the play button, and playback progress along the bottom of the row. It replaces the player and Polish text that appear only under the selected line.
2. "Previous Dialogue" and "Next Dialogue" buttons at the bottom of the Dialogue section.
3. Speaker names in each column's own language, in both places. In Side-by-Side the name is in every column, above the text (chosen by the user from two mockups).
4. Language columns that can be dragged into another order, in both places.
5. Editing the Czech text directly in the Dialogue section, in columns and stacked, similar to Side-by-Side.
6. Translated and approved percentages like those in Crowdin's Files tab: for the current conversation at the top, and for the previous and next one on their buttons.

## 1. Side-by-Side player

```
      SOURCE STRING            POLISH                  TRANSLATION
 ┌───┬────────────────────────┬───────────────────────┬──────────────────────┐
 │ ▶ │ ☐ ■ Eager Wolf Son     │ Gorliwy Wilczy Syn    │ Horlivý Vlčí syn     │
 │   │     Oh, wait a moment. │ O, zaczekaj momencik. │ Moment.              │
 │   │     DIA_WolfSon_…      │                       │                      │
 │━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━──────────────────────────────────── │  progress
 └───┴────────────────────────┴───────────────────────┴──────────────────────┘
```

- Every row on the page gets the play button, the Polish text and the names. No selecting needed.
- The play button column is narrow (about 36 px) and always first. The three text columns share the rest equally.
- Pressing play doesn't select the row or move the cursor. Pressing it again pauses. A blue line along the bottom edge of the row shows how much has been heard, as in the Dialogue section.
- The Polish text looks like the English text and keeps the glossary marks it has today.
- The seek bar and the time display are gone from this view, as the user was told.
- **(my call)** A line the scripts say is spoken, but without a recording, has a greyed button with the tooltip "No recording". A string that isn't spoken (a choice, an item name) has no button.
- **(my call)** A string shared by several voices has a small "Voice 1 (1/11) ▾" button under its Polish text. It opens the same list as today, with actors and characters in the tooltips, and the last voice used is still remembered. Such a row has no name above its texts, because many characters say it.
- **(my call)** Messages still appear in the selected row, in the same box as today but without the player: setup, copying the files, files that changed, and "No recording for this line. Game updated? Select the files again" when it's about that row. If a recording can't be played, the reason appears under that row's Polish text.
- Before setup, the Polish column already works, because it comes from Crowdin. The play buttons are greyed, with a tooltip that points to the setup message.
- The normal ("Comfortable") view keeps its player as it is, seek bar included. Crowdin's two Multilingual views stay untouched.

**Loading.** Polish takes one request per string. Only rows that are on screen (or nearly) ask for it, four at a time, and only if they stay there for a moment, so quick scrolling doesn't cause a flood. A screenful takes about a second. Texts already loaded aren't asked for again.

## 2. Previous and next dialogue

```
 ┌──────────────────────────────────┬──────────────────────────────────┐
 │ ‹ Previous Dialogue  100% · 96%  │  100% · 0%  Next Dialogue ›      │
 │ Můžeš mi povědět něco o ostrově? │ Získal jsem to tvoje zlato.      │
 └──────────────────────────────────┴──────────────────────────────────┘
```

- They go through the **same character's** conversations, in the order of the game's scripts, which is mostly story order. Half of the 886 characters have up to 4, the largest number is 72. Conversations without a spoken line, such as "END", are skipped.
- **(my call)** "The same character" means the same person, even if the scripts have them several times. Rupert, for example, is there twice, with 7 and 23 conversations. Characters count as one if they share a proper name's constant (`NpcName_…`, 83 people). Characters with a general name (`NAME_…`, such as the 13 different "Tulák") stay separate.
- The second line of a button is what opens that conversation: Marvin's words, or the first spoken line when the character starts. Long ones are cut off, with the full text in the tooltip.
- Pressing one shows that conversation and selects its first line in Crowdin, the same way as clicking a line. So the section and Crowdin stay in step.
- **(my call)** "First line" skips lines that many characters share (`SVM_…`), unless there is nothing else. They are in another file, which would take the user away from the character's own. 782 conversations open with such a line.
- **(my call)** The buttons stay at the bottom of the section while the conversation scrolls.
- **(my call)** At a character's first or last conversation that button is disabled. The buttons aren't shown for scenes that aren't a conversation with a character (cutscenes, remarks), and not for the 190 characters with a single conversation.
- If the line can't be opened in Crowdin, the conversation stays on screen with the same "Couldn't open this line" message as today.
- **Unsaved text** behaves exactly as when the user clicks another string in Crowdin itself, also when the line is in another file. The user decided this for all jumps on 2026-12-23, so nothing asks for confirmation.

## 3. Percentages

- The current conversation's pair is at the right of its title: "100% · 96%", translated in blue and approved in green, 0% in grey, as in the Files tab. Each button has its own pair.
- They count like Crowdin's, so the numbers mean the same: **English words, rounded down**. A word is anything between spaces that has a letter or digit in it. So 100% appears only when everything is done.
- Every string of the conversation counts once: its lines, choices and opening words, in every branch, open or closed. A choice and a spoken line that are the same string count once. Texts with no string in Crowdin don't count.
- The tooltip says it in words: "Translated: 240 of 240 words. Approved: 231 of 240."
- **(my call)** "…" is shown until all of a conversation's strings are loaded, never a half-counted number. If they can't be loaded, the pair is left out.
- The previous and next conversations are loaded after the current one, usually with one or two requests each. That also makes the buttons open them at once.
- Percentages follow edits and approvals the same way the marks do: the string just left is asked for again a moment later.

## 4. Names in each language

- A character's name in the scripts is a named constant whose name is the string's key in Crowdin (`NpcName_Ewald`, `NAME_WOLFSON`). That gives the English, Polish and current Czech name.
- Side-by-Side: above the text in every column.
- Dialogue, in columns: the same as in Side-by-Side, above the text in every column (the user's wish after seeing both; before, it was "Eager Wolf Son: …" in the same line).
- **(my call)** Dialogue, stacked: one line above the texts, with each different name once: "Eager Wolf Son · Horlivý Vlčí syn · Gorliwy Wilczy Syn", or just "Marvin". A name above each text made six lines of most rows, because most characters have a different name in each language.
- **(my call)** Until the names arrive, and for the few that have no string in Crowdin, the game's own (Czech) name is shown everywhere.
- **(my call)** The section's title and labels use the English name: "Eager Wolf Son starts this conversation". Conditions ("if Blake is dead") keep the game's names, as now.
- Names that need a number ("Guard 1", "Guard 2") have the same number in every language.
- The player in the normal view keeps the game's name.

## 5. Column order

- Drag a column's heading left or right. A line shows where it will land. Letting go drops it, Esc cancels.
- In Side-by-Side, a column moves whole: Crowdin's checkbox, status and key stay with the English text, and the spelling button with the Czech one.
- In Dialogue, the stacked layout has no headings, so the EN / CS / PL buttons at the top can be dragged too. They always show the current order, and the stacked texts follow it.
- Each of the two places remembers its own order in this browser. The default is English, Polish, Czech in Side-by-Side and English, Czech, Polish in Dialogue, as now.
- Crowdin's own elements aren't moved in the page. Only the order in which they are drawn changes.

## 6. Editing in the Dialogue section

- The selected line's Czech text is a text box, as in Side-by-Side. The other rows are plain text until clicked.
- Clicking a line's **Czech** text selects it and puts the cursor into its box in the section. Clicking anywhere else in the row works as now: the cursor goes to Crowdin's own box.
- The box and Crowdin's own box always show the same text. What is typed in one appears in the other, and so does a suggestion the user picks in Crowdin.
- **Ctrl+Enter** saves, and so does the "Save" button that appears under the box once the text has changed. Both press Crowdin's own Save, so its checks, history and permissions apply. The extension sends no translation itself.
- **Only that one line is saved.** In Side-by-Side, Crowdin's Save covers every ticked row with unsaved text. Clicking a line ticks only its row. If others are ticked by the time the user saves, the section doesn't press Save but says: "Several strings are selected in Crowdin. Save there, or select only this one."
- If Crowdin has something to say about the text (a failed check, a question about an approved string), it says so next to its own box, as always. The section then shows: "Crowdin hasn't saved this yet. See its message next to the translation."
- **After saving from the section's box**, it goes to the next line of the *conversation*, with the cursor in its box. It does so only if Crowdin's setting "move to the next string" is on, and Crowdin reports the text as saved without asking anything. It doesn't matter whether Crowdin's own list has a next string. Otherwise it stays on the line. After the last line it stays there too, or returns there if Crowdin has moved on.
- Saving in Crowdin's own box works as today: the section follows Crowdin.
- **(my call, after the final review)** Moving on never replaces the list the user is working through. If their filter or search hides the next line, or they are in "All Strings" and it isn't on the page, the section goes on where Crowdin does. Only a click on a line may use Crowdin's search for it.
- **(my call)** "Next line" is the next row on screen with a string of its own. Rows in closed branches, repeats of the same string, and lines that many characters share (`SVM_…`, in another file) are skipped. They can still be clicked.
- **Between two lines the cursor never rests in another string's box.** Crowdin moves to its own next string first and puts the cursor there. The section takes it back at once and keeps it. **(my call)** Until the next line is ready (under half a second on the same page, up to a few seconds otherwise), its row is marked as opening, and typed keys do nothing.
- Where Crowdin's box can't be edited (no permission, protected string), neither can this one.
- **(my call)** Crowdin's other keyboard shortcuts, spelling marks and autocomplete work only in Crowdin's own box. Keys typed in the section's box never trigger them.
- If the same string is in the conversation twice (choice and spoken line), only the clicked row has the box; the other shows the new text once it's saved.

### Trial first

Whether Crowdin accepts text entered this way has not been tested. Its code says it should: both of its boxes read whatever is in them when saving. The assistant doesn't type or save translations, so **the user tries it** on a line that really needs a correction, before the rest of this part is built:

1. Type in the section's box: does Crowdin's own box show the text, and does its Save button light up?
2. Save: is the new translation in Crowdin's history once, with the right text?
3. Change a line, then click another one, once in the same file and once in another: does Crowdin treat the unsaved text as it does for its own box?
4. In Side-by-Side: leave a changed line unsaved, then change and save another. Is only the second one saved?

In both views, in Chrome, and later in Firefox. If a step fails, the fallback is Crowdin's own save function, called by the extension's page script with that one string and its text. If that fails too, this part is left out and the rest is released without it.

## Goals

- In Side-by-Side, hearing a line and reading its Polish takes one press and no selecting.
- One can go through all of a character's conversations, and correct them, without leaving the section.
- The percentages agree with Crowdin's.
- Nothing here can lose, change or save a translation by itself.

### Non-goals

- Approving, commenting or voting from the extension's own columns.
- Editing English or Polish.
- Several open text boxes at once.
- Changing column widths.
- Percentages for characters, quests or whole files.
- A switch back to the old Side-by-Side player.

### Anti-goals (a failure even if it works)

- Text entered into Crowdin's box that the user didn't type or pick.
- Saving without the user pressing Save or Ctrl+Enter.
- Crowdin's list becoming slow, jumping while texts load, or losing the row the user is on.
- Any of this breaking the Dialogue section, or the player in the normal view.

## Constraints

- Kept from the current version: no new permissions, no build step, no dependencies, Chrome 111 and Firefox 128, page text only through text nodes, no work over 50 ms at a time.
- **Changed:** "Nothing is requested while the section isn't open" now holds for the Dialogue section only. Side-by-Side asks for Polish texts and names of the rows on screen, since it shows them.
- **Changed:** "The extension never touches the translation box" becomes: it writes there only what the user types in the section's box, and presses Save only when the user does.
- **Changed:** "The cursor stays in Crowdin's translation box" now has one exception: the section's box, when the user clicks a line's Czech text or saves from that box.
- The new parts must fail alone. If Crowdin changes its rows, Side-by-Side goes back to the player under the selected line.

## Facts established

- **Rows.** A Side-by-Side row is a flex box (`.proofread-string-wrapper.side-by-side`) with an English and a Czech half. Selecting a row keeps the row, its halves and added elements. An added column, and drawing the columns in another order, were tried in the real page: the row still opened, and Crowdin's box got the cursor in its new place. A page of the list has 100 rows; going to another page replaces them.
- **Text boxes.** Normal view: `#translation`, one box for the current string. It saves whatever text the box holds. Its Save button (`#suggest_translation`) is enabled only when the text has changed. Side-by-Side: each row has its own box, `area-<id>_-1`, which takes text through its `input` event; the Save button is in the toolbar ("save selected"). It and Ctrl+Enter save all ticked rows with unsaved text.
- **Left panel.** With "Files" open, the strings list is hidden but still in the page, and Crowdin's search box is gone. Jumps handle this since commit `659e867`, and put the panel back.
- **After saving**, Crowdin triggers `update_translation` on the page's jQuery with the string's ID. It moves on only if the setting `editor_auto_move_next_string` is on (it is for the user) and there was nothing to ask.
- **Autosave** is a Crowdin setting (`autosave_enabled`), off for the user. With it on, Crowdin would also save what is typed in the section's box, as it does in its own.
- **Percentages.** All 1,104 files in the project follow `floor(100 × approved words ÷ words)`. Counting words as described above gives exactly Crowdin's totals for the two files checked (5,836 words, 5,658 approved; 257 words).
- **Conversations.** 6,204 of the 8,583 topics have spoken lines, 210 of them without a known character. The other 5,994 belong to 886 people: 190 have one, half have up to 4, 90% up to 16. In 2,583 the character speaks first, so there are no opening words. 839 mix shared lines with their own.
- **Names.** 3,223 of 3,259 characters take their name from one of 900 constants; the other 36 are test characters. Of 151 constants checked, 149 have a string in Crowdin, in files 16150 (`Mod_NPC_Names.d.json`) and 16152 (`Mod_Text.d.json`). In about 100 of the 149 the English and Czech names differ.

## Approaches considered

**Where the Side-by-Side columns live**

| Option | Trade-off |
|---|---|
| **Add our cells to Crowdin's own rows (proposed to the user with a mockup, liked)** | Everything Crowdin does with its rows keeps working. Must put the cells back when Crowdin replaces rows |
| Draw our own table over Crowdin's list | Full control, but selecting, editing, spelling, filters and bulk actions would all have to be rebuilt |
| Keep the player under the selected line, add only a Polish column | Least work, but one still has to select a line to hear it |

**Where the name goes in Side-by-Side**

| Option | Trade-off |
|---|---|
| **Above the text in every column (chosen by the user)** | Shows each language's name, more width for texts. Rows are one line taller |
| Once, beside the play button | Shorter rows, but one language only and narrower texts |

**How editing saves**

| Option | Trade-off |
|---|---|
| **Mirror Crowdin's own box and press its Save (proposed to the user, no objection)** | Crowdin's checks, messages and settings apply as always. The line has to be selected first, which a click does anyway |
| Call Crowdin's save function with the text | Works without selecting, but its messages would appear beside a different line. Kept as the fallback |
| Send the translation to Crowdin's server ourselves | Independent of the page, but skips Crowdin's checks and could save something it wouldn't |

**What the percentages count**

| Option | Trade-off |
|---|---|
| **Words, as Crowdin does** | Comparable with the Files tab |
| Strings | Easier to picture in a short conversation, but the same conversation could then say 90% where Crowdin's way says 97% |

## Order of work

1. Names in each language, in Dialogue.
2. Percentages, then Previous / Next.
3. Column order in Dialogue.
4. The Side-by-Side player, with names and column order.
5. The editing trial with the user, then editing.
6. The Firefox check of everything, the Dialogue section included, with the user. Then version 2.1.

Each step is usable by itself, so the user can try it after a reload.

## Testing

- Unit tests with small made-up scripts: a character's conversations in order, first and last, without spoken lines, without a character, one person under two script names, a shared first line; name constants, and names without one.
- Unit tests for counting: Crowdin's word rule (dashes, "...", numbers), rounding down, shared strings counted once, strings that aren't loaded or don't exist.
- Page tests with small handmade fakes: cells added to rows and put back after Crowdin replaces them, nothing selected by pressing play, column order, dragging and Esc, the text box following Crowdin's box both ways, Save pressed only by the user and only for one line, moving on or staying after a save, the cursor taken back from Crowdin's next string, keys not reaching Crowdin.
- Tests against the installed game, skipped where it isn't present: the totals above, and Kurt's conversations.
- Live check in Chrome in both views: a full page of rows, quick scrolling, another page, a filter, a narrow window, light and dark theme, percentages of a file's conversations against the Files tab.
- **Needs the user:** the editing trial, and Firefox.

## Risks

1. **Editing.** See the trial above.
2. **Crowdin redraws its rows in a way we haven't seen**, for example after a bulk action. The cells are checked and put back whenever the list changes. If the rows no longer look as expected, the old player returns.
3. **Many small requests in Side-by-Side**, up to 100 per list page. If Crowdin ever slows down or refuses them, the extension stops asking for a while and shows "Polish text unavailable", as today.

## Left to the builder

File and function names, how rows are watched, how long a row must be on screen before it asks for its text, exact sizes and spacing beyond the mockup, tooltips not quoted here, and how the page script passes on Crowdin's "saved" event.
