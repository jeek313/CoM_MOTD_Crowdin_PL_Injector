// A conversation and its texts as the rows the Dialogue section shows. Pure functions: no page, no requests.
(function (root) {
  'use strict';
  const NS = (root.CoMPL = root.CoMPL || {});
  const triggerNotes = NS.triggerNotes || require('./triggerNotes.js');
  const sharedLines = NS.sharedLines || require('./sharedLines.js');

  const DEEPEST = 4; // levels of indent
  const BUILT_TEXT = '(text put together by the game)';
  const WARNING = 'Czech wording differs from the spoken line';
  const SAME = 'Same as choice string';
  const MESSAGES = {
    unused: 'Seemingly unused in-game',
    unknown: 'Trigger not found',
    unplaced: 'Couldn\'t place this choice',
    missing: 'Not in your game\'s scripts',
    other: 'Not part of a conversation',
  };
  const WITH_ROWS = new Set(['conversation', 'trigger', 'unused', 'unknown']);
  // Conditions that say how the game picks one of several lines, so they are told once for all of them.
  const PICKED = new Set(['a different answer each time', 'at random']);

  const normalize = key => String(key || '').trim().toUpperCase();
  const capital = text => text.charAt(0).toUpperCase() + text.slice(1);

  const plain = text => String(text || '').replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  /** Whether two texts say the same, apart from brackets, punctuation and upper case. Never true for texts without words. */
  function sameText(a, b) {
    const words = plain(a);
    return words !== '' && words === plain(b);
  }

  /** A condition in words. A linked text is Crowdin's current Czech one, or the game's until it is there. */
  function wording(when, resolve) {
    return when.map(part => {
      if (typeof part === 'string') return part;
      const string = resolve(part);
      return `“${(string && string.cs) || part.text}”`;
    }).join('');
  }

  /** Marvin's first line in a branch; several if it depends on the game. */
  function answersIn(steps) {
    for (const s of steps) {
      if (s.t === 'line' && s.who && s.who.isHero) return [s];
      if (s.t === 'oneOf') { const found = s.options.flatMap(o => answersIn(o.steps)); if (found.length) return found; }
      if (s.t === 'choices') return [];
    }
    return [];
  }

  /** Every line of a conversation, in order. */
  const linesIn = steps => steps.flatMap(s => (s.t === 'line' ? [s] : (s.options || []).flatMap(o => linesIn(o.steps))));

  const sameEverywhere = person => ({ en: person.name, cs: person.name, pl: person.name });

  /** Names in each language for the characters of a conversation. Different ones with the same name get numbers. */
  function createNames(steps, names) {
    const known = new Map(); // name -> instances, in the order they speak
    for (const { who } of linesIn(steps)) {
      if (!who) continue;
      if (!known.has(who.name)) known.set(who.name, []);
      if (!known.get(who.name).includes(who.instance)) known.get(who.name).push(who.instance);
    }
    return who => {
      if (!who) return null;
      const same = known.get(who.name) || [], at = same.indexOf(who.instance), number = same.length > 1 && at >= 0 ? ` ${at + 1}` : '';
      const { en, cs, pl } = names(who);
      return { en: en + number, cs: cs + number, pl: pl + number };
    };
  }

  /**
   * @param {object} input
   * @param {object|null} input.conversation  from the dialogue index
   * @param {string} input.status             of the selected string, from the dialogue index
   * @param {(line: object) => object|null} input.get       the Crowdin string of a line
   * @param {(links: object) => object|null} input.resolve  the Crowdin string of a choice
   * @param {(id: string) => string|null|undefined} input.polish  undefined: not asked yet, null: there is none
   * @param {string|null} input.selectedId
   * @param {string} [input.selectedKey]      marks the selected string before its text is there
   * @param {Map<string, boolean>} input.toggled  branches the user opened or closed
   * @param {{index: number, count: number}} input.places
   * @param {(code: string) => string|null} input.questTitle
   * @param {(person: object) => {en: string, cs: string, pl: string}} [input.names]  the characters' names in each language
   * @param {boolean} [input.isLoading]       whether texts are still on their way
   */
  function build(input) {
    const { conversation, status, get, resolve, polish, selectedId, toggled, places, questTitle, names = sameEverywhere, isLoading = false } = input;
    const selectedKey = normalize(input.selectedKey);
    const message = MESSAGES[status] || null;
    if (!conversation || !WITH_ROWS.has(status)) return { id: null, header: null, rows: [], message, needPolish: [] };

    const { place, npc, steps } = conversation;
    const isTopic = place.kind === 'topic', hasChoices = steps.some(function asks(s) { return s.t === 'choices' || (s.options || []).some(o => o.steps.some(asks)); });
    const namesOf = createNames(steps, names), npcName = npc ? namesOf(npc).en : '';
    const rows = [], needPolish = new Set();

    const stringOf = links => (links ? resolve(links) : null);
    const isSelected = (string, keys) => (string ? string.id === selectedId || (!!selectedKey && normalize(string.key) === selectedKey)
      : !!selectedKey && keys.some(k => normalize(k) === selectedKey));
    const selectedShared = sharedLines.parse(selectedKey);
    /** Before its string is there, a line many characters share counts as selected if its speaker may say the selected string. */
    const isLineSelected = step => {
      const string = get(step);
      if (string || !step.shared) return isSelected(string, [step.key]);
      return !!selectedShared && selectedShared.name === step.shared && sharedLines.fits(selectedShared.form, step);
    };
    const isChoiceSelected = links => !!links && isSelected(stringOf(links), [...links.names, links.sameAsLine]);
    const texts = string => ({
      id: string ? string.id : null, en: string ? string.en : '', cs: string ? string.cs : '', pl: string ? polish(string.id) : null, status: string ? string.status : null,
    });

    /** What a step is that isn't a line or a question, or '' when it goes without saying. */
    function endingText(step) {
      if (step.t === 'end') return isTopic || hasChoices ? 'Conversation ends' : '';
      if (step.t === 'back') return 'Back to the choices above';
      if (step.t !== 'topics' || !isTopic) return '';
      return npc ? `Back to ${npcName}'s other topics` : 'Back to the other topics';
    }

    const holdsSelected = inside => inside.some(s => (s.t === 'line' ? isLineSelected(s)
      : (s.options || []).some(o => (s.t === 'choices' && isChoiceSelected(o.links)) || holdsSelected(o.steps))));

    /** Whether a choice's text is a string of its own, and not the one of the line Marvin says. */
    const isOwn = (string, branch) => !!string && !answersIn(branch).some(a => (get(a) || {}).id === string.id);

    /** The strings in a branch. Null for a line whose string isn't known. */
    const stringsIn = branch => branch.flatMap(s => {
      if (s.t === 'line') return [get(s)];
      return (s.options || []).flatMap(o => {
        const string = s.t === 'choices' ? stringOf(o.links) : null;
        return [...(isOwn(string, o.steps) ? [string] : []), ...stringsIn(o.steps)];
      });
    });

    function sizeOf(branch) {
      const strings = stringsIn(branch), todo = strings.filter(s => s && s.status !== 'approved').length;
      return `+${strings.length} ${strings.length === 1 ? 'line' : 'lines'}${todo ? `, ${todo} not approved` : ''}`;
    }

    /** The game gives both texts, but only a translator can tell if they were meant to differ: ask only when the originals match. */
    function warningFor(string, branch) {
      if (!string || !plain(string.cs)) return null;
      const spoken = answersIn(branch).map(get).filter(s => s && s.id !== string.id && sameText(s.en, string.en) && plain(s.cs));
      if (!spoken.length || spoken.some(s => sameText(s.cs, string.cs))) return null;
      for (const { id } of [string, ...spoken]) if (polish(id) === undefined) needPolish.add(id);
      return spoken.some(s => sameText(polish(s.id), polish(string.id))) ? WARNING : null;
    }

    const label = (rowId, text, indent) => { if (text) rows.push({ kind: 'label', rowId, text, indent: Math.min(indent, DEEPEST) }); };

    /** @param {object[]} branch  the steps after the choice  @param {boolean|null} open  null: no arrow */
    function addChoice(rowId, optionId, links, branch, indent, open, summary) {
      const string = stringOf(links);
      rows.push({
        kind: 'choice', rowId, optionId, ...texts(string), indent: Math.min(indent, DEEPEST), selected: isChoiceSelected(links), open, summary,
        warning: warningFor(string, branch), gameText: string ? null : links ? links.text : BUILT_TEXT,
      });
      return string;
    }

    /** @param {string|null} chosen  ID of the choice's string, for lines that repeat it */
    function addSteps(list, indent, path, chosen) {
      const answers = chosen ? answersIn(list) : [];
      list.forEach((step, i) => {
        const rowId = `${path}/${i}`, before = list[i - 1];
        if (before && before.t === 'choices' && before.options.length > 1) label(`${rowId}:after`, before.options.length === 2 ? 'After either answer' : 'After any answer', indent);
        if (step.t === 'line') addLine(step, indent, rowId, answers.includes(step) ? chosen : null);
        else if (step.t === 'choices') addChoices(step, indent, rowId);
        else if (step.t === 'oneOf') addAlternatives(step, indent, rowId, chosen);
        else label(rowId, endingText(step), indent);
      });
    }

    function addLine(step, indent, rowId, chosen) {
      const string = get(step);
      // The recording is the speaker's. When their voice isn't known, it is one that says this string.
      const key = step.shared && step.voice === null && string ? string.key : step.key;
      rows.push({
        kind: 'line', rowId, key, ...texts(string), who: namesOf(step.who), indent: Math.min(indent, DEEPEST), selected: isLineSelected(step),
        chip: string && string.id === chosen ? SAME : null, note: triggerNotes.lineNote(step.key), voice: step.voice, loading: !string && isLoading,
      });
    }

    const conditionOf = when => (when && when.length ? wording(when, resolve) : '');

    /** One menu can be there several times, under lines that replace each other: its rows are told apart by where they are. */
    function addChoices({ id, options }, indent, path) {
      if (options.length === 1) { // nothing to compare: always open
        const [o] = options, rowId = `${path}/${o.id}`;
        label(`${rowId}:when`, capital(conditionOf(o.when)), indent);
        const string = addChoice(rowId, o.id, o.links, o.steps, indent, null, null);
        addSteps(o.steps, indent, rowId, string && string.id);
        return;
      }
      const branches = options.map(o => {
        const hasMore = linesIn(o.steps).length > 0 || o.steps.some(s => s.t === 'choices');
        const isOpen = hasMore && (toggled.has(o.id) ? toggled.get(o.id) : isChoiceSelected(o.links) || holdsSelected(o.steps));
        return { ...o, hasMore, isOpen };
      });
      const openable = branches.filter(o => o.hasMore);
      rows.push({
        kind: 'group', rowId: path, id, text: 'Marvin can answer', allOpen: openable.length > 0 && openable.every(o => o.isOpen), optionIds: openable.map(o => o.id), indent: Math.min(indent, DEEPEST),
      });
      for (const o of branches) {
        const rowId = `${path}/${o.id}`;
        label(`${rowId}:when`, capital(conditionOf(o.when)), indent);
        const ending = o.hasMore ? '' : o.steps.map(endingText).join('');
        const summary = o.hasMore ? (o.isOpen ? null : sizeOf(o.steps)) : ending ? ending.charAt(0).toLowerCase() + ending.slice(1) : null;
        const string = addChoice(rowId, o.id, o.links, o.steps, indent, o.hasMore ? o.isOpen : null, summary);
        if (o.isOpen) addSteps(o.steps, indent + 1, rowId, string && string.id);
      }
    }

    /** Lines that replace each other, or a single one that is said only sometimes. */
    function addAlternatives({ options }, indent, rowId, chosen) {
      const conditions = options.map(o => conditionOf(o.when));
      const picked = PICKED.has(conditions[0]) && conditions.every(c => !c || c === conditions[0]) ? conditions[0] : null;
      if (options.length === 1) label(rowId, capital(conditions[0]) || 'Only sometimes, depending on the game', indent);
      else label(rowId, `One of these, ${picked || 'depending on the game'}`, indent);
      options.forEach((o, i) => {
        const condition = picked ? '' : conditions[i];
        if (options.length > 1) label(`${rowId}.${i}:when`, i ? `or ${condition}`.trim() : capital(condition), indent + 1);
        addSteps(o.steps, indent + 1, `${rowId}.${i}`, chosen);
      });
    }

    let topic = null;
    if (conversation.topic) topic = addChoice('topic', 'topic', conversation.topic, steps, 0, null, null);
    addSteps(steps, 0, 'main', topic && topic.id);
    return { id: place.id, header: headerOf(), rows, message, needPolish: [...needPolish] };

    function headerOf() {
      const where = places.count > 1 ? { index: places.index, count: places.count } : null;
      if (!isTopic) {
        const { text, quest, name } = triggerNotes.header(place.name, questTitle);
        return { title: text, detail: [quest && `Quest “${quest}”`, name].filter(Boolean).join(' · '), place: where };
      }
      if (conversation.npcStarts) return { title: npc ? `${npcName} starts this conversation` : 'Conversation', detail: '', place: where };
      return { title: npcName || 'Conversation', detail: conversation.topic ? `Topic ${wording([conversation.topic], resolve)}` : '', place: where };
    }
  }

  const api = { build, sameText, wording };
  NS.dialogueView = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
