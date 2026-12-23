// Puts a script's condition in words: "after “Ahoj”", "if you have 10 gold". Says so (null) when it can't, or when the
// words could be misread. Knows nothing about the page.
(function (root) {
  'use strict';
  const NS = (root.CoMPL = root.CoMPL || {});
  const { T, F, OP } = NS.scriptFile || require('./scriptFile.js');

  const SIGNS = { [OP.LT]: '<', [OP.GT]: '>', [OP.LE]: '<=', [OP.EQ]: '==', [OP.NE]: '!=', [OP.GE]: '>=' };
  const MIRRORED = { '<': '>', '>': '<', '<=': '>=', '>=': '<=', '==': '==', '!=': '!=' };
  const OPPOSITE = { '<': '>=', '>': '<=', '<=': '>', '>=': '<', '==': '!=', '!=': '==' };
  /** The checks that can be put in words, and how many arguments each takes. */
  const CHECKS = {
    NPC_KNOWSINFO: 2, NPC_HASITEMS: 2, NPC_ISDEAD: 1, NPC_GETTRUEGUILD: 1, NPC_HASGUILDARMOREQUIPPED: 2, NPC_GETLASTAMBIENT: 1,
    LOG_GETSTATUS: 1, WLD_ISTIME: 4, HLP_RANDOM: 1,
  };
  const GUILDS = { // [in it, its armor]
    GIL_MIL: ['in the city guard', 'city guard armor'],
    GIL_SLD: ['in Araxos', 'Araxos armor'],
    GIL_DJG: ['with the Vlčí synové', 'Vlčí synové armor'],
  };
  const QUEST_STATES = ['not started', 'in progress', 'completed', 'failed'];
  const RANDOM = ['at random'], SMALL_TALK = ['a different answer each time'];

  const AND = ' and ', OR = ' or ';
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  /** The parts of "a and b and c". */
  function partsOf(wording, word) {
    const parts = [[]];
    for (const w of wording) if (w === word) parts.push([]); else parts[parts.length - 1].push(w);
    return parts;
  }
  /**
   * Two conditions joined; an empty one always holds. Null when either has no words, or when "and" and "or" would mix:
   * a reader couldn't tell which belong together.
   */
  function join(a, b, word) {
    if (!a || !b) return null;
    if (!a.length || !b.length) return a.length ? a : b;
    const other = word === AND ? OR : AND;
    if (a.includes(other) || b.includes(other)) return null;
    const parts = partsOf(a, word), hasIf = /^if /.test(a[0]);
    for (const [first, ...rest] of partsOf(b, word)) {
      const part = [hasIf && typeof first === 'string' ? first.replace(/^if /, '') : first, ...rest]; // "if you have A and you have B"
      if (!parts.some((p, i) => same(p, i ? part : [first, ...rest]))) parts.push(part);
    }
    return parts.flatMap((p, i) => (i ? [word, ...p] : p));
  }

  /**
   * @param {object} deps
   * @param {object} deps.script  from scriptFile.parse
   * @param {object} deps.people  from speakers.analyze
   * @param {(topic: number) => {links: object|null, who: object|null}|null} deps.topicOf  a topic's words and character
   * @param {(variable: number) => Array<{value: number|'random'|null, always: boolean, from: object|null}>} deps.sources
   *   Everything that sets a variable: to what (null: not a fixed number), whether that place always does, and the topic
   *   or choice it belongs to (as from topicOf; null when outside conversations, or in several).
   * @param {(code: string) => string|null} deps.questTitle
   * @returns {(fn: number, at: number, negate: boolean) => Array<string|object>|null}  the words for the condition
   *   tested by the jump at an address, or for its opposite; a topic or choice is its links object
   */
  function create({ script, people, topicOf, sources, questTitle }) {
    const id = script.indexOf;
    const PC_HERO = id('PC_HERO'), HERO = id('HERO'), OTHER = id('OTHER');
    const GUILD = id('C_NPC.GUILD'), ITEM_NAME = id('C_ITEM.NAME'), GOLD = id('ITMI_GOLD'), CHAPTER = id('KAPITEL');
    const isMarvin = e => !!e && (e.symbol === OTHER || e.symbol === HERO || e.symbol === PC_HERO);
    const exists = symbol => symbol >= 0 && symbol < script.count;

    let last = { fn: -1, code: [], positions: new Map() };
    function codeOf(fn) {
      if (last.fn === fn) return last;
      const code = [], positions = new Map();
      script.walk(script.address(fn), script.endOf(script.address(fn)), (op, arg, index, at) => { positions.set(at, code.length); code.push({ op, arg }); });
      return (last = { fn, code, positions });
    }

    /**
     * The expression that ends with instruction k, read backward: a comparison's or and/or's left side is on top, so it
     * comes last in the code. `start` is its first instruction.
     */
    function read(code, k) {
      const o = code[k];
      if (!o) return null;
      if (SIGNS[o.op] || o.op === OP.AND || o.op === OP.OR) {
        const left = read(code, k - 1), right = left && read(code, left.start - 1);
        // An amount may be computed. That it is compared with something is enough for "enough gold".
        if (!right) return left && SIGNS[o.op] ? { sign: SIGNS[o.op], left, right: {}, start: -1 } : null;
        return { sign: SIGNS[o.op] || (o.op === OP.AND ? AND : OR), left, right, start: right.start };
      }
      if (o.op === OP.NOT) { const inner = read(code, k - 1); return inner && { not: inner, start: inner.start }; }
      if (o.op === OP.PUSHI) return { number: o.arg, start: k };
      if (o.op === OP.PUSHV || o.op === OP.PUSHVI) {
        const owner = code[k - 1] && code[k - 1].op === OP.OBJECT && (script.flags(o.arg) & F.MEMBER) ? code[k - 1].arg : -1;
        return { symbol: o.arg, owner, start: owner >= 0 ? k - 1 : k };
      }
      if (o.op === OP.BL || o.op === OP.BE) {
        const name = script.name(o.op === OP.BL ? script.functionAt(o.arg) : o.arg);
        if (!Object.hasOwn(CHECKS, name)) return null;
        const args = [];
        let start = k;
        while (args.length < CHECKS[name]) {
          const arg = read(code, start - 1);
          if (!arg) return null;
          args.unshift(arg);
          start = arg.start;
        }
        return { check: name, args, start };
      }
      return null;
    }

    /** A fixed number: written as such, or a named constant. */
    function numberOf(e) {
      if (e.number !== undefined) return e.number;
      if (!exists(e.symbol) || script.type(e.symbol) !== T.INT || !(script.flags(e.symbol) & F.CONST)) return null;
      return script.value(e.symbol)[0];
    }

    /** A character's name, unless only the scripts have one for them. */
    const nameOf = who => (who && who.name !== who.instance ? who.name : null);
    const quoted = (word, from) => (from.links ? [`${word} `, from.links] : [`${word} an earlier conversation${nameOf(from.who) ? ` with ${nameOf(from.who)}` : ''}`]);

    function itemName(symbol) {
      if (!exists(symbol) || !script.isInstance(symbol)) return null;
      let found = null, value = null, target = null;
      script.walk(script.address(symbol), script.endOf(script.address(symbol)), (op, arg) => {
        if (op === OP.MOVS && target.arg === ITEM_NAME && found === null) found = value.op === OP.PUSHV && (script.value(value.arg) || [])[0];
        value = target;
        target = { op, arg };
      });
      return found || null;
    }

    /** @param {number|null} n  null: an amount computed at run time */
    function items(item, n, has) {
      const verb = has ? 'if you have' : "if you don't have";
      if (item === GOLD) return n === null || n > 0 ? [`${verb} ${n === null ? 'enough ' : n > 1 ? `${n} ` : ''}gold`] : null;
      const name = itemName(item);
      return name && n > 0 ? [`${verb} ${n > 1 ? `${n}× ` : ''}${name}`] : null;
    }

    function inGuild(e, isIn) {
      const name = exists(e.symbol) ? script.name(e.symbol) : '';
      if (name === 'GIL_NONE') return [isIn ? 'if Marvin is in no guild' : 'if Marvin is in a guild'];
      return Object.hasOwn(GUILDS, name) ? [`if Marvin is ${isIn ? '' : 'not '}${GUILDS[name][0]}`] : null;
    }

    function questState(e, state, is) {
      const code = exists(e.symbol) ? /^MIS_(.+)$/.exec(script.name(e.symbol)) : null;
      const title = code && questTitle(code[1]);
      if (!title || !QUEST_STATES[state]) return null;
      if (state === 0) return [`quest “${title}” ${is ? 'not ' : ''}started`];
      return [`quest “${title}” ${is ? '' : 'not '}${QUEST_STATES[state]}`];
    }

    const clock = (h, m) => `${h}:${String(m).padStart(2, '0')}`;
    function timeOfDay(args, isIn) {
      const [h1, m1, h2, m2] = args.map(numberOf);
      if ([h1, m1, h2, m2].includes(null)) return null;
      const from = clock(h1, m1), to = clock(h2, m2);
      return [isIn ? `between ${from} and ${to}` : `between ${to} and ${from}`];
    }

    function chapter(sign, n) {
      if (sign === '>') return [`from chapter ${n + 1}`];
      if (sign === '<=') return [`before chapter ${n + 1}`];
      return [`${{ '==': 'in', '!=': 'not in', '>=': 'from', '<': 'before' }[sign]} chapter ${n}`];
    }

    /** A variable that conversations set. Resetting it makes "before" wrong, but not "after". */
    function variable(symbol, value, is) {
      if (!exists(symbol) || script.type(symbol) !== T.INT || script.flags(symbol) & (F.CONST | F.MEMBER)) return null;
      const all = sources(symbol);
      if (/RND|RANDOM/.test(script.name(symbol)) || all.some(s => s.value === 'random')) return RANDOM;
      if (script.name(symbol).includes('.') || all.some(s => s.value === null)) return null;
      const set = all.filter(s => s.value !== 0);
      const isAfter = (value !== 0) === is;
      const [place, ...more] = isAfter && value !== 0 ? set.filter(s => s.value === value) : set;
      if (!place || more.length || !place.from) return null;
      if (isAfter) return quoted('after', place.from);
      return place.always && all.length === 1 ? quoted('before', place.from) : null;
    }

    /** Whether a comparison with a number means yes (true), no (false) or neither (null) for something that is 0 or 1. */
    function yesOrNo(sign, n) {
      if ((sign === '!=' && n === 0) || (sign === '==' && n === 1) || (sign === '>=' && n === 1) || (sign === '>' && n === 0)) return true;
      if ((sign === '==' && n === 0) || (sign === '!=' && n === 1) || (sign === '<' && n === 1) || (sign === '<=' && n === 0)) return false;
      return null;
    }

    function compared(e, sign, other) {
      const n = numberOf(other);
      if (e.check === 'HLP_RANDOM') return RANDOM;
      if (e.check === 'NPC_GETLASTAMBIENT') return n === null ? null : SMALL_TALK;
      if (e.check === 'NPC_HASITEMS') {
        const [who, item] = e.args;
        if (!isMarvin(who)) return null;
        if (n === null) return item.number === GOLD && sign !== '==' && sign !== '!=' ? items(GOLD, null, sign[0] === '>') : null;
        if (sign === '==' || sign === '!=') return n === 0 ? items(item.number, 1, sign === '!=') : items(item.number, n, sign === '==');
        return items(item.number, sign === '>' || sign === '<=' ? n + 1 : n, sign[0] === '>');
      }
      if (n === null) return null;
      const is = yesOrNo(sign, n);
      if (e.check === 'NPC_GETTRUEGUILD' || e.symbol === GUILD) {
        const isHis = e.check ? isMarvin(e.args[0]) : isMarvin({ symbol: e.owner });
        return isHis && (sign === '==' || sign === '!=') ? inGuild(other, sign === '==') : null;
      }
      if (e.check === 'LOG_GETSTATUS') {
        if (sign === '==' || sign === '!=') return questState(e.args[0], n, sign === '==');
        return is === null ? null : questState(e.args[0], 0, !is);
      }
      if (e.symbol === CHAPTER && CHAPTER >= 0) return chapter(sign, n);
      if (e.symbol !== undefined) {
        if (sign === '==' || sign === '!=') return variable(e.symbol, n, sign === '==');
        return is === null ? null : variable(e.symbol, 0, !is);
      }
      if (is === null) return null;
      if (e.check === 'NPC_KNOWSINFO') { const from = topicOf(e.args[1].number); return from && quoted(is ? 'after' : 'before', from); }
      if (e.check === 'NPC_ISDEAD') { const who = nameOf(people.personAt(e.args[0].symbol)); return who && [`if ${who} is ${is ? 'dead' : 'alive'}`]; }
      if (e.check === 'WLD_ISTIME') return timeOfDay(e.args, is);
      if (e.check === 'NPC_HASGUILDARMOREQUIPPED') {
        const guild = exists(e.args[1].symbol) ? GUILDS[script.name(e.args[1].symbol)] : null;
        return guild && isMarvin(e.args[0]) ? [`if Marvin ${is ? 'is' : "isn't"} wearing ${guild[1]}`] : null;
      }
      return null;
    }

    function words(e, negate) {
      if (e.not) return words(e.not, !negate);
      if (e.sign === AND || e.sign === OR) return join(words(e.left, negate), words(e.right, negate), (e.sign === AND) !== negate ? AND : OR);
      if (!e.sign) return compared(e, negate ? '==' : '!=', { number: 0 });
      let { sign, left, right } = e;
      if (numberOf(left) !== null) [left, right, sign] = [right, left, MIRRORED[sign]];
      return compared(left, negate ? OPPOSITE[sign] : sign, right);
    }

    const known = new Map(); // an address, with a sign for the opposite -> words
    return (fn, at, negate) => {
      const key = negate ? -at : at;
      if (!known.has(key)) {
        if (known.size > 2000) known.clear();
        const { code, positions } = codeOf(fn);
        const condition = read(code, positions.get(at) - 1);
        known.set(key, condition && words(condition, negate));
      }
      return known.get(key);
    };
  }

  const both = (a, b) => join(a, b, AND);
  const api = { create, both };
  NS.conditionText = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
