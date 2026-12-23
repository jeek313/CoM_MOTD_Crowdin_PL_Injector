'use strict';
// Crowdin's own text boxes and Save button in both views, as seen on 2026-12-23, in a fake page.
const { sideBySideList } = require('./fakeRows.js');

/**
 * @param {'comfortable'|'side-by-side'} view
 * @param {Object<string, string>} texts  string's ID -> its saved translation; the first one is selected
 * @returns {object}  `saved`: [id, text] for everything Crowdin has saved; `heard`: IDs of strings whose box reported a change
 */
function fakeEditor(doc, view, texts) {
  const saved = [], heard = [], isSideBySide = view === 'side-by-side', ids = Object.keys(texts);
  const make = (tag, id) => { const el = doc.createElement(tag); if (id) el.id = id; return el; };
  const button = make('button', isSideBySide ? '' : 'suggest_translation');
  let list = null, selected = null, phrase = null, box = null;

  const boxOf = id => (isSideBySide ? doc.getElementById(`area-${id}_-1`) : id === selected ? box : null);
  const tickOf = id => list.row(id).querySelector('input');
  const isTicked = id => (isSideBySide ? tickOf(id).checked === true : id === selected);
  const changed = () => ids.filter(id => isTicked(id) && boxOf(id).value !== texts[id]);
  const update = () => { button.disabled = !changed().length; };
  const listen = (node, idOf) => node.addEventListener('input', () => { heard.push(idOf()); update(); });
  button.addEventListener('click', () => { for (const id of changed()) { texts[id] = boxOf(id).value; saved.push([id, texts[id]]); } update(); });

  if (isSideBySide) {
    list = sideBySideList(doc, ids.map(id => ({ id, cs: texts[id] })));
    const root = make('div', 'suggestion-actions-panel-root');
    button.className = 'btn suggest_translation';
    root.append(make('button'), button);
    doc.body.append(root);
    for (const id of ids) listen(boxOf(id), () => id);
  } else {
    const container = make('div', 'translation_container');
    phrase = make('div', 'source_phrase_container');
    box = make('textarea', 'translation');
    container.append(phrase, box, button);
    doc.body.append(container);
    listen(box, () => selected);
  }

  /** Selects a string as a click in Crowdin does: in Side-by-Side only its row is ticked then. */
  function select(id) {
    selected = id;
    if (isSideBySide) {
      for (const other of ids) {
        list.row(other).querySelector('.proofread-string-translation').classList.toggle('selected', other === id);
        tickOf(other).checked = other === id;
      }
    } else {
      phrase.setAttribute('data-translation-id', id);
      box.value = texts[id];
    }
    update();
  }
  select(ids[0]);
  return { saved, heard, button, boxOf, select, tick: (id, isOn = true) => { tickOf(id).checked = isOn; update(); } };
}

module.exports = { fakeEditor };
