'use strict';
// A small stand-in for the browser's document: enough to build, find, click and measure what an extension's UI draws.
// Heights are made up: 20 for an element without children, others as tall as their children, unless `height` or doc.heightOf(element) says so.

class Element {
  constructor(doc, tag) {
    Object.assign(this, { ownerDocument: doc, tagName: tag.toUpperCase(), parentNode: null, childNodes: [], attributes: {}, listeners: [], style: {}, scrollTop: 0, height: null, width: null, rect: null, shadowRoot: null, hidden: false });
    this.style.setProperty = (name, value) => { this.style[name] = value; };
    this.dataset = new Proxy({}, {
      get: (_, k) => this.getAttribute(`data-${String(k).replace(/[A-Z]/g, c => `-${c.toLowerCase()}`)}`) ?? undefined,
      set: (_, k, v) => { this.setAttribute(`data-${k.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`)}`, v); return true; },
    });
    this.classList = {
      contains: c => this.className.split(/\s+/).includes(c),
      add: (...cs) => { this.className = [...new Set([...this.className.split(/\s+/).filter(Boolean), ...cs])].join(' '); },
      remove: (...cs) => { this.className = this.className.split(/\s+/).filter(c => c && !cs.includes(c)).join(' '); },
      toggle: (c, on = !this.classList.contains(c)) => { this.classList[on ? 'add' : 'remove'](c); return on; },
    };
  }
  get className() { return this.attributes.class || ''; }
  set className(v) { this.attributes.class = String(v); }
  get id() { return this.attributes.id || ''; }
  set id(v) { this.attributes.id = String(v); }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  getAttribute(name) { return name in this.attributes ? this.attributes[name] : null; }
  removeAttribute(name) { delete this.attributes[name]; }
  hasAttribute(name) { return name in this.attributes; }

  get children() { return this.childNodes.filter(n => n instanceof Element); }
  get firstChild() { return this.childNodes[0] || null; }
  get parentElement() { return this.parentNode instanceof Element ? this.parentNode : null; }
  get nextElementSibling() { const all = this.parentNode ? this.parentNode.children : []; return all[all.indexOf(this) + 1] || null; }
  get isConnected() { let n = this; while (n.parentNode || n.host) n = n.parentNode || n.host; return n === this.ownerDocument.documentElement; }
  insertBefore(node, before) {
    node.remove();
    const at = before ? this.childNodes.indexOf(before) : this.childNodes.length;
    if (at < 0) throw new Error('insertBefore: not a child');
    this.childNodes.splice(at, 0, node);
    node.parentNode = this;
    return node;
  }
  append(...nodes) { for (const n of nodes) this.insertBefore(typeof n === 'string' ? this.ownerDocument.createTextNode(n) : n, null); }
  before(node) { this.parentNode.insertBefore(node, this); }
  contains(node) { for (let n = node; n; n = n.parentNode || n.host) if (n === this) return true; return false; }
  remove() { if (!this.parentNode) return; if (this.contains(this.ownerDocument.focused)) this.ownerDocument.focused = null; this.parentNode.childNodes = this.parentNode.childNodes.filter(n => n !== this); this.parentNode = null; }
  replaceChildren(...nodes) { for (const n of [...this.childNodes]) n.remove(); this.append(...nodes); }
  get textContent() { return this.childNodes.map(n => n.textContent).join(''); }
  set textContent(v) { this.replaceChildren(); if (v !== '') this.append(this.ownerDocument.createTextNode(String(v))); }
  attachShadow() { this.shadowRoot = new Element(this.ownerDocument, '#shadow'); this.shadowRoot.host = this; return this.shadowRoot; }

  /** `selector`: parts of #id, .class, tag, [attribute], [attribute="value"], [attribute^="start"] and :not(…), with spaces and commas. */
  matches(selector) {
    return selector.split(',').some(one => {
      const parts = one.trim().match(/(\[[^\]]*\]|[^\s[])+/g), own = parts.pop();
      const fits = (el, part) => part.match(/:not\([^)]+\)|\*|[#.]?[\w-]+|\[[^\]]+\]/g).every(p => {
        if (p[0] === ':') return !fits(el, p.slice(5, -1));
        if (p[0] === '#') return el.id === p.slice(1);
        if (p[0] === '.') return el.classList.contains(p.slice(1));
        if (p[0] === '[') { const [, name, , isStart, value] = /^\[([\w-]+)((\^?)="([^"]*)")?\]$/.exec(p); return value === undefined ? el.hasAttribute(name) : isStart ? (el.getAttribute(name) || '').startsWith(value) : el.getAttribute(name) === value; }
        return p === '*' || el.tagName === p.toUpperCase();
      });
      if (!fits(this, own)) return false;
      let el = this.parentElement;
      for (const part of parts.reverse()) { while (el && !fits(el, part)) el = el.parentElement; if (!el) return false; el = el.parentElement; }
      return true;
    });
  }
  closest(selector) { for (let el = this; el; el = el.parentElement) if (el.matches(selector)) return el; return null; }
  querySelectorAll(selector) { return this.children.flatMap(c => [...(c.matches(selector) ? [c] : []), ...c.querySelectorAll(selector)]); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }

  addEventListener(type, fn, capture = false) { this.listeners.push({ type, fn, capture: !!(capture && capture.capture !== undefined ? capture.capture : capture) }); }
  removeEventListener(type, fn) { this.listeners = this.listeners.filter(l => l.type !== type || l.fn !== fn); }
  /** Sends an event through capture and bubbling, across shadow roots. @returns {object} the event */
  dispatch(type, init = {}) {
    const path = [];
    for (let n = this; n; n = n.parentNode || n.host) path.push(n);
    let isStopped = false;
    const event = { type, target: this, button: 0, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() { isStopped = true; }, composedPath: () => path, ...init };
    const run = (el, capture) => { if (!isStopped) for (const l of [...el.listeners]) if (l.type === type && l.capture === capture) l.fn.call(el, event); };
    for (const el of [...path].reverse()) run(el, true);
    for (const el of path) run(el, false);
    return event;
  }
  // Text boxes: setting the text puts the caret at its end, and taking the box out of the page loses the focus.
  get value() { return this.text ?? ''; }
  set value(v) { this.text = String(v); this.setSelectionRange(this.text.length, this.text.length); }
  setSelectionRange(start, end) { const most = this.value.length; this.selectionStart = Math.min(start, most); this.selectionEnd = Math.min(end, most); }
  focus() { if (!this.isConnected || this.ownerDocument.focused === this) return; this.ownerDocument.focused = this; this.dispatch('focusin'); }
  get activeElement() { const { focused } = this.ownerDocument; return focused && this.contains(focused) ? focused : null; }

  dispatchEvent(event) { return !this.dispatch(event.type, event).defaultPrevented; }
  click() { if (!this.disabled) this.dispatch('click'); }

  get isShown() { for (let n = this; n; n = n.parentNode || n.host) if (n.hidden || (n.classList.contains('tab-pane') && !n.classList.contains('active'))) return false; return true; }
  get offsetHeight() { return !this.isShown ? 0 : this.height ?? this.ownerDocument.heightOf(this) ?? (this.children.length ? this.children.reduce((sum, c) => sum + c.offsetHeight, 0) : 20); }
  get offsetWidth() { if (!this.isShown) return 0; for (let n = this; n; n = n.parentNode || n.host) if (n.width !== null) return n.width; return 500; }
  get clientHeight() { return this.offsetHeight; }
  getBoundingClientRect() { return { left: 0, top: 0, width: 0, height: 0, ...this.rect }; }
  get offsetTop() {
    let top = 0;
    for (const c of this.parentNode.children) { if (c === this) break; top += c.offsetHeight; }
    return top + (this.parentNode.parentNode && !this.ownerDocument.isPositioned(this.parentNode) ? this.parentNode.offsetTop : 0);
  }
}

function fakeDom() {
  const observers = { resize: [], intersection: [] };
  class ResizeObserver { constructor(fn) { this.fn = fn; observers.resize.push(this); } observe() {} disconnect() {} }
  class IntersectionObserver {
    constructor(fn) { this.fn = fn; this.targets = new Set(); observers.intersection.push(this); }
    observe(el) { this.targets.add(el); }
    unobserve(el) { this.targets.delete(el); }
    disconnect() { this.targets.clear(); }
  }
  const stored = new Map();
  let timers = [], timerCount = 0;
  const doc = {
    focused: null,
    createElement: tag => new Element(doc, tag),
    createElementNS: (ns, tag) => new Element(doc, tag),
    createTextNode: text => ({ textContent: String(text), parentNode: null, remove() { if (this.parentNode) { this.parentNode.childNodes = this.parentNode.childNodes.filter(n => n !== this); this.parentNode = null; } } }),
    querySelector: s => doc.documentElement.querySelector(s),
    querySelectorAll: s => doc.documentElement.querySelectorAll(s),
    getElementById: id => doc.documentElement.querySelector(`#${id}`),
    addEventListener: (...args) => doc.documentElement.addEventListener(...args),
    removeEventListener: (...args) => doc.documentElement.removeEventListener(...args),
    defaultView: {
      ResizeObserver, IntersectionObserver, Event: class { constructor(type, init) { Object.assign(this, { type }, init); } }, setTimeout: (fn, ms = 0) => { timers.push({ id: ++timerCount, fn, ms }); return timerCount; }, clearTimeout: id => { timers = timers.filter(t => t.id !== id); },
      localStorage: { getItem: k => (stored.has(k) ? stored.get(k) : null), setItem: (k, v) => stored.set(k, String(v)), removeItem: k => stored.delete(k) },
    },
  };
  doc.documentElement = new Element(doc, 'html');
  doc.body = new Element(doc, 'body');
  doc.head = new Element(doc, 'head');
  doc.documentElement.append(doc.head, doc.body);
  // For tests only:
  doc.heightOf = () => null;
  doc.isPositioned = () => true; // whether an element is what its children's offsetTop counts from
  doc.resized = () => observers.resize.forEach(o => o.fn([], o));
  /** Scrolls elements into view, as far as an IntersectionObserver is concerned. */
  doc.appear = test => { for (const o of observers.intersection) { const seen = [...o.targets].filter(test); if (seen.length) o.fn(seen.map(target => ({ target, isIntersecting: true })), o); } };
  /** Scrolls elements out of view. */
  doc.disappear = test => { for (const o of observers.intersection) { const gone = [...o.targets].filter(test); if (gone.length) o.fn(gone.map(target => ({ target, isIntersecting: false })), o); } };
  doc.runTimers = () => { while (timers.length) timers.shift().fn(); };
  doc.waits = () => timers.map(t => t.ms);
  return doc;
}

module.exports = { fakeDom };
