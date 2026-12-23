'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const pageBridge = require('../CoM_MOTD_Crowdin_PL_Injector/src/pageBridge.js');
const { createBridge } = require('../CoM_MOTD_Crowdin_PL_Injector/src/lineJump.js');

/** A page with Crowdin's functions, and the extension's side of the bridge. */
function setup(crowdin, opts) {
  const doc = new EventTarget(), jQuery = fakeJQuery();
  pageBridge.install(doc, () => crowdin, () => jQuery);
  return { doc, jQuery, bridge: createBridge(doc, opts) };
}
/** The page's jQuery, as far as events on the document go. */
function fakeJQuery() {
  let handlers = [];
  const jQuery = () => ({
    on(name, fn) { handlers.push({ name, fn }); return this; },
    off(name) { handlers = handlers.filter(h => h.name !== name); return this; },
  });
  jQuery.trigger = (type, data) => handlers.filter(h => h.name.split('.')[0] === type).forEach(h => h.fn({ type }, data));
  return jQuery;
}
function fakeCrowdin() {
  const calls = [];
  return {
    calls,
    plugins: { open_file: { changeFile: id => { calls.push(['changeFile', id]); } } },
    phrases: {
      go_page: n => { calls.push(['go_page', n]); return true; },
      buildPhrasesRequestParams: () => ({ project_id: '489635', file_id: '15922', filter: 0, query: 'Jorn', custom_filter: '{}', page: null, target_language_ids: [], more: { a: 1 }, some: undefined }),
      delete_all: () => { calls.push(['delete_all']); },
    },
  };
}

test('openFile and goPage call Crowdin\'s own functions', async () => {
  const crowdin = fakeCrowdin(), { bridge } = setup(crowdin);
  await bridge.call('openFile', '15920');
  await bridge.call('goPage', 3);
  assert.deepEqual(crowdin.calls, [['changeFile', 15920], ['go_page', 3]]);
});

test('listParams gives the plain fields of the list the user sees', async () => {
  assert.deepEqual(await setup(fakeCrowdin()).bridge.call('listParams'), { project_id: '489635', file_id: '15922', filter: 0, query: 'Jorn', custom_filter: '{}' });
});

test('the bridge calls only its five methods, with numbers only', async () => {
  const crowdin = fakeCrowdin(), { bridge } = setup(crowdin);
  for (const [method, arg] of [['delete_all'], ['constructor'], ['__proto__'], ['openFile', '15920;x'], ['openFile'], ['goPage', 0], ['goPage', 1.5], ['goPage', '../2']]) {
    await assert.rejects(bridge.call(method, arg), `${method} ${arg}`);
  }
  assert.deepEqual(crowdin.calls, []);
});

test('a save is passed on once, with the string\'s ID', async () => {
  const { doc, jQuery, bridge } = setup(fakeCrowdin()), details = [];
  doc.addEventListener('com-motd-pl:saved', e => details.push(e.detail));
  jQuery.trigger('update_translation', { translation_id: 567136 });
  assert.deepEqual(details, []); // nobody has asked yet
  await bridge.call('watchSaves');
  await bridge.call('watchSaves');
  jQuery.trigger('update_translation', { success: true, translation_id: 567136, suggestion: { text: 'Ahoj.' } });
  assert.deepEqual(details, ['"567136"']);
  for (const other of [undefined, null, {}, { translation_id: 'x' }]) jQuery.trigger('update_translation', other);
  assert.equal(details.length, 1);
});

test('movesOn is false when the setting is missing', async () => {
  const movesOn = settings => setup({ user: { settings } }).bridge.call('movesOn');
  assert.deepEqual([await movesOn({ editor_auto_move_next_string: true }), await movesOn({ editor_auto_move_next_string: false }), await movesOn({}), await movesOn(undefined)], [true, false, false, false]);
  assert.equal(await setup({}).bridge.call('movesOn'), false);
});

test('a function that Crowdin no longer has, or that throws, is an error', async () => {
  await assert.rejects(setup({}).bridge.call('openFile', '1'));
  await assert.rejects(setup(undefined).bridge.call('listParams'));
  await assert.rejects(setup({ phrases: { go_page: () => { throw new Error('no'); } } }).bridge.call('goPage', 1));
});

test('only JSON text crosses between the worlds', async () => {
  const { doc, bridge } = setup(fakeCrowdin()), details = [];
  for (const name of ['com-motd-pl:call', 'com-motd-pl:reply']) doc.addEventListener(name, e => details.push(e.detail));
  await bridge.call('goPage', 2);
  assert.equal(details.length, 2);
  assert.ok(details.every(d => typeof d === 'string'));
  assert.deepEqual(details.map(d => Object.keys(JSON.parse(d)).sort().join()).sort(), ['arg,id,method', 'id,ok,value']); // the answer comes at once, inside the call
});

test('events that are not calls are ignored', () => {
  const crowdin = fakeCrowdin(), { doc } = setup(crowdin);
  for (const detail of [null, 'not json', '5', '{}', 'null', { id: 1, method: 'goPage', arg: 1 }]) doc.dispatchEvent(new CustomEvent('com-motd-pl:call', { detail }));
  assert.deepEqual(crowdin.calls, []);
});

test('no answer: an error after a while; two calls get their own answers', async () => {
  await assert.rejects(createBridge(new EventTarget(), { timeoutMs: 5 }).call('goPage', 1), /answer/);
  const { bridge } = setup(fakeCrowdin());
  const [params, went] = await Promise.all([bridge.call('listParams'), bridge.call('goPage', 2)]);
  assert.equal(params.file_id, '15922');
  assert.equal(went, true);
});
