// Translated and approved percentages, counted as Crowdin does in its Files tab: in English words, rounded down.
(function (root) {
  'use strict';
  const NS = (root.CoMPL = root.CoMPL || {});

  /** A word is anything between spaces that has a letter or a digit in it. */
  const count = text => text.split(/\s+/).filter(piece => /[\p{L}\p{N}]/u.test(piece)).length;

  /**
   * @param {{en: string, status: string}[]} strings  from crowdinStrings
   * @returns {{words: number, translatedWords: number, approvedWords: number, translated: number, approved: number}|null}
   *   the last two in %; null when there are no words
   */
  function progress(strings) {
    let words = 0, translatedWords = 0, approvedWords = 0;
    for (const { en, status } of strings) {
      const n = count(en);
      words += n;
      if (status !== 'untranslated') translatedWords += n;
      if (status === 'approved') approvedWords += n;
    }
    const percent = part => Math.floor((100 * part) / words);
    return words ? { words, translatedWords, approvedWords, translated: percent(translatedWords), approved: percent(approvedWords) } : null;
  }

  const api = { count, progress };
  NS.wordCount = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
