'use strict';
// Builds a tiny compiled Daedalus script file (GOTHIC.DAT) for speaker tests.

const T = { VOID: 0, FLOAT: 1, INT: 2, STRING: 3, CLASS: 4, FUNC: 5, PROTOTYPE: 6, INSTANCE: 7 };
const F = { CONST: 1, RETURN: 2, MEMBER: 4, EXTERNAL: 8 };
const OP = {
  LT: 7, GT: 8, MOVI: 9, OR: 11, AND: 12, LE: 15, EQ: 16, NE: 17, GE: 18, ADDMOVI: 19, NOT: 32, RSR: 60, BL: 61, BE: 62,
  PUSHI: 64, PUSHV: 65, PUSHVI: 67, MOVS: 70, MOVVF: 72, B: 75, BZ: 76, OBJECT: 80, PUSHVV: 245,
};

// Enough of windows-1250 for the test names.
const CP1250 = { 'ě': 0xec, 'š': 0x9a, 'ť': 0x9d, 'á': 0xe1, 'ř': 0xf8, 'í': 0xed, 'ž': 0x9e, 'č': 0xe8, 'ý': 0xfd, 'é': 0xe9, 'ů': 0xf9,
  'Ř': 0xd8, 'Č': 0xc8, 'Ž': 0x8e, 'Š': 0x8a, 'ň': 0xf2, 'ď': 0xef, 'ó': 0xf3, 'ú': 0xfa };
function encode1250(text) {
  return Array.from(text, ch => (ch in CP1250 ? CP1250[ch] : ch.charCodeAt(0) & 0xff));
}

function createDatBuilder() {
  const syms = [];
  const code = [];
  let literals = 0;

  const builder = {
    T, F, OP,
    sym(s) {
      syms.push({ name: '', type: T.VOID, flags: 0, count: 1, parent: -1, ...s });
      return syms.length - 1;
    },
    literal(text) {
      return builder.sym({ name: '\xff' + (10000 + literals++), type: T.STRING, flags: F.CONST, value: [text] });
    },
    here: () => code.length,
    op(op, arg) {
      code.push(op);
      if (arg !== undefined) {
        const b = Buffer.alloc(4);
        b.writeInt32LE(arg);
        code.push(...b);
        if (op === OP.PUSHVV) code.push(0);
      }
    },
    /** Replaces the argument of the instruction at a code position (a jump whose target wasn't known yet). */
    patch(at, arg) {
      const b = Buffer.alloc(4);
      b.writeInt32LE(arg);
      for (let k = 0; k < 4; k++) code[at + 1 + k] = b[k];
    },
    /** Starts a function/instance body: sets the symbol's address to the current code position. */
    begin(index) { syms[index].address = code.length; },
    addressOf: index => syms[index].address,
    typeOf: index => syms[index].type,
    build() {
      const out = [];
      const u8 = x => out.push(x & 0xff);
      const u32 = x => { const b = Buffer.alloc(4); b.writeInt32LE(x | 0); out.push(...b); };
      const line = bytes => { out.push(...bytes, 0x0a); };
      u8(50);
      u32(syms.length);
      syms.forEach((_, i) => u32(i)); // sort table (unused by the reader)
      for (const s of syms) {
        u32(s.name ? 1 : 0);
        if (s.name) line(Array.from(s.name, ch => ch.charCodeAt(0) & 0xff));
        u32(0);
        u32((s.count & 0xfff) | (s.type << 12) | (s.flags << 16));
        for (let k = 0; k < 5; k++) u32(0);
        if (!(s.flags & F.MEMBER)) {
          if (s.type === T.FLOAT) for (let k = 0; k < s.count; k++) u32(0);
          else if (s.type === T.INT) for (let k = 0; k < s.count; k++) u32((s.value || [])[k] || 0);
          else if (s.type === T.STRING) for (let k = 0; k < s.count; k++) line(encode1250((s.value || [])[k] || ''));
          else if (s.type === T.CLASS) u32(0);
          else if (s.type === T.FUNC || s.type === T.PROTOTYPE || s.type === T.INSTANCE) u32(s.address ?? 0);
        }
        u32(s.parent);
      }
      u32(code.length);
      out.push(...code);
      return Uint8Array.from(out);
    },
  };
  return builder;
}

/**
 * A small world: Marvin (hero, voice 15), Petra (dialog NPC "Fredrik", voice 40),
 * Albyn and two townsmen sharing voice 18, and one dialog exercising every speaker path.
 * Albyn's voice is set through a named constant (voice = VOICE_CEZARY_ZAK;), as in the game since its
 * December 2026 update; the others use a plain number, as before.
 */
function buildScenario() {
  const b = createDatBuilder();
  const { T: t, F: f, OP: o } = b;
  const C_NPC = b.sym({ name: 'C_NPC', type: t.CLASS });
  const NPC_NAME = b.sym({ name: 'C_NPC.NAME', type: t.STRING, flags: f.MEMBER, count: 5, parent: C_NPC });
  const NPC_VOICE = b.sym({ name: 'C_NPC.VOICE', type: t.INT, flags: f.MEMBER, parent: C_NPC });
  const C_INFO = b.sym({ name: 'C_INFO', type: t.CLASS });
  const INFO_NPC = b.sym({ name: 'C_INFO.NPC', type: t.INT, flags: f.MEMBER, parent: C_INFO });
  const INFO_FN = b.sym({ name: 'C_INFO.INFORMATION', type: t.FUNC, flags: f.MEMBER, parent: C_INFO });
  const AI_OUTPUT = b.sym({ name: 'AI_OUTPUT', type: t.FUNC, flags: f.CONST | f.EXTERNAL, count: 3, address: 7474656 });
  const ADD_CHOICE = b.sym({ name: 'INFO_ADDCHOICE', type: t.FUNC, flags: f.CONST | f.EXTERNAL, count: 3, address: 7412768 });
  const SELF = b.sym({ name: 'SELF', type: t.INSTANCE, parent: C_NPC });
  const OTHER = b.sym({ name: 'OTHER', type: t.INSTANCE, parent: C_NPC });
  const NPC_DEFAULT = b.sym({ name: 'NPC_DEFAULT', type: t.PROTOTYPE, parent: C_NPC });

  const VOICE_CEZARY_ZAK = b.sym({ name: 'VOICE_CEZARY_ZAK', type: t.INT, flags: f.CONST, value: [18] });
  // More voice constants, named after the voice actor and sometimes a style; nobody in this world uses them.
  b.sym({ name: 'VOICE_ADAM_ZEJMO_BADASS', type: t.INT, flags: f.CONST, value: [2] });
  b.sym({ name: 'VOICE_PAWEL_WIERZBICKI_OLDMAN', type: t.INT, flags: f.CONST, value: [48] });
  b.sym({ name: 'VOICE_UNUSED', type: t.INT, flags: f.CONST, value: [98] });
  b.sym({ name: 'NO_VOICE', type: t.INT, flags: f.CONST, value: [0] });
  /** @param voice  a number, or {constant: symbol index} */
  const npc = (name, display, voice) => {
    const i = b.sym({ name, type: t.INSTANCE, flags: f.CONST, parent: NPC_DEFAULT });
    b.begin(i);
    b.op(o.PUSHV, b.literal(display)); b.op(o.PUSHV, NPC_NAME); b.op(o.MOVS);
    if (typeof voice === 'number') b.op(o.PUSHI, voice); else b.op(o.PUSHV, voice.constant);
    b.op(o.PUSHV, NPC_VOICE); b.op(o.MOVI);
    b.op(o.RSR);
    return i;
  };
  b.begin(NPC_DEFAULT); b.op(o.RSR);
  const HERO = npc('PC_HERO', 'Marvin', 15);
  const PETRA = npc('NONE_6252_FREDRIK', 'Petra', 40);
  const ALBYN = npc('NONE_2_ALBYN', 'Albyn', { constant: VOICE_CEZARY_ZAK });
  npc('NONE_3_TOWNSMAN', 'Měšťan', 18);
  npc('NONE_4_TOWNSMAN', 'Měšťan', 18);
  // Developer test characters that share the hero's voice.
  npc('PC_ROCKEFELLER', 'Rockefeller', 15);
  npc('NONE_5_TESTHERO', 'Agresywny Marvin LVL5', 15);

  const say = (speaker, text) => {
    b.op(o.PUSHVI, speaker); b.op(o.PUSHVI, speaker === OTHER ? SELF : OTHER);
    b.op(o.PUSHV, b.literal(text)); b.op(o.BE, AI_OUTPUT);
  };

  // Helper functions are declared before use so their addresses are known.
  const TRIA_NEXT = b.sym({ name: 'TRIA_NEXT', type: t.FUNC, flags: f.CONST, count: 1 });
  b.begin(TRIA_NEXT); b.op(o.RSR);
  const HELPER = b.sym({ name: 'B_FREDRIK_HELPER', type: t.FUNC, flags: f.CONST });
  b.begin(HELPER); say(SELF, 'DIA_Fredrik_Helper_03_01'); b.op(o.RSR);
  const ORPHAN = b.sym({ name: 'B_ORPHAN', type: t.FUNC, flags: f.CONST });
  b.begin(ORPHAN); say(SELF, 'DIA_Nobody_Orphan_03_01'); b.op(o.RSR);
  const CHOICE = b.sym({ name: 'DIA_FREDRIK_HELLO_CHOICE', type: t.FUNC, flags: f.CONST });
  b.begin(CHOICE); say(SELF, 'DIA_Fredrik_Hello_Choice_03_01'); b.op(o.RSR);

  const INFO = b.sym({ name: 'DIA_FREDRIK_HELLO', type: t.INSTANCE, flags: f.CONST, parent: C_INFO });
  const INFO_BODY = b.sym({ name: 'DIA_FREDRIK_HELLO_INFO', type: t.FUNC, flags: f.CONST });
  b.begin(INFO);
  b.op(o.PUSHI, PETRA); b.op(o.PUSHV, INFO_NPC); b.op(o.MOVI);
  b.op(o.PUSHI, INFO_BODY); b.op(o.PUSHV, INFO_FN); b.op(o.MOVVF);
  b.op(o.RSR);

  b.begin(INFO_BODY);
  say(OTHER, 'DIA_Fredrik_ArmourBUY_15_01');
  say(SELF, 'DIA_Fredrik_ArmourSale_03_02');
  b.op(o.RSR); // an early return: the rest of the function still belongs to it
  say(SELF, 'DIA_Fredrik_Hello_03_03');
  say(ALBYN, 'DIA_Fredrik_Hello_03_04');
  b.op(o.PUSHI, INFO); b.op(o.PUSHV, b.literal('Choice')); b.op(o.PUSHI, CHOICE); b.op(o.BE, ADD_CHOICE);
  b.op(o.BL, b.addressOf(HELPER));                         // B_Fredrik_Helper()
  b.op(o.PUSHVI, ALBYN); b.op(o.BL, b.addressOf(TRIA_NEXT)); // TRIA_Next(Albyn): "self" is Albyn now
  say(SELF, 'TRIA_Fredrik_Albyn_03_05');
  b.op(o.RSR);

  return { builder: b, ids: { HERO, PETRA, ALBYN, HELPER, TRIA_NEXT, INFO_BODY, ORPHAN } };
}

module.exports = { createDatBuilder, buildScenario, encode1250, T, F, OP };
