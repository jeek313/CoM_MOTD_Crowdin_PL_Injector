# CoM_MOTD_Crowdin_PL_Injector

A browser extension for translators of **The Chronicles of Myrtana: Archolos** on Crowdin. In the Crowdin editor
(Comfortable and Side-by-Side views, translating and proofreading) it shows:

- the **Polish text** of the string, in the same font as the English, with the same glossary terms marked (hover them
  for Crowdin's glossary card);
- a small **player for the Polish voice line**, read straight from your own game install: play/pause, a seek bar, the
  length, and **who speaks** the line. Lines shared by many characters (`SVM_…`) get a voice switcher; each voice
  lists its voice actor and characters, e.g. "Voice 18 · Cezary Zak: Měšťan, Ergo, Albyn, Kanálník".

In the Comfortable view they're right under the English source text. In Side-by-Side every row has its own (see
[Side-by-Side](#side-by-side)). A third part, [Dialogue](#dialogue), shows the whole conversation around a line.

![The Crowdin editor with the Polish text, the Polish voice-line player and the speaker (Marvin) marked under the English source string](docs/images/overview.png)

The name after the time is who speaks the line; hover it to see the character's ID in the game's scripts.

![A shared SVM line with the voice switcher marked and its menu of 97 voices open; hovering voice 5 shows "Izabela Gawlas: Eva, Ambrosia, Mia, Jil, Esti"](docs/images/voices.png)

On a shared line, click the voice switcher to pick another voice; hover a voice to see its actor and characters.

## Dialogue

The speech-bubbles icon in Crowdin's right panel opens the **Dialogue** section: the conversation around the selected
string, with who speaks, what Marvin can answer, and where each answer leads.

![The Dialogue section with a conversation between Marvin and Kurt in English, Polish and Czech; its icon, the percentages translated and approved, and the box for editing the Czech text are marked](docs/images/dialogue.png)

- **Click a line** to select it in Crowdin, even if it's in another file.
- **▶** plays the line in Polish.
- **Edit the Czech text** right there: click it to select the line and put the cursor in its text box. It always holds
  the same text as Crowdin's own box. **Ctrl+Enter** or **Save** presses Crowdin's Save, so its checks, history and
  permissions apply. If *Automatically move to next string* is on in Crowdin's settings, the next line of the
  conversation opens after that, unless your filter or search hides it.
- **EN, CS, PL** show or hide a language; drag them, or the column headings, to change the order. The buttons beside
  them switch between columns, stacked texts and *Auto* (columns when they fit).
- **Names** are in the language of each column.
- **100% · 96%** is how much of the conversation is translated and approved, counted by words as in Crowdin's Files tab.
- **Previous Dialogue** and **Next Dialogue** at the bottom open the same character's other conversations. They aren't
  there for scenes, for lines the game doesn't use, and for characters with a single conversation.
- The **mark on the right** is Crowdin's: a green check for approved, blue for translated, red for not translated.
- A **choice** shows how many lines its branch has, and how many still need approval. Click the arrow to open it.
- *Czech wording differs from the spoken line*: Marvin's choice and the line he then says are the same in English and
  Polish, but not in Czech.
- *Place 1 of 16*: the game uses the line in several conversations. The arrows switch between them.
- **Lines many characters share** (`SVM_…`) show in every conversation where someone with that voice says them. A line
  without a name can be said by any townsperson.
- *Seemingly unused in-game*: nothing in the game's scripts leads to this line. It's a strong hint, not proof, because
  the scripts don't show everything the game does.

The structure comes from your game's files, so it needs the setup below. The texts and marks come from Crowdin, so
they're always current.

## Side-by-Side

Every row shows the **Polish text** in a column of its own. Spoken lines also have a **▶** for the Polish recording,
and **who speaks** in the language of each column. Playing doesn't select the row; a line along its bottom shows how
much has been heard.

- Drag the column headings to change the order of the languages. Esc cancels.
- Lines shared by many voices have a small voice switcher under the Polish text.
- A greyed ▶ means that the line has no recording. Texts that nobody says have no button.

## Privacy

Nothing is uploaded: the game files are only read, in your browser. The extension asks for no browser permissions.
It works the same in Chrome, Edge, Brave, Opera and Firefox.

## Install

Download it from the [latest release](https://github.com/jeek313/CoM_MOTD_Crowdin_PL_Injector/releases/latest).

**Firefox (128 or newer):** open `CoM_MOTD_Crowdin_PL_Injector-<version>.xpi` (or drag it onto a Firefox window) and
click **Add**. Firefox installs new versions by itself.

**Chrome, Edge, Brave, Opera:**

1. Unzip `CoM_MOTD_Crowdin_PL_Injector-<version>.zip` to a folder you'll keep.
2. Open `chrome://extensions` (Edge: `edge://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and pick the folder that contains `manifest.json`.

![chrome://extensions with Developer mode (step 2) and Load unpacked (step 3) marked](docs/images/load-unpacked.png)

To update, download the new zip, replace the folder's contents and click the extension's reload button.

## First-time setup

1. Install the **Polish voice lines**: they're a free DLC. In Steam, right-click the game → Properties → DLC → tick
   "Polish voice", and let it download. In GOG Galaxy, get the free "Polish Voiceover Pack" on GOG.com, then click the
   settings icon next to Play → Manage installation → Configure… → tick it.
2. Open a string in the Crowdin editor. Under the Polish text, click **Select files**, open the game's `Data` folder
   (in Steam: right-click the game → Manage → Browse local files; in GOG Galaxy: the settings icon next to Play →
   Manage installation → Show folder), press **Ctrl+A** to select all the `.mod` files shown, then **Open**. This
   works wherever the game is installed, Program Files included.

![The setup box under the Polish text, with the Select files button](docs/images/setup.png)

Your browser then keeps a copy of the voice lines (the six speech archives, the sound effects and the scripts: about
2.5 GB, in its storage for crowdin.com), so you do this only once. The lines play while the copy is being saved.

**After a game update,** select the files again to refresh the copy. A dialogue line with no recording offers *Game
updated? Select the files again*.

Don't need the voice? Click **Not now**; a small "Set up voice lines" link stays for later.

## Messages

| Message | What to do |
| --- | --- |
| Polish voice lines aren't installed | Install the free "Polish voice" DLC (above), then **Select files** again. |
| Only N of 6 voice archives found | Steam or GOG Galaxy is still downloading the DLC; select the files again when it's done. |
| These aren't the game's files | Open the game's `Data` folder, Ctrl+A, Open. |
| There's no room for a copy… | Free some disk space (about 2.5 GB), then select the files again. |
| Can't read the saved voice lines | The browser cleared its storage for crowdin.com: select the files again. |
| Dialogue choice, not voiced / No recording for this line | Normal: not every string has a voice line. |
| Polish text unavailable | Crowdin didn't return a Polish translation for this string. |
| Couldn't load the texts (Dialogue) | Crowdin didn't answer. Click **Try again**. |
| Crowdin is turning requests away for now (Dialogue) | Wait the time it says, then click **Try again**. |
| Couldn't open this line (Dialogue) | Open it with the link instead. |
| Several strings are selected in Crowdin… (Dialogue) | Crowdin's Save would save them all. Save there, or select only this string. |
| Crowdin hasn't saved this yet… (Dialogue) | Crowdin has a question or found a problem. Its message is next to its own text box. |
| Complete the setup first… (tooltip of ▶ in Side-by-Side) | Select any row: the setup shows there. |
| The game's script file is missing (Dialogue) | Select *all* `.mod` files in the `Data` folder again. |
| Not in your game's scripts (Dialogue) | Your game is older or newer than the strings in Crowdin. After a game update, select the files again. |
| Not part of a conversation / Couldn't place this choice (Dialogue) | Normal: item names, journal entries and a few choices have no conversation to show. |

**Start the setup over, or free the 2.5 GB:** in a Crowdin tab, open DevTools (F12) → Console, run this, then reload
the page (clearing crowdin.com's site data in the browser does the same, but also signs you out of Crowdin):

```js
const r = indexedDB.open('CoM_MOTD_Crowdin_PL_Injector'); r.onsuccess = () => r.result.transaction('kv', 'readwrite').objectStore('kv').clear(); ['CoM_MOTD_PL.lastVoice', 'CoM_MOTD_PL.setupLater'].forEach(k => localStorage.removeItem(k));
```

## Development

Plain JavaScript, no build step, no dependencies. `npm test` runs the tests (Node 22); the tests in
`tests/realGame.test.js` and `tests/realDialogue.test.js` also run against a local Archolos install when one is found (set `COM_GAME_DIR` to point
at it). `scripts/package.ps1` builds `dist/CoM_MOTD_Crowdin_PL_Injector-<version>.zip`. To try unpublished changes
in Firefox, load `manifest.json` from `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on…** (it's
removed when Firefox closes). The design notes are in `docs/`.

**Releasing a new version:**

1. Raise `version` in `CoM_MOTD_Crowdin_PL_Injector/manifest.json` and add the same version at the top of
   `updates.json`, with its `.xpi` link (`npm test` checks they match). Run `scripts/package.ps1`.
2. Sign the zip on [addons.mozilla.org](https://addons.mozilla.org/developers/): the add-on's page → **Upload New
   Version** → *On your own*. Download the signed `.xpi` and rename it `CoM_MOTD_Crowdin_PL_Injector-<version>.xpi`.
3. Commit and push, then publish a GitHub release tagged `v<version>` with the zip and the `.xpi`.

Firefox reads `updates.json` from the `main` branch (the manifest's `update_url`) about once a day and installs the
`.xpi` it links to. A push that lists a version whose release isn't up yet does no harm: Firefox tries again at its
next check.

## Credits

Author: **jeek313**.

Special thanks to **L-Titan**, who wrote the original *CoM Crowdin PL injector* (2022), which first put the Polish
text into the Crowdin editor.
