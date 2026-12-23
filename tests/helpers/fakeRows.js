'use strict';
// Crowdin's Side-by-Side list, as seen on 2026-12-23, in a fake page.

function make(doc, tag, cls, id, ...children) {
  const el = doc.createElement(tag);
  if (cls) el.className = cls;
  if (id) el.id = id;
  el.append(...children);
  return el;
}

/** One row. `en` may be an element, for texts with glossary marks. */
function rowOf(doc, { id, key = `KEY_${id}`, en = `en ${id}`, cs = `cs ${id}` }) {
  const source = make(doc, 'div', 'source-string-container', '', make(doc, 'span', 'source-string', '', en));
  const area = make(doc, 'textarea', 'side-by-side-textarea', `area-${id}_-1`);
  area.value = cs;
  const tick = make(doc, 'input');
  tick.setAttribute('type', 'checkbox');
  return make(doc, 'li', 'proofread-string-wrapper side-by-side side-by-side--bilingual', '',
    make(doc, 'div', 'phrase-left', '', make(doc, 'label', 'checkbox', '', tick), make(doc, 'div', '', `phrase_${id}`, make(doc, 'div', 'flex flex-column', '', source, make(doc, 'div', 'source-string-key', '', key)))),
    make(doc, 'div', 'phrase-right proofread-string-translations', '', make(doc, 'div', 'proofread-string-translation', `suggestion_${id}_9_-1`, area)));
}

/**
 * Puts the list into the page, instead of the one there.
 * @returns {{list: Element, scroller: Element, title: Element, row: (id) => Element, show: (rows) => void}}  show: another page of the list
 */
function sideBySideList(doc, rows) {
  const old = doc.getElementById('phrases');
  if (old) old.remove();
  const list = make(doc, 'ul', '', 'texts_list');
  const title = make(doc, 'div', 'proofread-phrases-title', '', make(doc, 'div', 'phrase-left', '', make(doc, 'div', 'mini-container', '', 'Source string')), make(doc, 'div', 'phrase-right', '', make(doc, 'div', 'mini-container proofread-phrases-header__translation', '', 'Translation')));
  const scroller = make(doc, 'div', 'proofread-phrases-inner-wysiwyg', '', title, list);
  doc.body.append(make(doc, 'div', '', 'phrases', scroller));
  const show = next => list.replaceChildren(...next.map(r => rowOf(doc, typeof r === 'object' ? r : { id: r })));
  show(rows);
  return { list, scroller, title, show, row: id => doc.getElementById(`phrase_${id}`).closest('.proofread-string-wrapper') };
}

module.exports = { sideBySideList };
