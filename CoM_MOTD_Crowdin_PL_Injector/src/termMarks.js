// Finds Crowdin's glossary terms (marked in the English line) in the Polish line, so they can be marked
// there too. Only words spelled alike in both languages match, mostly names and places; Polish endings
// are allowed ("Albyn" → "Albynowi", "Myrtana" → "Myrtanie").
(function (root) {
  'use strict';
  const NS = (root.CoMPL = root.CoMPL || {});

  const WORD_CHAR = '\\p{L}\\p{N}';
  const MAX_ENDING = 4;     // letters a Polish ending may add
  const MIN_DECLINED = 4;   // shorter words must match exactly
  const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  function wordPattern(word) {
    const length = Array.from(word).length;
    if (length < MIN_DECLINED || !/[\p{L}]$/u.test(word)) return escape(word);
    // A final vowel changes when the word is declined (Myrtana → Myrtany), so leave it out.
    const stem = length > MIN_DECLINED && /[aeiouy]$/i.test(word) ? word.slice(0, -1) : word;
    return `${escape(stem)}\\p{L}{0,${MAX_ENDING}}`;
  }

  function termRegex(text) {
    const words = String(text || '').trim().split(/\s+/).filter(Boolean);
    if (!words.length || words.join(' ').length < 2) return null;
    return new RegExp(`(?<![${WORD_CHAR}])${words.map(wordPattern).join('[\\s\\u00a0]+')}(?![${WORD_CHAR}])`, 'giu');
  }

  /**
   * @param {string} text  the Polish line
   * @param {{text: string, uid: string, attrs: string[][]}[]} terms  the terms Crowdin marked in the English line
   * @returns {{start: number, end: number, term: object}[]}  in text order, never overlapping
   */
  function findMarks(text, terms) {
    const seen = new Set();
    const unique = [];
    for (const t of terms || []) {
      const k = String(t.text || '').trim().toLowerCase();
      if (k && !seen.has(k)) { seen.add(k); unique.push(t); }
    }
    unique.sort((a, b) => b.text.length - a.text.length); // longer terms first: they win overlaps
    const marks = [];
    for (const t of unique) {
      const re = termRegex(t.text);
      if (!re) continue;
      for (const m of String(text || '').matchAll(re)) {
        const start = m.index, end = m.index + m[0].length;
        if (!marks.some(o => start < o.end && o.start < end)) marks.push({ start, end, term: t });
      }
    }
    return marks.sort((a, b) => a.start - b.start);
  }

  /** The text split into plain and marked parts: [{text, term|null}]. */
  function segments(text, terms) {
    const s = String(text || '');
    const out = [];
    let at = 0;
    for (const m of findMarks(s, terms)) {
      if (m.start > at) out.push({ text: s.slice(at, m.start), term: null });
      out.push({ text: s.slice(m.start, m.end), term: m.term });
      at = m.end;
    }
    if (at < s.length || !out.length) out.push({ text: s.slice(at), term: null });
    return out;
  }

  /** The text for the page, literally, with copies of Crowdin's marks around the terms. */
  function nodes(doc, text, terms) {
    return segments(text, terms).map(({ text: piece, term }) => {
      if (!term) return doc.createTextNode(piece);
      const mark = doc.createElement('span');
      for (const [name, value] of term.attrs) {
        try { mark.setAttribute(name, value); } catch (_) { /* skip a name the DOM won't take */ }
      }
      mark.setAttribute('data-com-motd-copy', '');
      mark.textContent = piece;
      return mark;
    });
  }

  const api = { findMarks, segments, nodes };
  NS.termMarks = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
