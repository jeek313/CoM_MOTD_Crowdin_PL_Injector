// Lines that many characters have, each in their own voice. The game says them by name: B_Say(self, other, "$WEATHER")
// plays SVM_7_WEATHER for a character with voice 7. Crowdin has one string for all voices with the same words, named
// after one of them (SVM_6_Weather), a group (SVM_MaleVariant1_Weather) or everyone (SVM_Common_Weather).
(function (root) {
  'use strict';
  const NS = (root.CoMPL = root.CoMPL || {});

  // Which voices each group stands for: found by comparing Crowdin's Czech texts with the game's subtitles of each voice.
  const VARIANTS = {
    MALEVARIANT1: [7, 8, 9, 14, 18, 20, 21, 22, 29, 30, 41, 49, 50, 56, 62, 63, 75, 87, 88, 96],
    MALEVARIANT2: [12, 13, 23, 24, 25, 26, 35, 38, 42, 53, 58, 60, 66, 67, 68, 72, 79, 89, 90, 91, 93],
    MALEVARIANT3: [1, 6, 17, 45, 46, 54, 55, 64, 70, 71, 82],
    MALEVARIANT4: [2, 3, 4, 10, 11, 19, 27, 28, 37, 43, 47, 48, 51, 52, 57, 59, 61, 73, 74, 77, 78, 81, 83, 86, 92, 94, 95, 97, 99],
    FEMALEVARIANT1: [31, 34, 36, 39, 40, 44, 76, 80, 85, 100],
    FEMALEVARIANT2: [5, 16, 32, 33, 65, 69, 84],
  };
  const KEY = /^SVM_(?:(\d+|COMMON|(?:FE)?MALEVARIANT\d)_)?(.+)$/;

  const voicesOf = form => VARIANTS[form] || [];

  /**
   * A string's or recording's key taken apart, or null if it isn't one of these lines.
   * @returns {{name: string, form: number|string}|null}  form: a voice, a group, 'COMMON', or '' when the key has none
   */
  function parse(key) {
    const m = KEY.exec(String(key || '').trim().toUpperCase());
    if (!m) return null;
    return { name: m[2], form: m[1] === undefined ? '' : /^\d+$/.test(m[1]) ? Number(m[1]) : m[1] };
  }

  const isForAll = form => form === '' || form === 'COMMON';

  /**
   * How well a string matches who says the line: the lower the better, Infinity when it is someone else's.
   * @param {{voice: number|null, sameWords?: number[]}} line  sameWords: the voices with the same words in the game
   */
  function distance(form, { voice, sameWords = [] }) {
    if (isForAll(form)) return 3;
    if (voice === null) return 4;
    if (form === voice) return 0;
    if (voicesOf(form).includes(voice)) return 1;
    // A group can have a stray voice in common with the speaker: the one with the most voices in common is nearest.
    const common = typeof form === 'number' ? Number(sameWords.includes(form)) : voicesOf(form).filter(v => sameWords.includes(v)).length;
    return common ? 2 + 1 / (1 + common) : Infinity;
  }

  /** Whether a character may say a string. */
  const fits = (form, line) => distance(form, line) < Infinity;

  /**
   * The Crowdin string of a line. Of several that fit equally well, the selected one.
   * @param {{id: string, key: string}[]} strings  all strings of the line
   */
  function pick(strings, line, selectedId = null) {
    const near = strings.map(string => ({ string, far: distance((parse(string.key) || {}).form, line) }));
    const selected = near.find(n => n.string.id === selectedId && n.far < Infinity);
    if (selected) return selected.string;
    return near.length ? near.reduce((best, n) => (n.far < best.far ? n : best)).string : null;
  }

  const api = { parse, fits, pick, voicesOf };
  NS.sharedLines = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
