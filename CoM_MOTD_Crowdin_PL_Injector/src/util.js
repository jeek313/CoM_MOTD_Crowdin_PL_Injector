// Small shared helpers.
(function (root) {
  'use strict';
  const NS = (root.CoMPL = root.CoMPL || {});

  /** Lets async work check that it still belongs to the newest request. */
  function createLatestGuard() {
    let current = 0;
    return {
      next: () => ++current,
      isCurrent: token => token === current,
    };
  }

  function debounce(fn, ms) {
    let timer = null;
    return function (...args) {
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(this, args), ms);
    };
  }

  /** m:ss, rounded down (positions) or, with up: true, up (lengths: a 0.96 s line is 0:01, not 0:00). */
  function formatTime(seconds, { up = false } = {}) {
    const s = Number.isFinite(seconds) && seconds > 0 ? (up ? Math.ceil(seconds - 0.001) : Math.floor(seconds)) : 0;
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  /** True for a dark rgb()/rgba() colour (relative luminance below 0.5). */
  function isDarkColor(css) {
    const m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?/i.exec(String(css || ''));
    if (!m) return false;
    if (m[4] !== undefined && Number(m[4]) === 0) return false;
    const lin = c => {
      const v = Number(c) / 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    };
    const luminance = 0.2126 * lin(m[1]) + 0.7152 * lin(m[2]) + 0.0722 * lin(m[3]);
    return luminance < 0.5;
  }

  const TEXT_STYLE = ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'lineHeight', 'letterSpacing', 'color'];

  /** The font and colour of a computed style, to give another element the same look. */
  function textStyle(computed) {
    if (!computed) return null;
    const out = {};
    for (const k of TEXT_STYLE) out[k] = computed[k];
    return out;
  }

  const api = { createLatestGuard, debounce, formatTime, isDarkColor, textStyle };
  NS.util = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
