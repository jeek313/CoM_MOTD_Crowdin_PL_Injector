# CoM_MOTD_Crowdin_PL_Injector

A browser extension for translators of **The Chronicles of Myrtana: Archolos** on Crowdin. In the Crowdin editor
(Comfortable and Side-by-Side views, translating and proofreading) it shows, right under the English source text:

- the **Polish text** of the string, in the same font as the English, with the same glossary terms marked (hover them
  for Crowdin's glossary card);
- a small **player for the Polish voice line**, read straight from your own game install: play/pause, a seek bar, the
  length, and **who speaks** the line. Lines shared by many characters (`SVM_…`) get a voice switcher; each voice
  lists its voice actor and characters, e.g. "Voice 18 · Cezary Zak: Měšťan, Ergo, Albyn, Kanálník".

Nothing is uploaded: the game files are only read, in your browser. The extension asks for no browser permissions.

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
2. Open a string in the Crowdin editor. Under the Polish text, click **Choose game folder** and pick
   `…\steamapps\common\TheChroniclesOfMyrtana` (its Data folder, or your Steam library folder, works too). Your
   browser asks to let crowdin.com view the folder's files: that's the extension, so allow it. After a browser restart
   the player asks you to click **Allow access**; in the browser's prompt then, choose **Allow on every visit** so it
   stops asking.

**Game in `C:\Program Files`?** That's Steam's default library, and browsers refuse folders there ("contains system
files"). When the folder pick comes back empty, the player offers **Select files**: open the game's `Data` folder, press
Ctrl+A, then Open. The browser then keeps a copy of the voice lines (about 2.5 GB, in its storage for crowdin.com), so
you do this once, and again after a game update: a line with no recording offers *Game updated? Select the files
again*. Or move the game out of Program Files (Steam: right-click it → Properties → Installed Files → Move install
folder) and choose its folder: no copy, and game updates need nothing from you.

**Firefox** can't open folders, so it always uses **Select files** and keeps a copy the same way.

Don't need the voice? Click **Not now**; a small "Set up voice lines" link stays for later.

## Messages

| Message | What to do |
| --- | --- |
| Polish voice lines aren't installed | Install the free "Polish voice" DLC (above), then **Check again**. |
| Only N of 6 voice archives found | Steam is still downloading the DLC; **Check again** when it's done. |
| That's not the game folder | Choose `TheChroniclesOfMyrtana` (it contains Data and System). |
| Click Allow access… | The browser forgot its permission (e.g. after a restart): click **Allow access**. |
| Can't read the game files | The game was updated, moved or deleted: **Retry**, or **Choose game folder**. |
| Dialogue choice, not voiced / No recording for this line | Normal: not every string has a voice line. |
| Polish text unavailable | Crowdin didn't return a Polish translation for this string. |

**Start the setup over:** in a Crowdin tab, open DevTools (F12) → Console, run this, then reload the page:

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
