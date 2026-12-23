'use strict';
// Builds small made-up conversations as a compiled script file, the way the game's compiler lays them out.
const { createDatBuilder } = require('./makeDat.js');
const scriptFile = require('../../CoM_MOTD_Crowdin_PL_Injector/src/scriptFile.js');

// What a function's body can contain. Speakers: 'self' (the character of the topic), 'other' (Marvin) or a name.
const say = (speaker, key) => ({ t: 'say', speaker, key });
/** A line many characters have in their own voice: B_Say(self, other, "$NAME"), or B_Say_Overlay. */
const sayShared = (speaker, name, how = 'B_SAY') => ({ t: 'sayShared', speaker, name, how });
/**
 * @param text  the choice's text, {constant: name} for a named one, or null when it is built at run time
 * @param topic  the topic it is added to, when that matters
 */
const add = (text, fn, topic = 'C_INFO') => ({ t: 'add', text, fn, topic });
const clear = (topic = 'C_INFO') => ({ t: 'clear', topic });
const stop = () => ({ t: 'stop' });
const call = fn => ({ t: 'call', fn });
const next = npc => ({ t: 'next', npc });
/** @param condition  a variable's name (true when it isn't 0), or emit(world) that pushes the condition */
const iff = (condition, then, otherwise) => ({ t: 'if', condition, then, otherwise });
const ret = () => ({ t: 'ret' });
/** @param value  a number, or {random: n} */
const set = (variable, value) => ({ t: 'set', variable, value });
/** variable += 1 */
const count = variable => ({ t: 'count', variable });
/** Hands something to the engine: {fn: name}, {text: value} or {instance: name}. */
const pass = what => ({ t: 'pass', what });

function createDialogueWorld() {
  const b = createDatBuilder();
  const { T: t, F: f, OP: o } = b;
  const names = new Map(); // symbol name -> index
  const sym = s => { const i = b.sym(s); names.set(s.name, i); return i; };
  const id = name => {
    if (!names.has(name)) throw new Error(`no symbol ${name}`);
    return names.get(name);
  };

  const C_NPC = sym({ name: 'C_NPC', type: t.CLASS });
  sym({ name: 'C_NPC.NAME', type: t.STRING, flags: f.MEMBER, count: 5, parent: C_NPC });
  sym({ name: 'C_NPC.VOICE', type: t.INT, flags: f.MEMBER, parent: C_NPC });
  sym({ name: 'C_NPC.GUILD', type: t.INT, flags: f.MEMBER, parent: C_NPC });
  const C_INFO = sym({ name: 'C_INFO', type: t.CLASS });
  sym({ name: 'C_INFO.NPC', type: t.INT, flags: f.MEMBER, parent: C_INFO });
  sym({ name: 'C_INFO.IMPORTANT', type: t.INT, flags: f.MEMBER, parent: C_INFO });
  sym({ name: 'C_INFO.CONDITION', type: t.FUNC, flags: f.MEMBER, parent: C_INFO });
  sym({ name: 'C_INFO.INFORMATION', type: t.FUNC, flags: f.MEMBER, parent: C_INFO });
  sym({ name: 'C_INFO.DESCRIPTION', type: t.STRING, flags: f.MEMBER, parent: C_INFO });
  const C_ITEM = sym({ name: 'C_ITEM', type: t.CLASS });
  sym({ name: 'C_ITEM.ON_STATE', type: t.FUNC, flags: f.MEMBER, parent: C_ITEM });
  sym({ name: 'C_ITEM.NAME', type: t.STRING, flags: f.MEMBER, parent: C_ITEM });
  for (const name of ['AI_FUNCTION', 'AI_OUTPUT', 'INFO_ADDCHOICE', 'INFO_CLEARCHOICES', 'AI_STOPPROCESSINFOS', 'CONCATSTRINGS',
    'NPC_KNOWSINFO', 'NPC_HASITEMS', 'NPC_ISDEAD', 'NPC_GETTRUEGUILD', 'HLP_RANDOM', 'WLD_ISTIME', 'NPC_GETDISTTOWP']) {
    sym({ name, type: t.FUNC, flags: f.CONST | f.EXTERNAL, address: 7000000 + names.size });
  }
  sym({ name: 'SELF', type: t.INSTANCE, parent: C_NPC });
  sym({ name: 'OTHER', type: t.INSTANCE, parent: C_NPC });
  sym({ name: 'HERO', type: t.INSTANCE, parent: C_NPC });

  const bodies = []; // {index, emit}
  const calls = [];  // {at, fn}: calls to patch once every function has its place
  const defined = new Set();

  const instance = (name, parent, emit) => {
    const index = sym({ name, type: t.INSTANCE, flags: f.CONST, parent });
    bodies.push({ index, emit });
    return index;
  };
  const assign = (push, target, op) => { push(); b.op(o.PUSHV, id(target)); b.op(op); };
  /** Pushes a text: a literal, a {constant}, or for null one built at run time. */
  const text = value => {
    if (value === null) { text('Dej '); text('10 zlatých'); b.op(o.BE, id('CONCATSTRINGS')); }
    else b.op(o.PUSHV, value.constant ? id(value.constant) : b.literal(value));
  };

  /** A function's symbol; functions can be used before they are defined. */
  const fnId = name => (names.has(name) ? names.get(name) : sym({ name, type: t.FUNC, flags: f.CONST }));
  const callFn = name => { calls.push({ at: b.here(), fn: fnId(name) }); b.op(o.BL, 0); };

  function emit(body) {
    for (const item of body) {
      switch (item.t) {
        case 'say': {
          const speaker = item.speaker.toUpperCase();
          b.op(o.PUSHVI, id(speaker));
          b.op(o.PUSHVI, id(speaker === 'OTHER' ? 'SELF' : 'OTHER'));
          b.op(o.PUSHV, b.literal(item.key));
          b.op(o.BE, id('AI_OUTPUT'));
          break;
        }
        case 'sayShared': {
          const speaker = item.speaker.toUpperCase();
          b.op(o.PUSHVI, id(speaker));
          b.op(o.PUSHVI, id(speaker === 'OTHER' ? 'SELF' : 'OTHER'));
          b.op(o.PUSHV, b.literal(`$${item.name}`));
          callFn(item.how);
          break;
        }
        case 'add':
          b.op(o.PUSHI, id(item.topic));
          text(item.text);
          b.op(o.PUSHI, fnId(item.fn));
          b.op(o.BE, id('INFO_ADDCHOICE'));
          break;
        case 'clear': b.op(o.PUSHI, id(item.topic)); b.op(o.BE, id('INFO_CLEARCHOICES')); break;
        case 'stop': b.op(o.PUSHVI, id('SELF')); b.op(o.BE, id('AI_STOPPROCESSINFOS')); break;
        case 'call': callFn(item.fn); break;
        case 'next': b.op(o.PUSHVI, id(item.npc)); callFn('TRIA_NEXT'); break;
        case 'set':
          b.op(o.PUSHI, item.value.random ?? item.value);
          if (item.value.random) b.op(o.BE, id('HLP_RANDOM'));
          b.op(o.PUSHV, id(item.variable));
          b.op(o.MOVI);
          break;
        case 'count': b.op(o.PUSHI, 1); b.op(o.PUSHV, id(item.variable)); b.op(o.ADDMOVI); break;
        case 'pass':
          if (item.what.fn) b.op(o.PUSHI, fnId(item.what.fn));
          else if (item.what.instance) b.op(o.PUSHVI, id(item.what.instance));
          else text(item.what.text);
          b.op(o.BE, id('AI_FUNCTION'));
          break;
        case 'ret': b.op(o.RSR); break;
        case 'if': {
          if (typeof item.condition === 'string') b.op(o.PUSHV, id(item.condition)); else item.condition(world);
          const jump = b.here();
          b.op(o.BZ, 0);
          emit(item.then);
          if (item.otherwise) {
            const skip = b.here();
            b.op(o.B, 0);
            b.patch(jump, b.here());
            emit(item.otherwise);
            b.patch(skip, b.here());
          } else b.patch(jump, b.here());
          break;
        }
        default: throw new Error(`unknown item ${item.t}`);
      }
    }
  }

  const world = {
    builder: b, id, fnId, callFn,
    /** @param display  the name, or {constant: name} */
    npc(name, display, voice) {
      return instance(name, C_NPC, () => {
        assign(() => text(display), 'C_NPC.NAME', o.MOVS);
        assign(() => b.op(o.PUSHI, voice), 'C_NPC.VOICE', o.MOVI);
      });
    },
    /** An object or item, with the function the game runs when it's used, if any. */
    item(name, display, onUse) {
      if (onUse) fnId(onUse);
      return instance(name, C_ITEM, () => {
        assign(() => b.op(o.PUSHV, b.literal(display)), 'C_ITEM.NAME', o.MOVS);
        if (onUse) assign(() => b.op(o.PUSHI, id(onUse)), 'C_ITEM.ON_STATE', o.MOVVF);
      });
    },
    variable: name => sym({ name, type: t.INT, value: [0] }),
    /** A function's parameter that is a character: "B_TEACH.SLF". */
    parameter: name => sym({ name, type: t.INSTANCE, parent: C_NPC }),
    /** An object the scripts create while running (var C_ITEM scene;). */
    objectVariable: name => sym({ name, type: t.INSTANCE, parent: C_ITEM }),
    constant: (name, value) => sym({ name, type: typeof value === 'number' ? t.INT : t.STRING, flags: f.CONST, value: [value] }),
    /** A dialogue topic; its body becomes <name>_INFO. */
    topic(name, { npc, text: description, important, body, condition }) {
      fnId(`${name}_INFO`);
      if (condition) fnId(`${name}_CONDITION`);
      const index = instance(name, C_INFO, () => {
        assign(() => b.op(o.PUSHI, id(npc)), 'C_INFO.NPC', o.MOVI);
        assign(() => b.op(o.PUSHI, id(`${name}_INFO`)), 'C_INFO.INFORMATION', o.MOVVF);
        if (condition) assign(() => b.op(o.PUSHI, id(`${name}_CONDITION`)), 'C_INFO.CONDITION', o.MOVVF);
        if (important) assign(() => b.op(o.PUSHI, 1), 'C_INFO.IMPORTANT', o.MOVI);
        if (description !== undefined) assign(() => text(description), 'C_INFO.DESCRIPTION', o.MOVS);
      });
      if (condition) world.fn(`${name}_CONDITION`, condition);
      world.fn(`${name}_INFO`, body);
      return index;
    },
    fn(name, body) {
      const index = fnId(name);
      defined.add(index);
      bodies.push({ index, emit: () => emit(body) });
      return index;
    },
    /** The finished file, read back by the extension's own reader. */
    script() {
      if (!names.has('TRIA_NEXT')) fnId('TRIA_NEXT');
      for (const { index, emit: write } of bodies) { b.begin(index); write(); b.op(o.RSR); }
      for (const [name, index] of names) { // functions that were only mentioned do nothing
        if (defined.has(index) || b.typeOf(index) !== t.FUNC || name.includes('.') || b.addressOf(index) !== undefined) continue;
        b.begin(index);
        b.op(o.RSR);
      }
      for (const c of calls) b.patch(c.at, b.addressOf(c.fn));
      return scriptFile.parse(b.build().buffer, 'windows-1250');
    },
  };
  world.npc('PC_HERO', 'Marvin', 15);
  return world;
}

module.exports = { createDialogueWorld, say, sayShared, add, clear, stop, call, next, iff, ret, set, count, pass };
