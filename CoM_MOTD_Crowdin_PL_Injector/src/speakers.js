// Who speaks each voice line, read from the game's compiled scripts (GOTHIC.DAT in KM_Scripts??.mod).
// Every dialog line is played by AI_Output(speaker, listener, "LINE_NAME"): "other" is the hero, "self" is
// the NPC the dialog belongs to (or whoever TRIA_Next handed the word to). Shared SVM lines belong to a
// voice set, so for those we list the characters that use it.
(function (root) {
  'use strict';
  const NS = (root.CoMPL = root.CoMPL || {});
  const vdf = NS.vdf || require('./vdf.js');

  const T = { FLOAT: 1, INT: 2, STRING: 3, CLASS: 4, FUNC: 5, PROTOTYPE: 6, INSTANCE: 7 };
  const F = { CONST: 1, MEMBER: 4, EXTERNAL: 8 };
  const OP = { MOVI: 9, BL: 61, BE: 62, PUSHI: 64, PUSHV: 65, PUSHVI: 67, MOVS: 70, MOVVF: 72, PUSHVV: 245 };
  const ARG32 = new Set([61, 62, 64, 65, 67, 75, 76, 80]);
  const MAX_LISTED = 6;
  // Voice constants end in a style when one actor has several voices (VOICE_ADAM_ZEJMO_BADASS).
  const STYLES = { NORMAL: 'normal', BADASS: 'badass', OLDMAN: 'old man', OLD: 'old', SPECIAL: 'special' };

  /** "VOICE_ADAM_ZEJMO_BADASS" -> "Adam Zejmo (badass)"; null for VOICE_UNUSED. The names have no diacritics. */
  function actorName(constName) {
    const words = constName.replace(/^VOICE_/, '').split('_').filter(Boolean);
    if (!words.length || words.join('_') === 'UNUSED') return null;
    const style = words.length > 1 && STYLES[words[words.length - 1]] ? STYLES[words.pop()] : null;
    const name = words.map(w => w[0] + w.slice(1).toLowerCase()).join(' ');
    return style ? `${name} (${style})` : name;
  }

  function badScript() { return new Error('Not a compiled script file'); }

  /** Parses a compiled Daedalus script. Returns {syms, code, byName: Map<name, index>}. */
  function parseDat(buf, encoding = 'windows-1252') {
    const bytes = new Uint8Array(buf);
    const view = new DataView(buf);
    const text = new TextDecoder(encoding);
    let p = 1; // version byte
    const need = n => { if (p + n > bytes.length) throw badScript(); };
    const u32 = () => { need(4); const x = view.getUint32(p, true); p += 4; return x; };
    const i32 = () => { need(4); const x = view.getInt32(p, true); p += 4; return x; };
    const line = () => {
      const end = bytes.indexOf(0x0a, p);
      if (end < 0) throw badScript();
      const s = text.decode(bytes.subarray(p, end));
      p = end + 1;
      return s;
    };

    const count = u32();
    if (count > 10000000) throw badScript();
    need(count * 4);
    p += count * 4; // sort table
    const syms = new Array(count);
    const byName = new Map();
    for (let i = 0; i < count; i++) {
      const name = u32() ? line() : '';
      u32(); // offset / size / return type
      const props = u32();
      const n = props & 0xfff, type = (props >> 12) & 0xf, flags = (props >> 16) & 0x3f;
      need(20);
      p += 20; // file index, line and char positions
      const s = { name, type, flags, parent: -1 };
      if (!(flags & F.MEMBER)) {
        if (type === T.FLOAT) { need(4 * n); p += 4 * n; }
        else if (type === T.INT) { s.value = []; for (let k = 0; k < n; k++) s.value.push(i32()); }
        else if (type === T.STRING) { s.value = []; for (let k = 0; k < n; k++) s.value.push(line()); }
        else if (type === T.CLASS) i32();
        else if (type === T.FUNC || type === T.PROTOTYPE || type === T.INSTANCE) s.address = i32();
      }
      s.parent = i32();
      syms[i] = s;
      if (name && !byName.has(name)) byName.set(name, i);
    }
    const size = u32();
    need(size);
    return { syms, code: bytes.subarray(p, p + size), byName };
  }

  /** Calls visit(op, arg, index) for each instruction in [start, end). */
  function walk(code, start, end, visit) {
    const view = new DataView(code.buffer, code.byteOffset, code.byteLength);
    let p = start;
    while (p < end) {
      const op = code[p++];
      let arg = 0, index = 0;
      if (ARG32.has(op)) { if (p + 4 > end) return; arg = view.getInt32(p, true); p += 4; }
      else if (op === OP.PUSHVV) { if (p + 5 > end) return; arg = view.getInt32(p, true); index = code[p + 4]; p += 5; }
      visit(op, arg, index);
    }
  }

  function emptyMap() {
    return { speakerOf: () => null, charactersWithVoice: () => [], actorOfVoice: () => null, lines: 0 };
  }

  /**
   * @param {{syms, code, byName}} dat
   * @param {{yieldFn?: () => Promise<void>, yieldEvery?: number}} [opts]  lets the page breathe during the work
   */
  async function analyze(dat, opts = {}) {
    const { syms, code, byName } = dat;
    const yieldFn = opts.yieldFn || (() => new Promise(r => setTimeout(r, 0)));
    const yieldEvery = opts.yieldEvery || 2000;
    const id = name => (byName.has(name) ? byName.get(name) : -1);
    const C_NPC = id('C_NPC'), C_INFO = id('C_INFO');
    const NPC_NAME = id('C_NPC.NAME'), NPC_VOICE = id('C_NPC.VOICE');
    const INFO_NPC = id('C_INFO.NPC'), INFO_FN = id('C_INFO.INFORMATION');
    const AI_OUTPUT = id('AI_OUTPUT');
    if ([C_NPC, C_INFO, NPC_NAME, NPC_VOICE, INFO_NPC, INFO_FN, AI_OUTPUT].includes(-1)) return emptyMap();
    const SELF = id('SELF'), OTHER = id('OTHER'), HERO_VAR = id('HERO'), TRIA_NEXT = id('TRIA_NEXT');

    const classOf = i => {
      for (let k = 0, at = i; at >= 0 && at < syms.length && k < 6; k++, at = syms[at].parent) {
        if (syms[at].type === T.CLASS) return at;
      }
      return -1;
    };
    const hasCode = s => s.address >= 0 && s.address < code.length;
    const isFunction = s => s.type === T.FUNC && (s.flags & F.CONST) && !(s.flags & F.EXTERNAL) && hasCode(s);
    const isInstance = s => s.type === T.INSTANCE && (s.flags & F.CONST) && hasCode(s);

    // Each body runs until the next body starts (functions may return early).
    const starts = [];
    syms.forEach(s => { if (isFunction(s) || isInstance(s) || (s.type === T.PROTOTYPE && hasCode(s))) starts.push(s.address); });
    const sorted = Array.from(new Set(starts)).sort((a, b) => a - b);
    const endOf = addr => {
      let lo = 0, hi = sorted.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (sorted[mid] <= addr) lo = mid + 1; else hi = mid; }
      return lo < sorted.length ? sorted[lo] : code.length;
    };
    const body = (s, visit) => walk(code, s.address, endOf(s.address), visit);
    // A number pushed as is (voice = 18;) or through a constant (voice = VOICE_CEZARY_ZAK;, since the
    // game's December 2026 update).
    const intValue = pushed => {
      if (pushed.op === OP.PUSHI) return pushed.arg;
      const c = pushed.op === OP.PUSHV ? syms[pushed.arg] : null;
      return c && c.type === T.INT && (c.flags & F.CONST) && c.value && c.value.length ? c.value[0] : null;
    };

    // Instances: characters (name, voice) and dialogs (npc, information function).
    const classCache = new Map();
    const classOfParent = s => {
      if (!classCache.has(s.parent)) classCache.set(s.parent, s.parent >= 0 ? classOf(s.parent) : -1);
      return classCache.get(s.parent);
    };
    const npcs = new Map();        // instance index -> {name, instance, voice}
    const infoNpcByFn = new Map(); // information function index -> npc instance index
    for (let i = 0; i < syms.length; i++) {
      const s = syms[i];
      if (!isInstance(s)) continue;
      const cls = classOfParent(s);
      if (cls !== C_NPC && cls !== C_INFO) continue;
      const stack = [];
      let name = null, voice = null, npc = -1, fn = -1;
      body(s, (op, arg, index) => {
        if (op === OP.PUSHI || op === OP.PUSHV || op === OP.PUSHVV) { stack.push({ op, arg, index }); return; }
        if (op === OP.MOVI || op === OP.MOVS || op === OP.MOVVF) {
          const target = stack.pop(), value = stack.pop();
          if (target && value) {
            const t = target.op === OP.PUSHV || (target.op === OP.PUSHVV && target.index === 0) ? target.arg : -1;
            if (t === NPC_VOICE) voice = intValue(value) ?? voice;
            else if (t === NPC_NAME && value.op === OP.PUSHV && syms[value.arg] && syms[value.arg].value) name = syms[value.arg].value[0];
            else if (t === INFO_NPC && value.op === OP.PUSHI) npc = value.arg;
            else if (t === INFO_FN && value.op === OP.PUSHI) fn = value.arg;
          }
        }
        stack.length = 0;
      });
      if (cls === C_NPC) npcs.set(i, { name: name || s.name, instance: s.name, voice });
      else if (fn >= 0 && npc >= 0) infoNpcByFn.set(fn, npc);
      if (i % (yieldEvery * 10) === 0) await yieldFn();
    }

    // Functions: who they call or hand out as choices, and the lines they play.
    const fnByAddr = new Map();
    syms.forEach((s, i) => { if (isFunction(s)) fnByAddr.set(s.address, i); });
    const refs = new Map();
    const outputs = []; // {fn, key, speaker, override}
    let done = 0;
    for (const [address, i] of fnByAddr) {
      const out = new Set();
      const stack = [];
      let override = -1;
      walk(code, address, endOf(address), (op, arg) => {
        if (op === OP.PUSHI) {
          const target = syms[arg];
          if (target && isFunction(target)) out.add(arg);
          stack.push({ op, arg });
          return;
        }
        if (op === OP.PUSHV || op === OP.PUSHVI || op === OP.PUSHVV) { stack.push({ op, arg }); return; }
        if (op === OP.BL) {
          const callee = fnByAddr.get(arg);
          if (callee !== undefined) {
            out.add(callee);
            const top = stack[stack.length - 1];
            if (callee === TRIA_NEXT && top && top.op === OP.PUSHVI && npcs.has(top.arg)) override = top.arg;
          }
        } else if (op === OP.BE && arg === AI_OUTPUT && stack.length >= 3) {
          const speaker = stack[stack.length - 3], line = stack[stack.length - 1];
          const lineSym = line.op === OP.PUSHV ? syms[line.arg] : null;
          if (lineSym && lineSym.type === T.STRING && lineSym.value && speaker.op === OP.PUSHVI) {
            outputs.push({ fn: i, key: lineSym.value[0].trim().toUpperCase() + '.WAV', speaker: speaker.arg, override });
          }
        }
        stack.length = 0;
      });
      refs.set(i, out);
      if (++done % yieldEvery === 0) await yieldFn();
    }

    // A dialog's NPC also owns the choice and helper functions its information function reaches.
    // A function reached from several NPCs' dialogs (a shared helper) has no single owner: MANY.
    const MANY = -2;
    const ownerOfFn = new Map(); // function index -> npc index | MANY
    const queue = [];
    for (const [fn, npc] of infoNpcByFn) { ownerOfFn.set(fn, npc); queue.push(fn); }
    while (queue.length) {
      const fn = queue.pop();
      const owner = ownerOfFn.get(fn);
      for (const callee of refs.get(fn) || []) {
        if (infoNpcByFn.has(callee)) continue;
        const current = ownerOfFn.get(callee);
        const next = current === undefined ? owner : current === owner ? current : MANY;
        if (next !== current) { ownerOfFn.set(callee, next); queue.push(callee); }
      }
    }

    const heroIndex = id('PC_HERO');
    const people = new Map(); // npc index -> frozen {name, instance, isHero}
    const person = i => {
      if (i < 0 || !npcs.has(i)) return null;
      if (!people.has(i)) {
        const n = npcs.get(i);
        people.set(i, Object.freeze({ name: n.name, instance: n.instance, isHero: i === heroIndex }));
      }
      return people.get(i);
    };
    const selfOf = fn => {
      const owner = ownerOfFn.get(fn);
      return owner === undefined || owner === MANY ? null : person(owner);
    };

    const lines = new Map();
    for (const o of outputs) {
      if (lines.get(o.key)) continue;
      let who = null;
      if (o.speaker === OTHER || (o.speaker === HERO_VAR && HERO_VAR >= 0)) who = person(heroIndex);
      else if (o.speaker === SELF) who = o.override >= 0 ? person(o.override) : selfOf(o.fn);
      else who = person(o.speaker);
      lines.set(o.key, who);
    }

    // Developer test characters (PC_* other than the hero, "Agresywny Marvin LVL5"…) aren't worth listing.
    const isTestCharacter = n => (/^PC_/.test(n.instance) && n.instance !== 'PC_HERO') || /\d/.test(n.name) || n.name === n.instance;
    const byVoice = new Map();
    for (const n of npcs.values()) {
      if (n.voice == null || !n.name || isTestCharacter(n)) continue;
      if (!byVoice.has(n.voice)) byVoice.set(n.voice, []);
      const list = byVoice.get(n.voice);
      if (!list.includes(n.name)) list.push(n.name);
    }

    // Voice actors, from the voice constants (VOICE_CEZARY_ZAK = 18) the game has had since its December 2026 update.
    const actors = new Map();
    for (const s of syms) {
      if (s.type !== T.INT || !(s.flags & F.CONST) || !/^VOICE_/.test(s.name) || !s.value || actors.has(s.value[0])) continue;
      const actor = actorName(s.name);
      if (actor) actors.set(s.value[0], actor);
    }

    return {
      speakerOf: wavName => lines.get(String(wavName || '').trim().toUpperCase()) || null,
      charactersWithVoice: voice => (byVoice.get(voice) || []).slice(),
      actorOfVoice: voice => actors.get(voice) || null,
      lines: lines.size,
    };
  }

  /**
   * The speaker label: who speaks a dialog line, or the characters using a shared line's voice.
   * @param {{withVoice?: boolean}} [opts]  withVoice: false when the voice switcher already shows the number
   */
  function describe(entry, map, { withVoice = true } = {}) {
    if (!entry || !map) return null;
    if (entry.voice != null) {
      const names = map.charactersWithVoice(entry.voice);
      const actor = map.actorOfVoice ? map.actorOfVoice(entry.voice) : null;
      const head = withVoice ? [`Voice ${entry.voice}`, actor].filter(Boolean).join(' · ') : actor;
      if (!names.length) return head ? { text: head, title: '' } : null;
      const rest = names.length - MAX_LISTED;
      const list = `${names.slice(0, MAX_LISTED).join(', ')}${rest > 0 ? ` +${rest} more` : ''}`;
      return { text: head ? `${head}: ${list}` : list, title: names.join(', ') };
    }
    const who = map.speakerOf(entry.name);
    return who ? { text: who.name, title: who.instance } : null;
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

  /** Reads GOTHIC.DAT from the first archive that has it. Resolves to null when none does. */
  async function loadSpeakers(archives, opts) {
    for (const archive of archives) {
      try {
        const { files } = await vdf.readArchiveIndex(archive.blob);
        const entry = files.find(f => f.name === 'GOTHIC.DAT');
        if (!entry) continue;
        const dat = parseDat(await vdf.readEntryBytes(archive.blob, entry), encodingFor(archive.name));
        return await analyze(dat, opts);
      } catch (err) {
        if (root.console) console.warn('[CoM_MOTD_Crowdin_PL_Injector] could not read speakers from', archive.name, err);
      }
    }
    return null;
  }

  /** A voice's tooltip in the voice list: its actor and all its characters. */
  function voiceTitle(voice, map) {
    if (!map) return '';
    const actor = map.actorOfVoice ? map.actorOfVoice(voice) : null;
    return [actor, map.charactersWithVoice(voice).join(', ')].filter(Boolean).join(': ');
  }

  const api = { parseDat, analyze, describe, voiceTitle, scriptArchives, encodingFor, loadSpeakers };
  NS.speakers = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
