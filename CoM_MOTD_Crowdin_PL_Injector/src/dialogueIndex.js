// The game's conversations, read from its compiled scripts: what is said in which order, which choices are offered,
// and what depends on earlier events. Knows nothing about the page or Crowdin.
(function (root) {
  'use strict';
  const NS = (root.CoMPL = root.CoMPL || {});
  const { T, F, OP } = NS.scriptFile || require('./scriptFile.js');

  /**
   * One function as nested nodes. The scripts have no backward jumps, so their code reads as ifs within ifs.
   * @returns {object[]} say {key, speaker}, add {fn, text, textName}, clear, stop, call {fn}, next {npc},
   *   if {at, then, else}. `text` is null for a choice whose text is built at run time.
   */
  function readFunction(script, fn) {
    const id = script.indexOf;
    const engine = new Map([['AI_OUTPUT', 'say'], ['INFO_ADDCHOICE', 'add'], ['INFO_CLEARCHOICES', 'clear'], ['AI_STOPPROCESSINFOS', 'stop']]
      .map(([name, kind]) => [id(name), kind]));
    const TRIA_NEXT = id('TRIA_NEXT');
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
        if (callee < 0) return null;
        if (callee !== TRIA_NEXT) return { t: 'call', fn: callee };
        const npc = before(1);
        return npc && npc.op === OP.PUSHVI && script.isInstance(npc.arg) ? { t: 'next', npc: npc.arg } : null;
      }
      if (op !== OP.BE) return null;
      const kind = engine.get(arg);
      if (kind === 'clear' || kind === 'stop') return { t: kind };
      if (kind === 'say') {
        const key = constantText(before(1)), speaker = before(3);
        return key && speaker && speaker.op === OP.PUSHVI ? { t: 'say', key: key.trim(), speaker: speaker.arg } : null;
      }
      if (kind === 'add') {
        const answer = before(1), text = constantText(before(2));
        if (!answer || answer.op !== OP.PUSHI || !script.isFunction(answer.arg)) return null;
        return { t: 'add', fn: answer.arg, text, textName: text !== null && script.isNamed(before(2).arg) ? script.name(before(2).arg) : null };
      }
      return null;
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

  const NO_CONDITION = [];
  const isEither = wording => wording.some(part => typeof part === 'string' && part.includes(' or '));
  /** Two conditions that must both hold; null when either can't be put in words, or the result could be misread. */
  function both(a, b) {
    if (!a || !b) return null;
    if (!a.length || !b.length) return a.length ? a : b;
    return isEither(a) || isEither(b) ? null : [...a, ' and ', ...b];
  }

  /**
   * The conversation that starts with a function.
   * @param {object} ctx  script, people (from speakers.analyze), wording(fn, at, negate), links(choice node)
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
      let who = node.speaker;
      if (who === OTHER || who === HERO) who = PC_HERO;
      else if (who === SELF) {
        who = self;
        if (who < 0) { const known = people.speakerOf(`${node.key}.WAV`); who = known ? script.indexOf(known.instance) : -1; }
      }
      return { t: 'line', key: node.key, who: people.personAt(who), voice: people.voiceAt(who) };
    }

    // While reading, a state holds the choices on offer. Every path ends in an ending: {key, steps}. Two endings with
    // one key are the same: the same menu, whether shown in full or as "back".
    const optionKey = node => `${node.fn}:${node.text === null ? '' : `=${node.text}`}`;
    const copy = state => ({ ...state, menu: state.menu.slice() });

    function run(allNodes, state, at, tail) {
      const nodes = allNodes.filter(matters), steps = [];
      for (let k = 0; k < nodes.length; k++) {
        const n = nodes[k], last = tail && k === nodes.length - 1;
        if (n.t === 'say') steps.push(lineOf(n, state.npc));
        else if (n.t === 'stop') state.stopped = true;
        else if (n.t === 'next') state.npc = n.npc;
        else if (n.t === 'clear') { state.menu = []; state.touched = true; }
        else if (n.t === 'add') {
          const key = optionKey(n);
          if (!state.menu.some(o => o.key === key)) state.menu.push({ key, node: n, when: NO_CONDITION });
          state.touched = true;
        } else {
          let part;
          if (n.t === 'if') part = branch(n, state, at, last);
          else if (at.calls.includes(n.fn)) continue; // calls itself
          else {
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
      const menu = [];
      for (const o of a.menu) {
        const twin = b.menu.find(p => p.key === o.key);
        if (!twin) menu.push({ ...o, when: both(wordingOf(sides[0]), o.when) });
        else if (twin === o || (!(o.when && o.when.length === 0) && !(twin.when && twin.when.length === 0))) menu.push(twin === o ? o : { ...o, when: null });
        else menu.push({ ...o, when: o.when && o.when.length === 0 && twin.when && twin.when.length === 0 ? NO_CONDITION : null });
      }
      for (const o of b.menu) if (!a.menu.some(p => p.key === o.key)) menu.push({ ...o, when: both(wordingOf(sides[1]), o.when) });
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

  const api = { readFunction, readSteps, createReach };
  NS.dialogueIndex = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
