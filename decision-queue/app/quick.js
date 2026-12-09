'use strict';
// Answering without opening the window: the top decisions in
// the menu-bar item, and option buttons on urgent notifications. Both sign
// through the same app key with a fresh Touch ID; nothing here signs by
// itself. No Electron imports, so tests run it under Node.

const answerable = (i) => i && (i.mode === 'queue' || i.mode === 'sealed' || i.mode === 'touchid');
const short = (s, n = 60) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

// The first `n` open decisions you can answer from the menu bar, in queue
// order. Sealed items show exact text, so they need the window.
function topAnswerable(state, n = 3) {
  return ((state && state.open) || []).filter((i) => answerable(i) && i.mode === 'queue' && i.options && i.options.length).slice(0, n);
}

// One pick, in the shape /api/prepare takes.
const pickFor = (item, choice) => ({ id: item.id, choice, item_hash: item.item_hash, notes: '' });

// Menu-bar entries: one submenu per decision, one entry per option.
function trayItems(state, n = 3) {
  return topAnswerable(state, n).map((i) => ({
    id: i.id,
    label: short(i.title),
    options: i.options.map((o, k) => ({
      choice: k + 1,
      label: short(`${k + 1}. ${o.label || o}`, 70) + (i.recommended === k + 1 ? '  (recommended)' : ''),
    })),
  }));
}

// Option buttons for an urgent notification. macOS shows the first button
// and puts the rest under it. Up to 4.
function notificationActions(item) {
  if (!answerable(item) || item.mode !== 'queue' || !item.options || !item.options.length) return [];
  return item.options.slice(0, 4).map((o) => ({ type: 'button', text: short(o.label || o, 30) }));
}

// The system-wide shortcut that brings the queue forward.
const GLOBAL_SHORTCUT = 'Control+Alt+D';

module.exports = { topAnswerable, pickFor, trayItems, notificationActions, GLOBAL_SHORTCUT };
