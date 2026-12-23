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

  /** A computed colour, rgb()/rgba() or color(srgb …), which browsers use for mixed colours: [r, g, b, alpha], each 0 to 1. */
  function parseColor(css) {
    const m = /^(rgba?|color)\(\s*(?:srgb\s+)?([\d.e-]+)[,\s]+([\d.e-]+)[,\s]+([\d.e-]+)(?:[,\s/]+([\d.e-]+))?\s*\)$/i.exec(String(css || '').trim());
    if (!m) return null;
    const most = m[1].toLowerCase() === 'color' ? 1 : 255;
    return [m[2] / most, m[3] / most, m[4] / most, m[5] === undefined ? 1 : Number(m[5])];
  }

  /** True for a dark colour (relative luminance below 0.5). */
  function isDarkColor(css) {
    const color = parseColor(css);
    if (!color || color[3] === 0) return false;
    const [r, g, b] = color.map(v => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.5;
  }

  /**
   * The first solid colour behind an element. A see-through one, such as a stripe or a highlight, doesn't tell the theme.
   * @param {(node: Element) => CSSStyleDeclaration} styleOf  getComputedStyle
   * @returns {string}  '' if there is none
   */
  function backgroundOf(node, styleOf) {
    for (let n = node; n && n.nodeType === 1; n = n.parentElement) {
      const css = styleOf(n).backgroundColor, color = parseColor(css);
      if (color && color[3] === 1) return css;
    }
    return '';
  }

  const TEXT_STYLE = ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'lineHeight', 'letterSpacing', 'color'];

  /** The font and colour of a computed style, to give another element the same look. */
  function textStyle(computed) {
    if (!computed) return null;
    const out = {};
    for (const k of TEXT_STYLE) out[k] = computed[k];
    return out;
  }

  /** Splits status text into plain, **bold** and `code` pieces: [{text, bold?, code?}]. Unpaired marks stay text. */
  function markup(text) {
    const s = String(text || '');
    const out = [];
    const re = /\*\*([^*]+)\*\*|`([^`]+)`/g;
    let last = 0;
    for (let m = re.exec(s); m; m = re.exec(s)) {
      if (m.index > last) out.push({ text: s.slice(last, m.index) });
      out.push(m[1] != null ? { text: m[1], bold: true } : { text: m[2], code: true });
      last = re.lastIndex;
    }
    if (last < s.length) out.push({ text: s.slice(last) });
    return out;
  }

  /** A disk size the way Windows shows it (1024-based): "2.5 GB", "46 MB". */
  function formatSize(bytes) {
    const gb = bytes / 1024 ** 3;
    return gb >= 1 ? `${gb.toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1024 ** 2))} MB`;
  }

  /**
   * Splits long work so that the page stays responsive: `if (pace.isLong()) await pace.pause();`
   * @param {{sliceMs?: number, now?: () => number, yieldFn?: () => Promise<void>}} [opts]
   */
  function createPacer({ sliceMs = 15, now = () => performance.now(), yieldFn = () => new Promise(r => setTimeout(r, 0)) } = {}) {
    let start = now(), longest = 0;
    const longestSliceMs = () => Math.max(longest, now() - start);
    return {
      isLong: () => now() - start >= sliceMs,
      async pause() {
        longest = longestSliceMs();
        await yieldFn();
        start = now();
      },
      longestSliceMs,
    };
  }

  const api = { createLatestGuard, createPacer, debounce, formatTime, formatSize, isDarkColor, backgroundOf, textStyle, markup };
  NS.util = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
