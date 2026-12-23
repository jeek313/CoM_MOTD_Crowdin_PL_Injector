// Who speaks each voice line, read from the game's compiled scripts (GOTHIC.DAT in KM_Scripts??.mod).
// Every dialog line is played by AI_Output(speaker, listener, "LINE_NAME"): "other" is the hero, "self" is
// the NPC the dialog belongs to (or whoever TRIA_Next handed the word to). Shared SVM lines belong to a
// voice set, so for those we list the characters that use it.
(function (root) {
  'use strict';
  const NS = (root.CoMPL = root.CoMPL || {});
  const { T, F, OP } = NS.scriptFile || require('./scriptFile.js');
  const sharedLines = NS.sharedLines || require('./sharedLines.js');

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

  function emptyMap() {
    return { speakerOf: () => null, isSpoken: () => false, charactersWithVoice: () => [], actorOfVoice: () => null, personAt: () => null, voiceAt: () => null, lines: 0 };
  }

  /**
   * @param {object} script  from scriptFile.parse
   * @param {{yieldFn?: () => Promise<void>, yieldEvery?: number}} [opts]  lets the page breathe during the work
   */
  async function analyze(script, opts = {}) {
    const yieldFn = opts.yieldFn || (() => new Promise(r => setTimeout(r, 0)));
    const yieldEvery = opts.yieldEvery || 2000;
    const id = script.indexOf;
    const C_NPC = id('C_NPC'), C_INFO = id('C_INFO');
    const NPC_NAME = id('C_NPC.NAME'), NPC_VOICE = id('C_NPC.VOICE');
    const INFO_NPC = id('C_INFO.NPC'), INFO_FN = id('C_INFO.INFORMATION');
    const AI_OUTPUT = id('AI_OUTPUT');
    if ([C_NPC, C_INFO, NPC_NAME, NPC_VOICE, INFO_NPC, INFO_FN, AI_OUTPUT].includes(-1)) return emptyMap();
    const SELF = id('SELF'), OTHER = id('OTHER'), HERO_VAR = id('HERO'), TRIA_NEXT = id('TRIA_NEXT');

    const classOf = i => {
      for (let k = 0, at = i; at >= 0 && at < script.count && k < 6; k++, at = script.parent(at)) {
        if (script.type(at) === T.CLASS) return at;
      }
      return -1;
    };
    const bodyOf = (i, visit) => script.walk(script.address(i), script.endOf(script.address(i)), visit);
    // A number pushed as is (voice = 18;) or through a constant (voice = VOICE_CEZARY_ZAK;, since the
    // game's December 2026 update).
    const intValue = pushed => {
      if (pushed.op === OP.PUSHI) return pushed.arg;
      const isConst = pushed.op === OP.PUSHV && script.type(pushed.arg) === T.INT && script.flags(pushed.arg) & F.CONST;
      const value = isConst ? script.value(pushed.arg) : null;
      return value && value.length ? value[0] : null;
    };

    // Instances: characters (name, voice) and dialogs (npc, information function).
    const classCache = new Map();
    const classOfParent = i => {
      const parent = script.parent(i);
      if (!classCache.has(parent)) classCache.set(parent, classOf(parent));
      return classCache.get(parent);
    };
    const npcs = new Map();        // instance index -> {name, nameKey, instance, voice}
    const infoNpcByFn = new Map(); // information function index -> npc instance index
    for (let i = 0; i < script.count; i++) {
      if (!script.isInstance(i)) continue;
      const cls = classOfParent(i);
      if (cls !== C_NPC && cls !== C_INFO) continue;
      const stack = [];
      let name = null, nameKey = null, voice = null, npc = -1, fn = -1;
      bodyOf(i, (op, arg, index) => {
        if (op === OP.PUSHI || op === OP.PUSHV || op === OP.PUSHVV) { stack.push({ op, arg, index }); return; }
        if (op === OP.MOVI || op === OP.MOVS || op === OP.MOVVF) {
          const target = stack.pop(), value = stack.pop();
          if (target && value) {
            const t = target.op === OP.PUSHV || (target.op === OP.PUSHVV && target.index === 0) ? target.arg : -1;
            if (t === NPC_VOICE) voice = intValue(value) ?? voice;
            else if (t === NPC_NAME && value.op === OP.PUSHV && script.type(value.arg) === T.STRING) {
              name = (script.value(value.arg) || [null])[0];
              nameKey = script.isNamed(value.arg) ? script.name(value.arg) : null;
            }
            else if (t === INFO_NPC && value.op === OP.PUSHI) npc = value.arg;
            else if (t === INFO_FN && value.op === OP.PUSHI) fn = value.arg;
          }
        }
        stack.length = 0;
      });
      if (cls === C_NPC) npcs.set(i, { name: name || script.name(i), nameKey, instance: script.name(i), voice });
      else if (fn >= 0 && npc >= 0) infoNpcByFn.set(fn, npc);
      if (i % (yieldEvery * 10) === 0) await yieldFn();
    }

    // Functions: who they call or hand out as choices, and the lines they play.
    const refs = new Map();
    const outputs = []; // {fn, key, speaker, override}
    let done = 0;
    for (let i = 0; i < script.count; i++) {
      if (!script.isFunction(i)) continue;
      const out = new Set();
      const stack = [];
      let override = -1;
      bodyOf(i, (op, arg) => {
        if (op === OP.PUSHI) {
          if (script.isFunction(arg)) out.add(arg);
          stack.push({ op, arg });
          return;
        }
        if (op === OP.PUSHV || op === OP.PUSHVI || op === OP.PUSHVV) { stack.push({ op, arg }); return; }
        if (op === OP.BL) {
          const callee = script.functionAt(arg);
          if (callee >= 0) {
            out.add(callee);
            const top = stack[stack.length - 1];
            if (callee === TRIA_NEXT && top && top.op === OP.PUSHVI && npcs.has(top.arg)) override = top.arg;
          }
        } else if (op === OP.BE && arg === AI_OUTPUT && stack.length >= 3) {
          const speaker = stack[stack.length - 3], line = stack[stack.length - 1];
          const text = line.op === OP.PUSHV && script.type(line.arg) === T.STRING ? script.value(line.arg) : null;
          if (text && speaker.op === OP.PUSHVI) {
            outputs.push({ fn: i, key: text[0].trim().toUpperCase() + '.WAV', speaker: speaker.arg, override });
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
    const people = new Map(); // npc index -> frozen {name, instance, isHero, nameKey}; nameKey: the key of the name's string in Crowdin
    const person = i => {
      if (i < 0 || !npcs.has(i)) return null;
      if (!people.has(i)) {
        const n = npcs.get(i);
        people.set(i, Object.freeze({ name: n.name, instance: n.instance, isHero: i === heroIndex, nameKey: n.nameKey }));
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
    for (let i = 0; i < script.count; i++) {
      if (script.type(i) !== T.INT || !(script.flags(i) & F.CONST)) continue;
      const name = script.name(i);
      if (!name.startsWith('VOICE_')) continue;
      const value = script.value(i);
      const actor = value && !actors.has(value[0]) ? actorName(name) : null;
      if (actor) actors.set(value[0], actor);
    }

    return {
      speakerOf: wavName => lines.get(String(wavName || '').trim().toUpperCase()) || null,
      /** Whether the scripts say the line with this key, or it is one that many characters share. */
      isSpoken: key => lines.has(`${String(key || '').trim().toUpperCase()}.WAV`) || !!sharedLines.parse(key),
      charactersWithVoice: voice => (byVoice.get(voice) || []).slice(),
      actorOfVoice: voice => actors.get(voice) || null,
      personAt: person,
      voiceAt: i => { const n = npcs.get(i); return n && n.voice != null ? n.voice : null; },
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

  /** A voice's tooltip in the voice list: its actor and all its characters. */
  function voiceTitle(voice, map) {
    if (!map) return '';
    const actor = map.actorOfVoice ? map.actorOfVoice(voice) : null;
    return [actor, map.charactersWithVoice(voice).join(', ')].filter(Boolean).join(': ');
  }

  const api = { analyze, describe, voiceTitle };
  NS.speakers = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
