// The game's conversations, read from its compiled scripts: what is said in which order, which choices are offered,
// and what depends on earlier events. Knows nothing about the page or Crowdin.
(function (root) {
  'use strict';
  const NS = (root.CoMPL = root.CoMPL || {});
  const { T, F, OP } = NS.scriptFile || require('./scriptFile.js');
  const util = NS.util || require('./util.js');
  const conditionText = NS.conditionText || require('./conditionText.js');
  const sharedLines = NS.sharedLines || require('./sharedLines.js');

  // The functions that say a line in the character's own voice: B_Say(self, other, "$WEATHER").
  const SAY_SHARED = ['B_SAY', 'B_SAY_OVERLAY'];
  // Remarks that conversations are shown without, because there they would be a dozen maybes or more: one of 28 amounts
  // of gold, and what people say first (in 216 conversations) when Marvin has committed a crime.
  const SAID_APART = ['B_SAY_GOLD', 'DIA_AMBIENT_NEWS_INFO'];
  /** "$WEATHER" -> "WEATHER"; null for any other text. */
  const sharedName = text => (text && text.trim()[0] === '$' ? text.trim().slice(1).toUpperCase() : null);

  /**
   * One function as nested nodes. The scripts have no backward jumps, so their code reads as ifs within ifs.
   * @returns {object[]} say {key, shared, speaker} (shared: a line's name when many characters have it), add {topic, fn, text, textName}, clear {topic}, stop, call {fn},
   *   next {npc}, if {at, then, else}. `text` is null for a choice whose text is built at run time.
   */
  function readFunction(script, fn) {
    const id = script.indexOf;
    const engine = new Map([['AI_OUTPUT', 'say'], ['INFO_ADDCHOICE', 'add'], ['INFO_CLEARCHOICES', 'clear'], ['AI_STOPPROCESSINFOS', 'stop']]
      .map(([name, kind]) => [id(name), kind]));
    const TRIA_NEXT = id('TRIA_NEXT'), C_INFO = id('C_INFO');
    const saysShared = new Set(SAY_SHARED.map(id)), saidApart = new Set(SAID_APART.map(id));
    const start = script.address(fn);
    if (!script.isFunction(fn)) return [];

    const code = [], positions = new Map(); // address -> position in `code`
    script.walk(start, script.endOf(start), (op, arg, index, at) => { positions.set(at, code.length); code.push({ op, arg, at }); });
    const target = o => (positions.has(o.arg) ? positions.get(o.arg) : code.length);
    const constantText = o => (o && o.op === OP.PUSHV && script.type(o.arg) === T.STRING && script.flags(o.arg) & F.CONST ? script.value(o.arg)[0] : null);

    /** What an instruction means for a conversation, if anything. Arguments were pushed right before it. */
    function eventAt(k) {
      const { op, arg } = code[k];
      const before = n => code[k - n];
      if (op === OP.BL) {
        const callee = script.functionAt(arg);
        if (callee < 0 || saidApart.has(callee)) return null;
        if (saysShared.has(callee)) return lineAt(k, sharedName(constantText(before(1))));
        if (callee !== TRIA_NEXT) return { t: 'call', fn: callee };
        const npc = before(1);
        return npc && npc.op === OP.PUSHVI && script.isInstance(npc.arg) ? { t: 'next', npc: npc.arg } : null;
      }
      if (op !== OP.BE) return null;
      const kind = engine.get(arg);
      if (kind === 'stop') return { t: 'stop' };
      if (kind === 'clear') return { t: 'clear', topic: before(1) ? before(1).arg : -1 };
      if (kind === 'say') return lineAt(k, null);
      if (kind === 'add') {
        const answer = before(1), text = constantText(before(2));
        if (!answer || answer.op !== OP.PUSHI || !script.isFunction(answer.arg)) return null;
        return { t: 'add', topic: topicBefore(k - 2, text !== null), fn: answer.arg, text, textName: text !== null && script.isNamed(before(2).arg) ? script.name(before(2).arg) : null };
      }
      return null;
    }

    /** Lines are said with (speaker, listener, line), either way. */
    function lineAt(k, shared) {
      const key = constantText(code[k - 1]), speaker = code[k - 3];
      if (!key || !speaker || speaker.op !== OP.PUSHVI || (shared === null && code[k].op === OP.BL)) return null;
      return { t: 'say', key: shared === null ? key.trim() : `SVM_${shared}`, shared, speaker: speaker.arg };
    }

    /** The topic a choice is added to: pushed before the text, which may be a longer expression. */
    function topicBefore(k, isPlain) {
      if (isPlain) return code[k - 1] ? code[k - 1].arg : -1;
      for (let i = k - 1; i >= 0 && k - i < 40; i--) {
        const { op, arg } = code[i];
        if ((op === OP.PUSHI || op === OP.PUSHVI) && arg >= 0 && arg < script.count && script.isInstance(arg) && script.parent(arg) === C_INFO) return arg;
      }
      return -1;
    }

    function read(from, to) {
      const out = [];
      for (let k = from; k < to;) {
        const o = code[k];
        if (o.op === OP.RSR) { out.push({ t: 'ret' }); return out; }
        if (o.op === OP.BZ) { // jumps when the condition is false; a jump right before that place skips the else side
          const past = target(o), last = code[past - 1];
          const hasElse = last.op === OP.B && target(last) >= past;
          const end = hasElse ? Math.min(target(last), to) : past;
          out.push({ t: 'if', at: o.at, then: read(k + 1, hasElse ? past - 1 : past), else: hasElse ? read(past, end) : [] });
          k = Math.max(end, k + 1);
        } else if (o.op === OP.B) k = Math.max(target(o), k + 1);
        else { const event = eventAt(k); if (event) out.push(event); k++; }
      }
      return out;
    }
    return withoutReturns(read(0, code.length));
  }

  const returns = nodes => {
    const last = nodes[nodes.length - 1];
    return !!last && (last.t === 'ret' || (last.t === 'if' && returns(last.then) && returns(last.else)));
  };

  /** When one side of an if returns, everything after the if belongs to the other side. */
  function withoutReturns(nodes) {
    const out = [];
    for (let k = 0; k < nodes.length; k++) {
      const n = nodes[k];
      if (n.t === 'ret') break;
      if (n.t !== 'if') { out.push(n); continue; }
      let then = n.then, otherwise = n.else;
      const rest = nodes.slice(k + 1);
      const moved = returns(then) !== returns(otherwise);
      if (moved && returns(then)) otherwise = otherwise.concat(rest);
      else if (moved) then = then.concat(rest);
      const done = moved || returns(then);
      out.push({ ...n, then: withoutReturns(then), else: withoutReturns(otherwise) });
      if (done) break;
    }
    return out;
  }

  /** Which functions say something, or do anything a conversation shows, themselves or through what they call. */
  function createReach(nodesOf) {
    const memo = { say: new Map(), any: new Map() };
    const own = (nodes, kind, calls) => nodes.some(n => {
      if (n.t === 'if') { const a = own(n.then, kind, calls), b = own(n.else, kind, calls); return a || b; }
      if (n.t === 'call') { calls.push(n.fn); return false; }
      return kind === 'any' || n.t === kind;
    });
    return function reaches(fn, kind) {
      const known = memo[kind];
      if (known.has(fn)) return known.get(fn);
      const seen = new Set([fn]);
      for (const f of seen) {
        const calls = [];
        if (known.get(f) || own(nodesOf(f), kind, calls)) { known.set(fn, true); return true; }
        for (const c of calls) if (known.get(c) !== false) seen.add(c);
      }
      for (const f of seen) known.set(f, false);
      return false;
    };
  }

  // Places of a string that are read to see who says it there. "Back" has 946, which would take a second; no line has over 254.
  const MOST_CHECKED = 300;

  const NO_CONDITION = [];
  const isAlways = wording => !!wording && !wording.length;
  const { both } = conditionText;

  /**
   * The conversation that starts with a function.
   * @param {object} ctx  script, people (from speakers.analyze), wording(fn, at, negate), links(choice node),
   *   sameWords(name, voice): the voices that say a shared line with the same words
   * @param {number} fn
   * @param {number} npc  the character it belongs to, or -1
   * @returns {object[]} steps: line, choices, oneOf, back, topics, end
   */
  function readSteps(ctx, fn, npc) {
    const { script, people } = ctx;
    const SELF = script.indexOf('SELF'), OTHER = script.indexOf('OTHER'), HERO = script.indexOf('HERO');
    const PC_HERO = script.indexOf('PC_HERO');
    const read = new Map();
    const nodesOf = f => {
      if (!read.has(f)) read.set(f, readFunction(script, f));
      return read.get(f);
    };
    const reaches = ctx.reaches || createReach(nodesOf);
    const speaks = nodes => nodes.some(n => n.t === 'say' || (n.t === 'if' && (speaks(n.then) || speaks(n.else))) || (n.t === 'call' && reaches(n.fn, 'say')));
    const matters = n => (n.t === 'if' ? n.then.some(matters) || n.else.some(matters) : n.t !== 'call' || reaches(n.fn, 'any'));

    const shown = new Set(); // the choices already part of this conversation
    let ids = 0;

    function lineOf(node, self) {
      const { shared } = node;
      let who = node.speaker;
      if (who === OTHER || who === HERO) who = PC_HERO;
      else if (who === SELF || script.name(who).endsWith('.SLF')) { // or the parameter of a function called with self
        who = self;
        if (who < 0 && !shared) { const known = people.speakerOf(`${node.key}.WAV`); who = known ? script.indexOf(known.instance) : -1; }
      }
      const voice = people.voiceAt(who);
      if (!shared) return { t: 'line', key: node.key, who: people.personAt(who), voice };
      const sameWords = ctx.sameWords ? ctx.sameWords(shared, voice) : [];
      return { t: 'line', key: voice === null ? node.key : `SVM_${voice}_${shared}`, shared, sameWords, who: people.personAt(who), voice };
    }

    // While reading, a state holds the choices on offer. Every path ends in an ending: {key, steps}. Two endings with
    // one key are the same: the same menu, whether shown in full or as "back".
    const optionKey = node => `${node.fn}:${node.text === null ? '' : `=${node.text}`}`;
    const copy = state => ({ ...state, menu: state.menu.slice() });
    /** The game clears only the named topic's choices. Helpers shared by several topics add to and clear each of them. */
    const cleared = (menu, topic) => menu
      .map(o => (o.topics.some(t => t === topic || t < 0) ? { ...o, topics: o.topics.filter(t => t !== topic && t >= 0) } : o))
      .filter(o => o.topics.length);

    function run(allNodes, state, at, tail) {
      const nodes = allNodes.filter(matters), steps = [];
      for (let k = 0; k < nodes.length; k++) {
        const n = nodes[k], last = tail && k === nodes.length - 1;
        if (n.t === 'say') steps.push(lineOf(n, state.npc));
        else if (n.t === 'stop') state.stopped = true;
        else if (n.t === 'next') state.npc = n.npc;
        else if (n.t === 'clear') { state.menu = cleared(state.menu, n.topic); state.touched = true; }
        else if (n.t === 'add') {
          const key = optionKey(n), known = state.menu.findIndex(o => o.key === key);
          if (known < 0) state.menu.push({ key, node: n, topics: [n.topic], when: NO_CONDITION });
          else if (!state.menu[known].topics.includes(n.topic)) state.menu[known] = { ...state.menu[known], topics: [...state.menu[known].topics, n.topic] };
          state.touched = true;
        } else {
          let part;
          if (n.t === 'if') part = branch(n, state, at, last);
          else if (at.calls.includes(n.fn)) { skipped++; continue; } // calls itself
          else if (!reaches(n.fn, 'say')) {
            offerings(n.fn, state, at);
            if (last) return { steps, end: finish(state) };
            continue;
          } else {
            const self = state.npc;
            part = run(nodesOf(n.fn), state, { fn: n.fn, calls: at.calls.concat(n.fn) }, last);
            state.npc = self;
          }
          steps.push(...part.steps);
          if (last) return { steps, end: part.end };
        }
      }
      return { steps, end: tail ? finish(state) : null };
    }

    /**
     * Runs a function that only changes what's on offer. Shops offer the same long menu again after each answer, so
     * the last result is kept for each function.
     */
    const offered = new Map(); // function -> {from, to}: what was on offer before and after
    let skipped = 0; // calls left out because they lead back to themselves, so a result holds only there
    function offerings(fn, state, at) {
      let known = offered.get(fn);
      if (!known || known.from.length !== state.menu.length || !known.from.every((o, i) => o === state.menu[i])) {
        const before = skipped;
        known = { from: state.menu.slice(), to: { ...copy(state), touched: false, stopped: false } };
        run(nodesOf(fn), known.to, { fn, calls: at.calls.concat(fn) }, false);
        if (skipped === before) offered.set(fn, known); else offered.delete(fn);
      }
      state.menu = known.to.menu.slice();
      state.touched ||= known.to.touched;
      state.stopped ||= known.to.stopped;
    }

    function branch(n, state, at, tail) {
      const sides = [false, true].map(negate => {
        const nodes = negate ? n.else : n.then;
        return { nodes, speaks: speaks(nodes), state: copy(state), when: undefined, negate };
      });
      const wordingOf = side => (side.when === undefined ? (side.when = ctx.wording(at.fn, n.at, side.negate)) : side.when);
      const silent = !sides[0].speaks && !sides[1].speaks;
      const parts = sides.map(side => run(side.nodes, side.state, at, tail && !silent));
      if (!tail || silent) merge(state, sides, wordingOf);
      if (silent) return { steps: [], end: tail ? finish(state) : null };

      const [a, b] = parts.map(p => p.end);
      const same = !!a && !!b && a.key === b.key;
      let end = same ? (b.full ? b : a) : null;
      const shared = same || (!a && !b) ? takeShared(parts) : []; // said either way
      const speaking = sides.map((side, i) => parts[i].steps.length > 0);
      const oneOf = { t: 'oneOf', options: [], everyPath: speaking[0] && speaking[1] };
      sides.forEach((side, i) => {
        const { steps, end: own } = parts[i];
        const inner = steps.length === 1 && steps[0].t === 'oneOf' ? steps[0] : null;
        if (!speaking[i]) { if (!same) end = own; return; }
        // Endings that differ are told in each alternative; a common one comes after the group.
        const ending = same || !own ? [] : [own];
        if (inner && inner.options.length === 1 && !(ending.length && !inner.everyPath)) {
          const only = inner.options[0]; // an if within an if: both conditions
          oneOf.options.push({ ...only, when: both(wordingOf(side), only.when) });
        } else if (inner && side.negate && speaking[0]) {
          // else if: one flat group. The very last else would need every condition before it, so it goes without.
          for (const o of inner.options) oneOf.options.push({ ...o, when: o.negated ? null : o.when, steps: o.open && inner.everyPath ? o.steps.concat(ending) : o.steps });
          if (!inner.everyPath) { oneOf.everyPath = false; if (!same) end = own; }
        } else {
          oneOf.options.push({ when: wordingOf(side), negated: side.negate, open: !ending.length && !!(own || !tail), steps: steps.concat(ending) });
        }
      });
      return { steps: [...(oneOf.options.length ? [oneOf] : []), ...shared], end };
    }

    /** Takes the steps that all paths end with off them and returns them; kept(path) says how many first steps stay. */
    function takeShared(paths, kept = () => 0) {
      let n = 0;
      const nth = (path, k) => path.steps[path.steps.length - 1 - k];
      const canTake = path => path.steps.length - n > (kept(path));
      while (paths.every(p => canTake(p) && sameStep(nth(p, n), nth(paths[0], n)))) n++;
      const shared = paths[0].steps.slice(paths[0].steps.length - n);
      for (const p of paths) p.steps = p.steps.slice(0, p.steps.length - n);
      return shared;
    }

    /** After an if whose sides offer different choices: all of them, each with the condition of its side. */
    function merge(state, sides, wordingOf) {
      const [a, b] = sides.map(s => s.state);
      const inA = new Set(a.menu.map(o => o.key)), inB = new Map(b.menu.map(o => [o.key, o]));
      const menu = [];
      for (const o of a.menu) {
        const twin = inB.get(o.key);
        if (!twin) menu.push({ ...o, when: both(wordingOf(sides[0]), o.when) });
        else if (twin === o) menu.push(o);
        else menu.push({ ...o, when: isAlways(o.when) && isAlways(twin.when) ? NO_CONDITION : null });
      }
      for (const o of b.menu) if (!inA.has(o.key)) menu.push({ ...o, when: both(wordingOf(sides[1]), o.when) });
      state.menu = menu;
      state.touched = a.touched || b.touched;
      state.stopped = a.stopped && b.stopped;
      state.npc = a.npc !== state.npc ? a.npc : b.npc;
    }

    function finish(state) {
      const simple = t => ({ key: t, full: false, steps: [{ t }] });
      if (state.stopped) return simple('end');
      if (!state.menu.length) return simple('topics');
      const key = `menu ${state.menu.map(o => o.key).sort().join('|')}`;
      // Scripts often drop a used choice from a menu. With nothing new in it, it's still a way back.
      if (!state.touched || state.menu.every(o => shown.has(o.key))) return { key, full: false, steps: [{ t: 'back' }] };
      for (const o of state.menu) shown.add(o.key);
      const id = `m${ids++}`;
      const answers = state.menu.map(o => run(nodesOf(o.node.fn), { menu: state.menu.slice(), touched: false, stopped: false, npc }, { fn: o.node.fn, calls: [o.node.fn] }, true));
      const after = rejoin(answers);
      const options = state.menu.map((o, i) => ({
        id: `${id}.${i}`,
        links: o.node.text === null ? null : ctx.links(o.node),
        when: o.when && o.when.length ? o.when : null,
        steps: answers[i].steps.concat(answers[i].end || []),
      }));
      return { key, full: true, steps: [{ t: 'choices', id, options }, ...after] };
    }

    /** Whether a step is what Marvin says first after a choice. */
    const isAnswer = step => (step.t === 'line' ? !!step.who && step.who.isHero : step.t === 'oneOf' && step.options.some(o => o.steps.length > 0 && isAnswer(o.steps[0])));

    /**
     * Takes what all branches end with off them, so that it can be shown once, after the choices. A branch always
     * keeps Marvin's own answer.
     */
    function rejoin(answers) {
      const ends = answers.map(a => a.end);
      if (answers.length < 2 || ends.some(e => !e || e.key !== ends[0].key)) return [];
      const full = ends.find(e => e.full);
      const shared = takeShared(answers, path => (path.steps.length && isAnswer(path.steps[0]) ? 1 : 0));
      if (!shared.length && !full) return [];
      for (const a of answers) a.end = null;
      return [...shared, full || ends[0]];
    }

    const start = run(nodesOf(fn), { menu: [], touched: false, stopped: false, npc }, { fn, calls: [fn] }, true);
    return tidy(start.steps.concat(start.end || []));
  }

  function sameStep(a, b) {
    if (a.key !== undefined && a.t === b.t) return a.key === b.key && a.who === b.who; // a line, or an ending
    if (a.t !== 'oneOf' || b.t !== 'oneOf' || a.options.length !== b.options.length) return false;
    return a.options.every((o, i) => JSON.stringify(o.when) === JSON.stringify(b.options[i].when)
      && o.steps.length === b.options[i].steps.length && o.steps.every((s, k) => sameStep(s, b.options[i].steps[k])));
  }

  /** Endings unpacked, and only the documented fields left. */
  function tidy(steps) {
    return steps.flatMap(s => {
      if (s.t === undefined) return tidy(s.steps); // an ending
      if (s.t === 'choices') return [{ ...s, options: s.options.map(o => ({ ...o, steps: tidy(o.steps) })) }];
      if (s.t === 'oneOf') return [{ t: 'oneOf', options: s.options.map(o => ({ when: o.when && o.when.length ? o.when : null, steps: tidy(o.steps) })) }];
      return [s];
    });
  }

  // ---- The index: where each string is used, and what starts it ----

  // Functions the game runs by name: routines, object states, and its own entry points.
  const ENGINE_NAME = /^(ZS_|STARTUP_|INIT_|REGISTER|PLAYER_|G_|FOCUSNAMES|B_|KM_PERFRAME$)|_S\d$/;
  const NAME_LIKE = /^[A-Z][A-Z0-9_]{4,}$/i;
  const AFTER_NAME = ['', '_START', '_END', '_S1', '_01', '_FUNC', '_STOP'];                 // a name in a text
  const AFTER_CUTSCENE = ['_START', '_APPLY', '_FINISH', '_END', '_STOP', '_PREPARE'];       // a cutscene object
  // Kinds of functions, as bits.
  const SAYS = 1, OFFERS = 2, SHOWS = 4, STARTED = 8;
  // What a variable is set to, when that isn't a fixed number.
  const NOT_FIXED = -0x80000000, AT_RANDOM = NOT_FIXED + 1;
  const COUNTS = new Set([OP.ADDMOVI, OP.SUBMOVI, OP.MULMOVI, OP.DIVMOVI]);

  /** Numbers in pairs, for looking up by key: list[from[key]] … list[from[key + 1] - 1] are the key's values. */
  function groupBy(keys, values, size) {
    const from = new Int32Array(size + 2), list = new Int32Array(values.length);
    for (const key of keys) from[key + 2]++;
    for (let i = 2; i < from.length; i++) from[i] += from[i - 1];
    for (let k = 0; k < values.length; k++) list[from[keys[k] + 1]++] = values[k];
    return { from, list, of: key => list.subarray(from[key], from[key + 1]) };
  }

  const normalize = key => String(key || '').trim().toUpperCase();
  /** DIA_KURT_HELLO_15_01 -> DIA_KURT_HELLO */
  const withoutNumbers = key => key.replace(/_\d+_\d+$/, '');
  const ownName = textName => textName.replace(/^DIALOG_(?=SVM_)/, '');

  /** The Crowdin keys a choice's text can have, best first. `answer` is Marvin's first line after it. */
  function namesOf(textName, base, endings, answer) {
    if (textName) return [ownName(textName)];
    return [...new Set([...endings.map(e => base + e), ...(answer ? [`${withoutNumbers(answer)}_CHOICE`] : [])])];
  }

  /**
   * Reads what is needed to find any string's conversation.
   * @param {object} script   from scriptFile.parse
   * @param {object} people   from speakers.analyze
   * @param {{notes: object, subtitles?: Map<string, string>}} opts  and those of util.createPacer
   */
  async function build(script, people, opts) {
    // Two functions, so that nothing collected along the way (such as the subtitles) stays in memory.
    return createIndex(script, people, await collect(script, people, opts));
  }

  /** Reads all scripts, in short slices so that the page stays responsive. */
  async function collect(script, people, opts) {
    const { notes, subtitles = null } = opts;
    const { isLong, pause, longestSliceMs } = util.createPacer(opts);

    const id = script.indexOf;
    const [AI_OUTPUT, ADD_CHOICE, CLEAR, STOP] = ['AI_OUTPUT', 'INFO_ADDCHOICE', 'INFO_CLEARCHOICES', 'AI_STOPPROCESSINFOS'].map(id);
    const TRIA_NEXT = id('TRIA_NEXT'), OTHER = id('OTHER'), HERO = id('HERO'), RANDOM = id('HLP_RANDOM');
    const saysShared = new Set(SAY_SHARED.map(id)), saidApart = new Set(SAID_APART.map(id));
    const HERO_VOICE = people.voiceAt(id('PC_HERO'));
    const C_INFO = id('C_INFO');
    const [INFO_NPC, INFO_FN, INFO_TEXT, INFO_IMPORTANT] = ['NPC', 'INFORMATION', 'DESCRIPTION', 'IMPORTANT'].map(n => id(`C_INFO.${n}`));

    const kinds = new Uint8Array(script.count);
    const isConstantText = p => p.op === OP.PUSHV && script.type(p.arg) === T.STRING && (script.flags(p.arg) & F.CONST) !== 0;
    const constantText = p => (isConstantText(p) ? script.value(p.arg)[0] : null);
    const nameOf = symbol => (script.isNamed(symbol) ? script.name(symbol) : null);

    // Functions the game may run: marked once, then followed.
    const queue = [];
    const start = fn => { if (script.isFunction(fn) && !(kinds[fn] & STARTED)) { kinds[fn] |= STARTED; queue.push(fn); } };

    // 1. Objects: dialogue topics, and functions other objects and characters carry in their data.
    const topics = new Map();     // topic's symbol -> {npc, fn, text, important}; text: a symbol, -1 none, -2 built at run time
    const topicsOfFn = new Map(); // information function -> topics' symbols
    for (let i = 0; i < script.count; i++) {
      if (isLong()) await pause();
      const isPrototype = script.type(i) === T.PROTOTYPE && script.address(i) >= 0;
      if (!isPrototype && !script.isInstance(i)) continue;
      const topic = script.parent(i) === C_INFO && C_INFO >= 0 ? { npc: -1, fn: -1, text: -1, important: false } : null;
      let value = { op: 0, arg: -1 }, target = value;
      script.walk(script.address(i), script.endOf(script.address(i)), (op, arg) => {
        if (op === OP.MOVI || op === OP.MOVS || op === OP.MOVVF) {
          const field = target.arg;
          if (topic && field === INFO_NPC) topic.npc = value.arg;
          else if (topic && field === INFO_FN) topic.fn = value.arg;
          else if (topic && field === INFO_TEXT) topic.text = isConstantText(value) ? value.arg : -2;
          else if (topic && field === INFO_IMPORTANT) topic.important = value.op === OP.PUSHI ? value.arg !== 0 : (script.value(value.arg) || [0])[0] !== 0;
          else if (!topic && field >= 0 && field < script.count && script.type(field) === T.FUNC) start(value.arg);
        }
        value = target;
        target = { op, arg };
      });
      if (!topic || !script.isFunction(topic.fn)) continue;
      topics.set(i, topic);
      topicsOfFn.set(topic.fn, [...(topicsOfFn.get(topic.fn) || []), i]);
      start(topic.fn);
    }

    // 2. Functions: what each one says and offers, and which others it calls, offers or mentions.
    const saidIn = new Map();     // line's key, or $NAME for a shared one -> functions
    const answers = new Map();    // function -> keys of Marvin's lines in it
    const sharedAnswers = new Map(); // the same for his shared lines
    const choices = [];           // {parent, fn, text}; text: a symbol, or -2 when built at run time
    const refs = [], refsFrom = new Int32Array(script.count + 1); // functions mentioned by each function
    const children = [], parentOf = []; // a called or offered function, and by which
    const written = [], writes = []; // a variable, and what sets it: function, address, value
    const calls = new Map();      // function -> functions it calls, in order
    const byText = new Map(), byObject = new Map();
    const functionsNamed = (known, symbol, name, endings) => {
      if (!known.has(symbol)) known.set(symbol, name === null ? [] : endings.map(e => id(name + e)).filter(script.isFunction));
      return known.get(symbol);
    };
    const mentioned = p => {
      if (p.op !== OP.PUSHI && p.op !== OP.PUSHV && p.op !== OP.PUSHVI) return [];
      if (p.arg < 0 || p.arg >= script.count) return [];
      const type = script.type(p.arg);
      if (type === T.FUNC) return script.isFunction(p.arg) ? [p.arg] : [];
      if (type === T.INSTANCE) return functionsNamed(byObject, p.arg, nameOf(p.arg), AFTER_CUTSCENE);
      if (type === T.STRING && isConstantText(p)) {
        if (byText.has(p.arg)) return byText.get(p.arg);
        const text = script.value(p.arg)[0];
        return functionsNamed(byText, p.arg, NAME_LIKE.test(text) ? text.toUpperCase() : null, AFTER_NAME);
      }
      return [];
    };
    const isVariable = p => p.op === OP.PUSHV && script.type(p.arg) === T.INT && !(script.flags(p.arg) & (F.CONST | F.MEMBER));
    const fixedValue = p => {
      if (p.op === OP.PUSHI) return p.arg;
      if (p.op === OP.BE && p.arg === RANDOM) return AT_RANDOM;
      return p.op === OP.PUSHV && script.type(p.arg) === T.INT && script.flags(p.arg) & F.CONST ? script.value(p.arg)[0] : NOT_FIXED;
    };
    for (let fn = 0; fn < script.count; fn++) {
      refsFrom[fn] = refs.length;
      if (!script.isFunction(fn)) continue;
      if (isLong()) await pause();
      if (ENGINE_NAME.test(script.name(fn))) start(fn);
      const says = (key, speaker, list, answer) => {
        const known = saidIn.get(key);
        if (!known) saidIn.set(key, [fn]);
        else if (!known.includes(fn)) known.push(fn);
        kinds[fn] |= SAYS | SHOWS;
        if (speaker !== OTHER && speaker !== HERO) return;
        if (!list.has(fn)) list.set(fn, []);
        list.get(fn).push(answer);
      };
      const none = { op: 0, arg: -1 };
      let a = none, b = none, c = none; // the last three instructions, `c` the latest
      script.walk(script.address(fn), script.endOf(script.address(fn)), (op, arg, index, address) => {
        const at = { op, arg };
        if (op === OP.MOVI || COUNTS.has(op)) {
          if (isVariable(c)) { written.push(c.arg); writes.push(fn, address, op === OP.MOVI ? fixedValue(b) : NOT_FIXED); }
        } else if (op === OP.BL) {
          const callee = script.functionAt(arg);
          if (callee === TRIA_NEXT) kinds[fn] |= SHOWS;
          else if (saysShared.has(callee)) {
            const name = sharedName(constantText(c));
            if (name) says(`$${name}`, a.arg, sharedAnswers, `SVM_${HERO_VOICE}_${name}`);
          } else if (callee >= 0 && !saidApart.has(callee)) {
            refs.push(callee);
            children.push(callee);
            parentOf.push(fn);
            if (!calls.has(fn)) calls.set(fn, []);
            calls.get(fn).push(callee);
          }
        } else if (op === OP.BE) {
          if (arg === AI_OUTPUT) {
            const text = constantText(c);
            if (text) says(normalize(text), a.arg, answers, normalize(text));
          } else if (arg === ADD_CHOICE && c.op === OP.PUSHI && script.isFunction(c.arg)) {
            choices.push({ parent: fn, fn: c.arg, text: isConstantText(b) ? b.arg : -2 });
            children.push(c.arg);
            parentOf.push(fn);
            kinds[fn] |= OFFERS | SHOWS;
          } else if (arg === CLEAR || arg === STOP) kinds[fn] |= SHOWS;
        } else for (const f of mentioned(at)) refs.push(f);
        a = b; b = c; c = at;
      });
    }
    refsFrom[script.count] = refs.length;

    // 3. Everything started functions lead to.
    for (const name of notes.startedByLevel) start(id(name));
    while (queue.length) {
      if (isLong()) await pause();
      const fn = queue.pop();
      for (let k = refsFrom[fn]; k < refsFrom[fn + 1]; k++) start(refs[k]);
    }

    // 4. Who calls or offers each function, and what sets each variable.
    const parents = groupBy(children, parentOf, script.count);
    if (isLong()) await pause();
    const writesTo = groupBy(written, written.map((_, k) => k * 3), script.count);
    if (isLong()) await pause();

    // 5. Functions that say or show something through the ones they call.
    const viaCalls = { say: new Uint8Array(script.count), any: new Uint8Array(script.count) };
    const callers = new Map();
    for (const [fn, list] of calls) {
      if (isLong()) await pause();
      for (const f of list) { if (!callers.has(f)) callers.set(f, []); callers.get(f).push(fn); }
    }
    for (const [reached, bit] of [[viaCalls.say, SAYS], [viaCalls.any, SHOWS]]) {
      const next = [];
      for (let fn = 0; fn < script.count; fn++) if (kinds[fn] & bit) { reached[fn] = 1; next.push(fn); }
      while (next.length) {
        if (isLong()) await pause();
        for (const f of callers.get(next.pop()) || []) if (!reached[f]) { reached[f] = 1; next.push(f); }
      }
    }

    // 6. The names a choice's string can have, and Marvin's line with the same text in the game.
    /** Marvin's lines right after a choice: the branch's own, or those of the first function it calls that has any. */
    const answersOf = (fn, list = answers, depth = 3) => {
      if (list.has(fn) || !depth) return list.get(fn) || [];
      for (const f of calls.get(fn) || []) { const found = viaCalls.say[f] ? answersOf(f, list, depth - 1) : []; if (found.length) return found; }
      return [];
    };
    const namedIn = new Map();  // possible key -> functions offering that choice, or topics as -1 - symbol
    const sameLine = new Map(); // `function:text` -> key of Marvin's line
    const remember = (names, user, fn, text) => {
      for (const name of names) {
        const known = namedIn.get(name);
        if (!known) namedIn.set(name, [user]);
        else if (!known.includes(user)) known.push(user);
      }
      if (!subtitles || sameLine.has(`${fn}:${text}`)) return;
      const line = [...answersOf(fn), ...answersOf(fn, sharedAnswers)].find(key => (subtitles.get(key) || '').trim() === text.trim());
      if (line) sameLine.set(`${fn}:${text}`, line);
    };
    const choiceNames = (fn, textName) => namesOf(textName, script.name(fn), ['_CHOICE'], answersOf(fn)[0]);
    const topicNames = (topic, fn, textName) => namesOf(textName, script.name(topic), ['_DESCRIPTION', '_CHOICE'], answersOf(fn)[0]);
    for (const c of choices) {
      if (isLong()) await pause();
      if (c.text >= 0) remember(choiceNames(c.fn, nameOf(c.text)), c.parent, c.fn, script.value(c.text)[0]);
    }
    for (const [topic, t] of topics) {
      if (isLong()) await pause();
      if (t.text >= 0 && !t.important) remember(topicNames(topic, t.fn, nameOf(t.text)), -1 - topic, t.fn, script.value(t.text)[0]);
    }
    // For conversations read later: the first answer of each function that can follow a choice.
    const firstAnswer = new Map();
    for (const fn of new Set([...choices.map(c => c.fn), ...topicsOfFn.keys()])) {
      if (isLong()) await pause();
      const [key] = answersOf(fn);
      if (key) firstAnswer.set(fn, key);
    }
    // 7. Which voices say a shared line with the same words: they have one string in Crowdin.
    const byWords = new Map(); // name -> words -> voices
    for (const [key, words] of subtitles || []) {
      if (isLong()) await pause();
      const line = key.startsWith('SVM_') ? sharedLines.parse(key) : null;
      if (!line || typeof line.form !== 'number' || !saidIn.has(`$${line.name}`)) continue;
      if (!byWords.has(line.name)) byWords.set(line.name, new Map());
      const voices = byWords.get(line.name), same = words.trim();
      if (voices.has(same)) voices.get(same).push(line.form); else voices.set(same, [line.form]);
    }
    const voiceGroups = new Map([...byWords].map(([name, voices]) => [name, [...voices.values()]]));
    await pause(); // before createIndex
    return {
      topics, topicsOfFn, saidIn, choices, namedIn, sameLine, firstAnswer, voiceGroups, kinds, viaCalls, parents,
      writesTo, writes: Int32Array.from(writes),
      stats: { topics: topics.size, lines: saidIn.size, longestSliceMs: longestSliceMs() },
    };
  }

  function createIndex(script, people, data) {
    const { topics, topicsOfFn, saidIn, choices, namedIn, sameLine, firstAnswer, voiceGroups, kinds, viaCalls, parents, writesTo, writes, stats } = data;
    const id = script.indexOf;
    const nameOf = symbol => (script.isNamed(symbol) ? script.name(symbol) : null);
    const isStarted = fn => (kinds[fn] & STARTED) !== 0;
    const isTopicRoot = root => root < 0; // roots are functions, or topics as -1 - symbol

    /** A function and everything that leads to it through calls and choices. */
    function leadingTo(fn) {
      const found = new Set([fn]);
      for (const f of found) for (const p of parents.of(f)) found.add(p);
      return found;
    }

    /**
     * Where a function's lines are heard: the topics that lead to it, or outside them the outermost functions that
     * themselves say or offer something.
     */
    function rootsOf(fn) {
      const all = leadingTo(fn);
      const roots = [...all].flatMap(f => (topicsOfFn.get(f) || []).map(t => -1 - t));
      // Functions that no topic leads to. Of several that lead to each other, the first in the scripts counts.
      const speaking = [...all].filter(f => kinds[f] & (SAYS | OFFERS)).sort((x, y) => x - y);
      const above = new Map(speaking.map(f => [f, leadingTo(f)]));
      const isInTopic = f => [...above.get(f)].some(g => topicsOfFn.has(g));
      const outermost = speaking.filter(f => !isInTopic(f)
        && !speaking.some(g => g !== f && above.get(f).has(g) && (g < f || !above.get(g).has(f))));
      roots.push(...outermost);
      // Something other than those may start the function itself.
      if (isStarted(fn) && kinds[fn] & (SAYS | OFFERS) && !roots.some(r => isTopicRoot(r) || isStarted(r))) roots.push(fn);
      return roots;
    }

    const usersOf = key => {
      const name = normalize(key), shared = sharedLines.parse(name);
      return [...new Set([...(saidIn.get(name) || []), ...(shared && saidIn.get(`$${shared.name}`) || []), ...(namedIn.get(name) || [])])];
    };

    function placesOf(users) {
      const roots = new Set();
      for (const u of users) for (const r of isTopicRoot(u) ? [u] : rootsOf(u)) roots.add(r);
      const used = [...roots].filter(r => isTopicRoot(r) || isStarted(r));
      return (used.length ? used : [...roots])
        .sort((x, y) => (isTopicRoot(x) !== isTopicRoot(y) ? x - y : Math.abs(x) - Math.abs(y))) // topics first
        .map(placeAt);
    }

    function placeAt(root) {
      const symbol = isTopicRoot(root) ? -1 - root : root, name = script.name(symbol);
      return { id: name, kind: isTopicRoot(root) ? 'topic' : 'trigger', fn: isTopicRoot(root) ? topics.get(symbol).fn : root, name };
    }

    /** Whether a string is part of a conversation, as a line or as the text of a choice. `anyone`: a shared line may be another voice's. */
    function isIn(place, name, anyone = false) {
      const shared = sharedLines.parse(name);
      const isNamed = links => !!links && links.names.includes(name);
      const isSaid = s => (s.shared ? !!shared && s.shared === shared.name && (anyone || sharedLines.fits(shared.form, s)) : normalize(s.key) === name);
      const isShown = steps => steps.some(s => (s.t === 'line' ? isSaid(s)
        : (s.options || []).some(o => isNamed(o.links) || isShown(o.steps))));
      const c = conversation(place);
      return isNamed(c.topic) || isShown(c.steps);
    }

    let latest = { name: null, places: null }; // status() and places() are asked about the same string
    function placesFor(key) {
      const name = normalize(key);
      if (latest.name !== name) latest = { name, places: findPlaces(name) };
      return latest.places;
    }

    /** A few scripts offer a choice and take it away at once. A line after it opens on its own instead. */
    function findPlaces(name) {
      const users = usersOf(name), places = placesOf(users);
      if (places.length > MOST_CHECKED) return places;
      let found = places.filter(p => isIn(p, name));
      if (!found.length) found = places.filter(p => isIn(p, name, true));
      return found.length ? found : users.filter(u => !isTopicRoot(u) && isIn(placeAt(u), name)).map(placeAt);
    }

    function status(key) {
      const users = usersOf(key);
      if (!users.length) {
        if (/_\d+_\d+\s*$/.test(key || '') && !sharedLines.parse(key)) return 'missing';
        return /_(Choice|Description)\s*$/i.test(key || '') ? 'unplaced' : 'other';
      }
      const usable = users.filter(u => isTopicRoot(u) || !/UNUSED/.test(script.name(u)));
      if (!usable.length) return 'unused';
      if (usable.some(u => isTopicRoot(u) || rootsOf(u).some(isTopicRoot))) {
        if (placesFor(key).some(p => p.kind === 'topic')) return 'conversation';
        if (!sharedLines.parse(key)) return 'unknown'; // others say a shared line in conversations, but not in this voice
      }
      if (usable.some(isStarted)) return 'trigger';
      return usable.every(u => /^(DIA|TRIA|FINALBOARD)_/.test(script.name(u))) ? 'unused' : 'unknown';
    }

    // ---- What conditions refer to ----

    const choicesTo = new Map(); // function -> the choices that lead to it
    for (const c of choices) { if (!choicesTo.has(c.fn)) choicesTo.set(c.fn, []); choicesTo.get(c.fn).push(c); }

    /** Whether a function always gets to an instruction: no jump leads past it, and nothing returns before it. */
    function alwaysReaches(fn, isIt) {
      let past = -1, isOver = false, found = false;
      script.walk(script.address(fn), script.endOf(script.address(fn)), (op, arg, index, at) => {
        if (isOver) return;
        if (isIt(op, arg, at)) { if (at >= past) isOver = found = true; }
        else if (op === OP.RSR) isOver = true;
        else if (op === OP.B || op === OP.BZ) past = Math.max(past, arg);
      });
      return found;
    }

    const topicOf = symbol => (topics.has(symbol) ? { links: topicLinks(symbol), who: people.personAt(topics.get(symbol).npc) } : null);

    /** The one topic or choice that leads to a function, and whether it always does; null when there isn't exactly one. */
    function originOf(fn, below = []) {
      if (below.includes(fn)) return null;
      const own = topicsOfFn.get(fn) || [], offers = choicesTo.get(fn) || [];
      const callers = [...parents.of(fn)];
      for (const c of offers) callers.splice(callers.indexOf(c.parent), 1);
      const texts = new Set(offers.map(c => (c.text >= 0 ? script.value(c.text)[0] : null)));
      const [caller, ...others] = new Set(callers);
      if (own.length + texts.size + (callers.length ? 1 : 0) !== 1 || others.length) return null;
      if (own.length) return { from: topicOf(own[0]), always: true };
      if (offers.length) {
        const { text } = offers[0];
        return text < 0 ? null : { from: { links: choiceLinks(fn, script.value(text)[0], nameOf(text)), who: null }, always: true };
      }
      const above = originOf(caller, [...below, fn]);
      return above && { from: above.from, always: above.always && alwaysReaches(caller, (op, arg) => op === OP.BL && script.functionAt(arg) === fn) };
    }

    /** Everything that sets a variable; see conditionText.create. */
    function sources(variable) {
      return [...writesTo.of(variable)].map(k => {
        const fn = writes[k], address = writes[k + 1], value = writes[k + 2];
        const origin = originOf(fn);
        return {
          value: value === NOT_FIXED ? null : value === AT_RANDOM ? 'random' : value,
          from: origin && origin.from,
          always: !!origin && origin.always && alwaysReaches(fn, (op, arg, at) => at === address),
        };
      });
    }

    const linksOf = (names, fn, text) => ({ names, sameAsLine: sameLine.get(`${fn}:${text}`) || null, text });
    const context = {
      script,
      people,
      reaches: (fn, kind) => (kind === 'say' ? viaCalls.say : viaCalls.any)[fn] === 1,
      wording: conditionText.create({ script, people, topicOf, sources, questTitle }),
      links: node => choiceLinks(node.fn, node.text, node.textName),
      sameWords: (name, voice) => (voice === null ? [] : (voiceGroups.get(name) || []).find(g => g.includes(voice)) || [voice]),
    };
    function choiceLinks(fn, text, textName) {
      return linksOf(namesOf(textName, script.name(fn), ['_CHOICE'], firstAnswer.get(fn)), fn, text);
    }

    /** The words that open a topic, unless the character speaks first or they are built at run time. */
    function topicLinks(symbol) {
      const t = topics.get(symbol);
      if (!t || t.important || t.text < 0) return null;
      const names = namesOf(nameOf(t.text), script.name(symbol), ['_DESCRIPTION', '_CHOICE'], firstAnswer.get(t.fn));
      return linksOf(names, t.fn, script.value(t.text)[0]);
    }

    const recent = new Map(); // the last few conversations read, by place
    function conversation(place) {
      const known = recent.get(place.id);
      if (known && known.place.kind === place.kind) return known;
      const read = readConversation(place);
      recent.delete(place.id);
      recent.set(place.id, read);
      if (recent.size > 40) recent.delete(recent.keys().next().value);
      return read;
    }

    function readConversation(place) {
      const symbol = place.kind === 'topic' ? id(place.id) : -1;
      const t = topics.get(symbol);
      return {
        place,
        npc: t ? people.personAt(t.npc) : null,
        npcStarts: !!t && t.important,
        topic: topicLinks(symbol),
        steps: readSteps(context, place.fn, t ? t.npc : -1),
      };
    }

    // ---- A character's conversations ----

    let topicsOfPerson = null; // person -> their topics' symbols, in the order of the scripts

    /** Some people are in the scripts several times: they share the constant of their proper name. General names (NAME_HOBO) are of many. */
    const personKey = person => (/^NPCNAME_/.test(person.nameKey) ? person.nameKey : person.instance);

    function topicsLike(symbol) {
      const personOf = topic => people.personAt(topic.npc);
      if (!topicsOfPerson) {
        topicsOfPerson = new Map();
        for (const [s, topic] of topics) {
          const person = personOf(topic);
          if (!person) continue;
          const key = personKey(person);
          if (!topicsOfPerson.has(key)) topicsOfPerson.set(key, []);
          topicsOfPerson.get(key).push(s);
        }
      }
      const person = topics.has(symbol) ? personOf(topics.get(symbol)) : null;
      return person ? topicsOfPerson.get(personKey(person)) : [];
    }

    const speaks = new Map(); // topic's symbol -> whether anything is said in it
    function isSpoken(symbol) {
      const hasLine = steps => steps.some(s => s.t === 'line' || (s.options || []).some(o => hasLine(o.steps)));
      if (!speaks.has(symbol)) { const { fn, npc } = topics.get(symbol); speaks.set(symbol, context.reaches(fn, 'say') || hasLine(readSteps(context, fn, npc))); }
      return speaks.get(symbol);
    }

    /**
     * The conversations before and after a topic, among those of the same character. Topics without a line are skipped.
     * @returns {{previous: object|null, next: object|null}|null}  places; null when there are no others
     */
    function siblings(place) {
      const symbol = place.kind === 'topic' ? id(place.id) : -1, row = topicsLike(symbol), at = row.indexOf(symbol);
      const towards = step => {
        for (let i = at + step; i >= 0 && i < row.length; i += step) if (isSpoken(row[i])) return placeAt(-1 - row[i]);
        return null;
      };
      const previous = towards(-1), next = towards(1);
      return previous || next ? { previous, next } : null;
    }

    function placeByText(text) {
      const isText = symbol => symbol >= 0 && script.value(symbol)[0] === text;
      return placesOf([
        ...choices.filter(c => isText(c.text)).map(c => c.parent),
        ...[...topics].filter(([, t]) => isText(t.text)).map(([symbol]) => -1 - symbol),
      ]);
    }

    function questTitle(code) {
      const symbol = id(`TOPIC_${code}`);
      const value = symbol >= 0 && script.type(symbol) === T.STRING ? script.value(symbol) : null;
      return (value && value[0]) || null;
    }

    return {
      status,
      places: placesFor,
      conversation,
      siblings,
      placeByText,
      questTitle,
      stats,
    };
  }

  const api = { build, readFunction, readSteps };
  NS.dialogueIndex = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
