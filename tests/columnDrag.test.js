'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const columnDrag = require('../CoM_MOTD_Crowdin_PL_Injector/src/columnDrag.js');
const { fakeDom } = require('./helpers/fakeDom.js');
const { moved, validOrder } = columnDrag;

test('moved', () => {
  assert.deepEqual(moved(['en', 'cs', 'pl'], 'pl', 'cs'), ['en', 'pl', 'cs']);
  assert.deepEqual(moved(['en', 'cs', 'pl'], 'en', null), ['cs', 'pl', 'en']);
  assert.deepEqual(moved(['en', 'cs', 'pl'], 'en', 'en'), ['en', 'cs', 'pl']);
});

test('validOrder: anything but the three languages gives the default', () => {
  const fallback = ['en', 'pl', 'cs'];
  for (const saved of [undefined, null, 'en', {}, ['en', 'cs'], ['en', 'cs', 'cs'], ['en', 'cs', 'pl', 'de'], ['en', 'cs', 'pl', 'pl'], ['en', 'cs', 'de']]) assert.deepEqual(validOrder(saved, fallback), fallback);
  assert.deepEqual(validOrder(['pl', 'cs', 'en'], fallback), ['pl', 'cs', 'en']);
  assert.notEqual(validOrder(null, fallback), fallback); // a copy
});

/** Three headings of 100 px next to each other, in a page that notes what reaches it. */
function setup() {
  const doc = fakeDom(), drops = [], reached = [];
  const nodes = ['en', 'cs', 'pl'].map((id, i) => {
    const node = doc.createElement('span');
    node.id = id;
    node.rect = { left: i * 100, width: 100 };
    node.addEventListener('click', () => reached.push(`click ${id}`));
    doc.body.append(node);
    return node;
  });
  doc.body.addEventListener('keydown', e => reached.push(e.key));
  const drag = columnDrag.create(doc, { items: () => nodes.map(node => ({ id: node.id, node })), onDrop: (id, before) => drops.push([id, before]) });
  for (const node of nodes) drag.attach(node, node.id);
  const send = (type, x, more = {}) => doc.body.dispatch(type, { clientX: x, buttons: type === 'pointerup' ? 0 : 1, ...more });
  const press = (id, x, more = {}) => doc.getElementById(id).dispatch('pointerdown', { clientX: x, button: 0, buttons: 1, ...more });
  const marks = () => nodes.filter(n => n.hasAttribute('data-drop')).map(n => [n.id, n.dataset.drop]);
  const left = () => doc.documentElement.listeners.length;
  return { doc, nodes, drops, reached, send, press, marks, left };
}

test('dragging past the middle of another heading marks the place, and dropping moves', () => {
  const t = setup();
  t.press('pl', 250);
  t.send('pointermove', 160);
  assert.deepEqual(t.marks(), []); // still behind the middle of the one before it
  t.send('pointermove', 140);
  assert.deepEqual(t.marks(), [['cs', 'before']]);
  t.send('pointermove', 20);
  assert.deepEqual(t.marks(), [['en', 'before']]);
  t.send('pointermove', 140);
  t.send('pointerup', 140);
  assert.deepEqual([t.drops, t.marks(), t.nodes.some(n => n.hasAttribute('data-dragged'))], [[['pl', 'cs']], [], false]);

  t.press('en', 50);
  t.send('pointermove', 290);
  assert.deepEqual(t.marks(), [['pl', 'after']]);
  t.send('pointerup', 290);
  assert.deepEqual(t.drops[1], ['en', null]);

  t.press('en', 50);
  t.send('pointermove', 120); // its own place
  t.send('pointerup', 120);
  assert.equal(t.drops.length, 2);
});

test('under 4 px it stays a click', () => {
  const t = setup();
  t.press('pl', 201);
  t.send('pointermove', 198);
  assert.equal(t.nodes[2].hasAttribute('data-dragged'), false);
  t.send('pointerup', 198);
  t.nodes[2].click();
  assert.deepEqual([t.drops, t.reached, t.left()], [[], ['click pl'], 0]);
});

test('only the main button drags', () => {
  const t = setup();
  t.press('pl', 250, { button: 2 });
  assert.equal(t.left(), 0);
});

test('Esc cancels, and the key does not reach Crowdin', () => {
  const t = setup();
  t.press('pl', 250);
  t.send('pointermove', 20);
  t.send('keydown', 0, { key: 'a' });
  t.send('keydown', 0, { key: 'Escape' });
  assert.deepEqual([t.marks(), t.reached], [[], ['a']]);
  t.send('pointermove', 10);
  assert.deepEqual(t.marks(), []);
  t.send('pointerup', 10);
  t.nodes[2].click(); // the button that was still down
  t.doc.runTimers();
  assert.deepEqual([t.drops, t.reached, t.left()], [[], ['a'], 0]);
  t.send('keydown', 0, { key: 'Escape' });
  assert.deepEqual(t.reached, ['a', 'Escape']);
});

test('let go outside the window, or pointercancel: nothing moves, no mark is left', () => {
  for (const [type, more] of [['pointermove', { buttons: 0 }], ['pointercancel', {}]]) {
    const t = setup();
    t.press('pl', 250);
    t.send('pointermove', 20);
    t.send(type, 20, more);
    t.doc.runTimers();
    assert.deepEqual([t.drops, t.marks(), t.nodes[2].hasAttribute('data-dragged'), t.left()], [[], [], false, 0]);
  }
});

test('the click that ends a drag does nothing', () => {
  const t = setup();
  t.press('pl', 250);
  t.send('pointermove', 20);
  t.send('pointerup', 20);
  t.nodes[2].click();
  assert.deepEqual(t.reached, []);
  t.doc.runTimers();
  t.nodes[2].click();
  assert.deepEqual([t.reached, t.left()], [['click pl'], 0]);
});
