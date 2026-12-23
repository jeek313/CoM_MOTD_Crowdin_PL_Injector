'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const extDir = path.join(__dirname, '..', 'CoM_MOTD_Crowdin_PL_Injector');
const manifest = JSON.parse(fs.readFileSync(path.join(extDir, 'manifest.json'), 'utf8'));
const scripts = manifest.content_scripts[0].js;
const PAGE_SCRIPT = 'src/pageBridge.js';

test('manifest is MV3, named exactly, with no permissions', () => {
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.name, 'CoM_MOTD_Crowdin_PL_Injector');
  assert.equal(manifest.permissions, undefined);
  assert.equal(manifest.host_permissions, undefined);
});

// Old /translate/ and /proofread/ links still open the editor, but Crowdin then rewrites the address to
// /editor/ without a page load, so the script must be injected on the old addresses too.
test('also runs on old /translate/ and /proofread/ editor links', () => {
  assert.deepEqual(manifest.content_scripts[0].matches, [
    'https://crowdin.com/editor/the-chronicles-of-myrtana/*',
    'https://crowdin.com/translate/the-chronicles-of-myrtana/*',
    'https://crowdin.com/proofread/the-chronicles-of-myrtana/*',
  ]);
});

test('every source file is listed, and each module loads after what it needs', () => {
  const srcFiles = fs.readdirSync(path.join(extDir, 'src')).map(f => `src/${f}`).sort();
  assert.deepEqual([...scripts].sort(), srcFiles.filter(f => f !== PAGE_SCRIPT));
  assert.equal(scripts[scripts.length - 1], 'src/main.js');
  for (const file of scripts) {
    const text = fs.readFileSync(path.join(extDir, file), 'utf8');
    for (const [, dep] of text.matchAll(/require\('\.\/([\w]+)\.js'\)/g)) {
      assert.ok(scripts.indexOf(`src/${dep}.js`) < scripts.indexOf(file), `${file} needs src/${dep}.js loaded first`);
    }
  }
});

// The one script that runs in the page's own world, to call Crowdin's functions. Chrome can declare that from 111, Firefox from 128.
test('the page bridge is the only script in the page\'s world', () => {
  assert.equal(manifest.content_scripts.length, 2);
  assert.deepEqual(manifest.content_scripts[1], { matches: manifest.content_scripts[0].matches, js: [PAGE_SCRIPT], run_at: 'document_idle', world: 'MAIN' });
  assert.equal(manifest.content_scripts[0].world, undefined);
  assert.equal(manifest.minimum_chrome_version, '111');
  assert.equal(manifest.browser_specific_settings.gecko.strict_min_version, '128.0');
});

test('texts from Crowdin and the game are never read as HTML', () => {
  for (const file of fs.readdirSync(path.join(extDir, 'src'))) {
    assert.doesNotMatch(fs.readFileSync(path.join(extDir, 'src', file), 'utf8'), /innerHTML|outerHTML|insertAdjacentHTML|document\.write/, file);
  }
});

// Firefox checks update_url for new versions of a self-distributed add-on. updates.json must list the version in
// the manifest, or a release would never reach anyone; its link is the signed .xpi on that version's GitHub release.
test('Firefox finds updates in updates.json, which lists this version and its release download', () => {
  const repo = 'jeek313/CoM_MOTD_Crowdin_PL_Injector';
  const gecko = manifest.browser_specific_settings.gecko;
  assert.equal(gecko.update_url, `https://raw.githubusercontent.com/${repo}/main/updates.json`);
  const updates = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'updates.json'), 'utf8'));
  const current = updates.addons[gecko.id].updates.find(u => u.version === manifest.version);
  assert.ok(current, `updates.json has no entry for version ${manifest.version}`);
  assert.equal(current.update_link,
    `https://github.com/${repo}/releases/download/v${manifest.version}/CoM_MOTD_Crowdin_PL_Injector-${manifest.version}.xpi`);
});
