'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { findMarks, segments, nodes } = require('../CoM_MOTD_Crowdin_PL_Injector/src/termMarks.js');

const term = (text, uid = text) => ({ text, uid, attrs: [['class', 'term_item'], ['data-term-uid', uid]] });
const marked = (text, terms) => findMarks(text, terms).map(m => text.slice(m.start, m.end));

test('marks a name, also with a Polish ending', () => {
  assert.deepEqual(marked('Albyn przysłał mnie. Albynowi ufam, z Albynem pracuję.', [term('Albyn')]), ['Albyn', 'Albynowi', 'Albynem']);
});

test('a name ending in a vowel matches its declined forms', () => {
  assert.deepEqual(marked('W Myrtanie, dla Myrtany, o Myrtanę.', [term('Myrtana')]), ['Myrtanie', 'Myrtany', 'Myrtanę']);
});

test('matching ignores case', () => {
  assert.deepEqual(marked('ARCHOLOSU nie oddamy.', [term('Archolos')]), ['ARCHOLOSU']);
});

test('only whole words count: no match inside or across a longer word', () => {
  assert.deepEqual(marked('Kalbyn i Albynowianin.', [term('Albyn')]), []);
});

test('short terms must match a whole word exactly', () => {
  assert.deepEqual(marked('Kapitan Kap i Kapa.', [term('Kap')]), ['Kap']);
});

test('multi-word terms are marked as one, each word declined', () => {
  assert.deepEqual(marked('Widziałem Gerolda Ellerbacha.', [term('Gerold Ellerbach')]), ['Gerolda Ellerbacha']);
});

test('the longer of two overlapping terms wins', () => {
  const marks = findMarks('Przy Silbach Gate stoi straż.', [term('Silbach'), term('Silbach Gate')]);
  assert.equal(marks.length, 1);
  assert.equal(marks[0].term.text, 'Silbach Gate');
});

test('English words that are not in the Polish text mark nothing', () => {
  assert.deepEqual(marked('Albyn przysłał mnie po ostatniej powodzi.', [term('flood'), term('help')]), []);
});

test('regex characters in a term are taken literally', () => {
  assert.deepEqual(marked('Kościół St. John i Stajohn.', [term('St. John')]), ['St. John']);
});

test('the same term marked twice in English is looked for once', () => {
  assert.equal(findMarks('Albyn i Albyn.', [term('Albyn', 'u1'), term('Albyn', 'u2')]).length, 2);
  assert.ok(findMarks('Albyn i Albyn.', [term('Albyn', 'u1'), term('Albyn', 'u2')]).every(m => m.term.uid === 'u1'));
});

test('segments cover the whole text, marked parts carry their term', () => {
  const t = term('Albyn');
  assert.deepEqual(segments('Albyn przysłał mnie, Albyna nie ma.', [t]), [
    { text: 'Albyn', term: t },
    { text: ' przysłał mnie, ', term: null },
    { text: 'Albyna', term: t },
    { text: ' nie ma.', term: null },
  ]);
  assert.deepEqual(segments('Bez nazw.', [t]), [{ text: 'Bez nazw.', term: null }]);
  assert.deepEqual(segments('Bez nazw.', []), [{ text: 'Bez nazw.', term: null }]);
});

test('nodes: plain text, and copies of Crowdin\'s marks that are known as copies', () => {
  const { fakeDom } = require('./helpers/fakeDom.js');
  const doc = fakeDom(), box = doc.createElement('div');
  box.append(...nodes(doc, '<b>Albyn</b>', [{ text: 'Albyn', uid: '7', attrs: [['class', 'term_item'], ['data-term-uid', '7'], ['0bad name', 'x']] }]));
  assert.equal(box.textContent, '<b>Albyn</b>');
  const [mark, ...more] = box.children;
  assert.deepEqual([more.length, mark.textContent, mark.className, mark.dataset.termUid, mark.hasAttribute('data-com-motd-copy')], [0, 'Albyn', 'term_item', '7', true]);
});
