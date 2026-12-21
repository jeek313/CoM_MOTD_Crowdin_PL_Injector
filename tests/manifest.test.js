'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const extDir = path.join(__dirname, '..', 'CoM_MOTD_Crowdin_PL_Injector');
const manifest = JSON.parse(fs.readFileSync(path.join(extDir, 'manifest.json'), 'utf8'));
const scripts = manifest.content_scripts[0].js;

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
  assert.deepEqual([...scripts].sort(), srcFiles);
  assert.equal(scripts[scripts.length - 1], 'src/main.js');
  for (const file of scripts) {
    const text = fs.readFileSync(path.join(extDir, file), 'utf8');
    for (const [, dep] of text.matchAll(/require\('\.\/([\w]+)\.js'\)/g)) {
      assert.ok(scripts.indexOf(`src/${dep}.js`) < scripts.indexOf(file), `${file} needs src/${dep}.js loaded first`);
    }
  }
});
