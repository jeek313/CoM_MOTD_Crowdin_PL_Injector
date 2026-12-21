# CoM_MOTD_Crowdin_PL_Injector

A browser extension for translators of **The Chronicles of Myrtana: Archolos** on Crowdin. In the Crowdin editor
(Comfortable and Side-by-Side views, translating and proofreading) it shows, right under the English source text:

- the **Polish text** of the string, in the same font as the English, with the same glossary terms marked (hover them
  for Crowdin's glossary card);
- a small **player for the Polish voice line**, read straight from your own game install: play/pause, a seek bar, the
  length, and **who speaks** the line. Lines shared by many characters (`SVM_…`) get a voice switcher; each voice
  lists its voice actor and characters, e.g. "Voice 18 · Cezary Zak: Měšťan, Ergo, Albyn, Kanálník".

Nothing is uploaded: the game files are only read, in your browser. The extension asks for no browser permissions.
It works the same in Chrome, Edge, Brave, Opera and Firefox.

## Install

**Chrome, Edge, Brave, Opera:** unzip `CoM_MOTD_Crowdin_PL_Injector-<version>.zip` to a folder you'll keep, open
`chrome://extensions` (Edge: `edge://extensions`), turn on **Developer mode**, click **Load unpacked** and pick the
folder that contains `manifest.json`. After an update, replace the folder's contents and click the extension's reload
button.

**Firefox (128 or newer):** open `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on…** → pick
`manifest.json`. A temporary add-on is removed when Firefox closes; a permanent install needs the extension signed on
addons.mozilla.org (as an unlisted add-on).

## First-time setup

1. Install the **Polish voice lines**: they're a free DLC. In Steam, right-click the game → Properties → DLC → tick
   "Polish voice", and let it download.
2. Open a string in the Crowdin editor. Under the Polish text, click **Select files**, open the game's `Data` folder
   (in Steam: right-click the game → Manage → Browse local files), press **Ctrl+A** to select all the `.mod` files
   shown, then **Open**. This works wherever the game is installed, Program Files included.

Your browser then keeps a copy of the voice lines (the six speech archives, the sound effects and the scripts: about
2.5 GB, in its storage for crowdin.com), so you do this only once. The lines play while the copy is being saved.

**After a game update,** select the files again to refresh the copy. A dialogue line with no recording offers *Game
updated? Select the files again*.

Don't need the voice? Click **Not now**; a small "Set up voice lines" link stays for later.

## Messages

| Message | What to do |
| --- | --- |
| Polish voice lines aren't installed | Install the free "Polish voice" DLC (above), then **Select files** again. |
| Only N of 6 voice archives found | Steam is still downloading the DLC; select the files again when it's done. |
| These aren't the game's files | Open the game's `Data` folder, Ctrl+A, Open. |
| There's no room for a copy… | Free some disk space (about 2.5 GB), then select the files again. |
| Can't read the saved voice lines | The browser cleared its storage for crowdin.com: select the files again. |
| Dialogue choice, not voiced / No recording for this line | Normal: not every string has a voice line. |
| Polish text unavailable | Crowdin didn't return a Polish translation for this string. |

**Start the setup over, or free the 2.5 GB:** in a Crowdin tab, open DevTools (F12) → Console, run this, then reload
the page (clearing crowdin.com's site data in the browser does the same, but also signs you out of Crowdin):

```js
const r = indexedDB.open('CoM_MOTD_Crowdin_PL_Injector'); r.onsuccess = () => r.result.transaction('kv', 'readwrite').objectStore('kv').clear(); ['CoM_MOTD_PL.lastVoice', 'CoM_MOTD_PL.setupLater'].forEach(k => localStorage.removeItem(k));
```

## Development

Plain JavaScript, no build step, no dependencies. `npm test` runs the tests (Node 22); the tests in
`tests/realGame.test.js` also run against a local Archolos install when one is found (set `COM_GAME_DIR` to point
at it). `scripts/package.ps1` builds `dist/CoM_MOTD_Crowdin_PL_Injector-<version>.zip`. The design notes are in
`docs/`.

## Credits

Author: **jeek313**.

Special thanks to **L-Titan**, who wrote the original *CoM Crowdin PL injector* (2022), which first put the Polish
text into the Crowdin editor.
