// Reads the game's compiled scripts (GOTHIC.DAT) and subtitles (OU.BIN) from the KM_Scripts??.mod archive. The
// scripts have about 240,000 symbols, so they stay in the file's own bytes, with a few number arrays pointing into
// them; names and values are decoded when asked for.
(function (root) {
  'use strict';
  const NS = (root.CoMPL = root.CoMPL || {});
  const util = NS.util || require('./util.js');
  const vdf = NS.vdf || require('./vdf.js');

  const T = { FLOAT: 1, INT: 2, STRING: 3, CLASS: 4, FUNC: 5, PROTOTYPE: 6, INSTANCE: 7 };
  const F = { CONST: 1, RETURN: 2, MEMBER: 4, EXTERNAL: 8 };
  const OP = {
    LT: 7, GT: 8, MOVI: 9, OR: 11, AND: 12, LE: 15, EQ: 16, NE: 17, GE: 18, ADDMOVI: 19, SUBMOVI: 20, MULMOVI: 21, DIVMOVI: 22,
    NOT: 32, RSR: 60, BL: 61, BE: 62, PUSHI: 64, PUSHV: 65, PUSHVI: 67, MOVS: 70, MOVVF: 72, B: 75, BZ: 76, OBJECT: 80, PUSHVV: 245,
  };
  const ARG32 = new Set([61, 62, 64, 65, 67, 75, 76, 80]);
  const NEWLINE = 0x0a;
  const UNNAMED = 0xff; // the compiler names literals "ÿ10023"

  function badScript() { return new Error('Not a compiled script file'); }

  /**
   * @param {ArrayBuffer} buf  GOTHIC.DAT
   * @param {string} [encoding]
   */
  function parse(buf, encoding = 'windows-1252') {
    const bytes = new Uint8Array(buf);
    const view = new DataView(buf);
    const text = new TextDecoder(encoding);
    let p = 1; // version byte
    const need = n => { if (p + n > bytes.length) throw badScript(); };
    const u32 = () => { need(4); const x = view.getUint32(p, true); p += 4; return x; };
    const lineEnd = from => {
      const end = bytes.indexOf(NEWLINE, from);
      if (end < 0) throw badScript();
      return end;
    };
    const lineAt = from => text.decode(bytes.subarray(from, lineEnd(from)));

    const count = u32();
    if (count > 10000000) throw badScript();
    need(count * 4);
    p += count * 4; // sort table
    const types = new Uint8Array(count), flagBits = new Uint8Array(count), sizes = new Uint16Array(count);
    const parents = new Int32Array(count), addresses = new Int32Array(count).fill(-1);
    const nameAt = new Int32Array(count).fill(-1), valueAt = new Int32Array(count).fill(-1);
    for (let i = 0; i < count; i++) {
      if (u32()) { nameAt[i] = p; p = lineEnd(p) + 1; }
      u32(); // offset / size / return type
      const props = u32();
      const n = props & 0xfff, type = (props >> 12) & 0xf, flags = (props >> 16) & 0x3f;
      need(20);
      p += 20; // file index, line and char positions
      types[i] = type;
      flagBits[i] = flags;
      sizes[i] = n;
      if (!(flags & F.MEMBER)) {
        if (type === T.FLOAT) { need(4 * n); p += 4 * n; }
        else if (type === T.INT) { need(4 * n); valueAt[i] = p; p += 4 * n; }
        else if (type === T.STRING) { valueAt[i] = p; for (let k = 0; k < n; k++) p = lineEnd(p) + 1; }
        else if (type === T.CLASS) u32();
        else if (type === T.FUNC || type === T.PROTOTYPE || type === T.INSTANCE) addresses[i] = u32();
      }
      parents[i] = u32();
    }
    const size = u32();
    need(size);
    const code = bytes.subarray(p, p + size);
    const codeView = new DataView(code.buffer, code.byteOffset, code.byteLength);

    const name = i => (nameAt[i] < 0 ? '' : lineAt(nameAt[i]));
    function value(i) {
      let at = valueAt[i];
      if (at < 0) return null;
      const out = [];
      for (let k = 0; k < sizes[i]; k++) {
        if (types[i] === T.INT) { out.push(view.getInt32(at, true)); at += 4; }
        else { out.push(lineAt(at)); at = lineEnd(at) + 1; }
      }
      return out;
    }

    // Finding a symbol by name: a hash table over the names' bytes (a Map of 150,000 strings would take 35 MB).
    let slots = 16;
    while (slots < count * 2) slots *= 2;
    const table = new Int32Array(slots).fill(-1);
    const nonAscii = new Map(); // the few names with other letters
    const HASH_START = 0x811c9dc5, HASH_STEP = 0x01000193;
    const sameName = (i, j) => {
      for (let a = nameAt[i], b = nameAt[j]; bytes[a] === bytes[b]; a++, b++) if (bytes[a] === NEWLINE) return true;
      return false;
    };
    for (let i = 0; i < count; i++) {
      if (nameAt[i] < 0 || bytes[nameAt[i]] === UNNAMED) continue;
      let hash = HASH_START, ascii = true;
      for (let at = nameAt[i]; bytes[at] !== NEWLINE; at++) {
        if (bytes[at] > 0x7f) ascii = false;
        hash = Math.imul(hash ^ bytes[at], HASH_STEP);
      }
      if (!ascii) { const n = name(i); if (!nonAscii.has(n)) nonAscii.set(n, i); continue; }
      let slot = hash & (slots - 1);
      while (table[slot] >= 0 && !sameName(table[slot], i)) slot = (slot + 1) & (slots - 1);
      if (table[slot] < 0) table[slot] = i;
    }
    function indexOf(wanted) {
      if (nonAscii.has(wanted)) return nonAscii.get(wanted);
      let hash = HASH_START;
      for (let k = 0; k < wanted.length; k++) hash = Math.imul(hash ^ wanted.charCodeAt(k), HASH_STEP);
      for (let slot = hash & (slots - 1); table[slot] >= 0; slot = (slot + 1) & (slots - 1)) {
        const at = nameAt[table[slot]];
        let k = 0;
        while (k < wanted.length && bytes[at + k] === wanted.charCodeAt(k)) k++;
        if (k === wanted.length && bytes[at + k] === NEWLINE) return table[slot];
      }
      return -1;
    }

    const hasCode = i => addresses[i] >= 0 && addresses[i] < code.length;
    const isFunction = i => types[i] === T.FUNC && (flagBits[i] & F.CONST) !== 0 && !(flagBits[i] & F.EXTERNAL) && hasCode(i);
    const isInstance = i => types[i] === T.INSTANCE && (flagBits[i] & F.CONST) !== 0 && hasCode(i);

    // Each body runs until the next body starts (functions may return early).
    const bodies = [];
    for (let i = 0; i < count; i++) if (isFunction(i) || isInstance(i) || (types[i] === T.PROTOTYPE && hasCode(i))) bodies.push(i);
    bodies.sort((a, b) => addresses[a] - addresses[b]);
    const starts = Int32Array.from(bodies, i => addresses[i]);
    const owners = Int32Array.from(bodies);
    /** The position of the first body that starts after an address. */
    function after(address) {
      let lo = 0, hi = starts.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (starts[mid] <= address) lo = mid + 1; else hi = mid; }
      return lo;
    }

    return {
      count,
      code,
      type: i => types[i],
      flags: i => flagBits[i],
      parent: i => parents[i],
      address: i => (i >= 0 && i < count ? addresses[i] : -1),
      name,
      /** Whether the symbol has a name from the source, not a compiler's one for a literal. */
      isNamed: i => nameAt[i] >= 0 && bytes[nameAt[i]] !== UNNAMED,
      value,
      indexOf,
      isFunction: i => i >= 0 && i < count && isFunction(i),
      isInstance: i => i >= 0 && i < count && isInstance(i),
      functionAt(address) {
        for (let k = after(address) - 1; k >= 0 && starts[k] === address; k--) if (isFunction(owners[k])) return owners[k];
        return -1;
      },
      endOf(address) {
        const k = after(address);
        return k < starts.length ? starts[k] : code.length;
      },
      /** Calls visit(op, arg, index, at) for each instruction in [start, end). */
      walk(start, end, visit) {
        let q = start;
        while (q < end) {
          const at = q, op = code[q++];
          let arg = 0, index = 0;
          if (ARG32.has(op)) { if (q + 4 > end) return; arg = codeView.getInt32(q, true); q += 4; }
          else if (op === OP.PUSHVV) { if (q + 5 > end) return; arg = codeView.getInt32(q, true); index = code[q + 4]; q += 5; }
          visit(op, arg, index, at);
        }
      },
    };
  }

  const EVENT = Uint8Array.from('zCEventMessage 0 ', c => c.charCodeAt(0));
  const TEXT_TYPES = new Set([1, 9, 16]); // a 16-bit length, then that many bytes (1 is text)
  const FIXED_SIZES = { 2: 4, 3: 4, 4: 1, 5: 2, 6: 4, 7: 12, 8: 4, 17: 4, 18: 4 };

  /**
   * The Czech subtitles: OU.BIN lists every spoken line as an object whose first two texts are the subtitle and the
   * sound's file name.
   * @returns {Map<string, string>} upper-case line key (no .WAV) -> subtitle
   */
  async function parseSubtitles(buf, encoding = 'windows-1252', opts = {}) {
    const pace = util.createPacer(opts);
    const bytes = new Uint8Array(buf);
    const text = new TextDecoder(encoding);
    const out = new Map();
    const isEvent = at => EVENT.every((c, k) => bytes[at + k] === c);
    let p = 0;
    while ((p = bytes.indexOf(EVENT[0], p)) >= 0) {
      if (!isEvent(p)) { p++; continue; }
      if (pace.isLong()) await pace.pause();
      let q = bytes.indexOf(0x5d, p) + 1; // past the "]" of the object's header
      if (!q) break;
      const texts = [];
      while (texts.length < 2 && q + 3 <= bytes.length) {
        const type = bytes[q++];
        if (TEXT_TYPES.has(type)) {
          const length = bytes[q] | (bytes[q + 1] << 8);
          if (q + 2 + length > bytes.length) break;
          if (type === 1) texts.push(text.decode(bytes.subarray(q + 2, q + 2 + length)));
          q += 2 + length;
        } else if (FIXED_SIZES[type]) q += FIXED_SIZES[type];
        else break;
      }
      if (texts.length === 2) out.set(texts[1].replace(/\.WAV$/i, '').toUpperCase(), texts[0]);
      p = Math.max(q, p + 1);
    }
    return out;
  }

  /** KM_Scripts*.mod archives from a candidate map, language-specific ones (KM_ScriptsCS.mod…) first. */
  function scriptArchives(candidates) {
    return Array.from(candidates)
      .filter(([name]) => /^km_scripts.*\.mod$/i.test(name))
      .sort((a, b) => b[0].length - a[0].length)
      .map(([name, blob]) => ({ name, blob }));
  }

  function encodingFor(archiveName) {
    const m = /km_scripts([a-z]{2})\.mod$/i.exec(String(archiveName || ''));
    const lang = m ? m[1].toLowerCase() : '';
    if (['ru', 'uk', 'be', 'bg', 'sr'].includes(lang)) return 'windows-1251';
    if (['cs', 'pl', 'sk', 'hu', 'hr', 'sl', 'ro'].includes(lang)) return 'windows-1250';
    return 'windows-1252';
  }

  /**
   * Reads GOTHIC.DAT from the first archive that has it.
   * @returns {Promise<{script: object, subtitles: () => Promise<Map<string, string>|null>}|null>} null when none does
   */
  async function load(archives) {
    for (const archive of archives) {
      try {
        const { files } = await vdf.readArchiveIndex(archive.blob);
        const dat = files.find(f => f.name === 'GOTHIC.DAT');
        if (!dat) continue;
        const encoding = encodingFor(archive.name);
        const script = parse(await vdf.readEntryBytes(archive.blob, dat), encoding);
        const ou = files.find(f => f.name === 'OU.BIN');
        return { script, subtitles: async () => (ou ? parseSubtitles(await vdf.readEntryBytes(archive.blob, ou), encoding) : null) };
      } catch (err) {
        if (root.console) console.warn('[CoM_MOTD_Crowdin_PL_Injector] could not read scripts from', archive.name, err);
      }
    }
    return null;
  }

  const api = { T, F, OP, parse, parseSubtitles, scriptArchives, encodingFor, load };
  NS.scriptFile = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
