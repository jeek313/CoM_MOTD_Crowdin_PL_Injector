// Dragging things that stand next to each other (column headings, language buttons) into another order.
(function (root) {
  'use strict';
  const NS = (root.CoMPL = root.CoMPL || {});

  const STARTS_PX = 4; // less is a click

  /** @returns {string[]} the order with `id` moved before another one, or to the end for null */
  function moved(order, id, before) {
    if (id === before) return [...order];
    const rest = order.filter(x => x !== id);
    rest.splice(before === null ? rest.length : rest.indexOf(before), 0, id);
    return rest;
  }

  /** A saved order counts only if it has exactly what the usual one has. */
  function validOrder(saved, fallback) {
    return Array.isArray(saved) && saved.length === fallback.length && fallback.every(id => saved.includes(id)) ? [...saved] : [...fallback];
  }

  /**
   * While something is dragged it has `data-dragged`, and `data-drop="before"` or `"after"` marks where it would land.
   * @param {Document} doc
   * @param {object} deps
   * @param {() => {id: string, node: Element}[]} deps.items           in the order they are shown
   * @param {(id: string, before: string|null) => void} deps.onDrop    only called when the order changes
   */
  function create(doc, { items, onDrop }) {
    let drag = null; // {id, node, startX, isMoving, isOver, marked, before: undefined while it would stay where it is}

    function mark(node, side) {
      if (drag.marked) drag.marked.removeAttribute('data-drop');
      drag.marked = node;
      if (node) node.setAttribute('data-drop', side);
    }

    function placeAt(x) {
      const all = items(), at = all.findIndex(i => i.id === drag.id), last = all[all.length - 1];
      const next = all.find(({ node }) => { const { left, width } = node.getBoundingClientRect(); return left + width / 2 > x; });
      const before = next ? next.id : null, own = [drag.id, all[at + 1] ? all[at + 1].id : null];
      drag.before = own.includes(before) ? undefined : before;
      if (drag.before === undefined) mark(null); else mark(next ? next.node : last.node, next ? 'before' : 'after');
    }

    /** Leaves no trace on the page. A button that is still down is waited for, so that its click does nothing. */
    function cancel() {
      mark(null);
      drag.node.removeAttribute('data-dragged');
      drag.isOver = true;
    }

    function finish() {
      if (drag.isMoving && !drag.isOver) cancel();
      if (drag.isMoving) swallowClick();
      for (const [type, listener] of LISTENERS) doc.removeEventListener(type, listener, true);
      drag = null;
    }

    function swallowClick() {
      const swallow = e => { e.preventDefault(); e.stopPropagation(); };
      doc.addEventListener('click', swallow, true);
      doc.defaultView.setTimeout(() => doc.removeEventListener('click', swallow, true), 0);
    }

    const LISTENERS = [
      ['pointermove', e => {
        if (!e.buttons) { finish(); return; } // let go outside the window
        if (!drag.isMoving && Math.abs(e.clientX - drag.startX) >= STARTS_PX) { drag.isMoving = true; drag.node.setAttribute('data-dragged', ''); }
        if (drag.isMoving && !drag.isOver) placeAt(e.clientX);
      }],
      ['pointerup', () => {
        const { id, before, isOver } = drag;
        finish();
        if (!isOver && before !== undefined) onDrop(id, before);
      }],
      ['pointercancel', () => finish()],
      ['keydown', e => {
        if (e.key !== 'Escape' || !drag.isMoving || drag.isOver) return;
        e.preventDefault();
        e.stopPropagation(); // Crowdin has its own use for Esc
        cancel();
      }],
    ];

    return {
      attach(node, id) {
        node.addEventListener('pointerdown', e => {
          if (e.button !== 0 || drag) return;
          drag = { id, node, startX: e.clientX, isMoving: false, isOver: false, marked: null, before: undefined };
          for (const [type, listener] of LISTENERS) doc.addEventListener(type, listener, true);
        });
      },
    };
  }

  const api = { create, moved, validOrder };
  NS.columnDrag = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
