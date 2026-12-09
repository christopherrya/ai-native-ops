'use strict';
// Polls the queue server for the menu-bar count and urgent notifications.
// No Electron imports, so it runs under plain Node in tests.

const urgencyOf = (i) => (i.rank && i.rank.urgency) || i.urgency;

// Compare two polls. The first poll sets the baseline and notifies nothing,
// so opening the app doesn't replay old items.
function diff(prevIds, open) {
  const ids = new Set(open.map((i) => i.id));
  const urgentNew = prevIds ? open.filter((i) => !prevIds.has(i.id) && urgencyOf(i) === 'now') : [];
  return { ids, count: open.length, urgentNew };
}

const trayTitle = (count, down) => (down ? '!' : count ? String(count) : '');
const dockBadge = (count) => (count ? String(count) : '');

function notification(item) {
  return { title: 'Decision needed now', subtitle: item.area, body: item.title, id: item.id };
}

// The day bar went up since the last poll. The first poll only sets the
// baseline.
function dayRise(prevPct, state) {
  const p = state && state.progress;
  const pct = p && p.state === 'ok' && p.day && Number.isFinite(p.day.pct) ? Math.round(p.day.pct) : null;
  if (pct === null) return { pct: prevPct, note: null };
  if (prevPct === null || prevPct === undefined || pct <= prevPct) return { pct, note: null };
  return { pct, note: { title: `Day is at ${pct}%`, body: `Up from ${prevPct}%.` + (p.day.headline ? ' ' + p.day.headline : '') } };
}

function createWatcher({ fetchState, onUpdate, onUrgent, onDown, onDayRise = () => {}, intervalMs = 5000, timers = { setInterval, clearInterval } }) {
  let prev = null;
  let prevDay = null;
  let timer = null;
  async function tick() {
    let state;
    try {
      state = await fetchState();
    } catch (e) {
      onDown(e);
      return;
    }
    const d = diff(prev, state.open || []);
    prev = d.ids;
    onUpdate(d.count, state);
    for (const i of d.urgentNew) onUrgent(notification(i));
    const rise = dayRise(prevDay, state);
    prevDay = rise.pct;
    if (rise.note) onDayRise(rise.note);
  }
  return {
    tick,
    start() { tick(); timer = timers.setInterval(tick, intervalMs); },
    stop() { if (timer) timers.clearInterval(timer); timer = null; },
  };
}

// GET /api/state with the Host header the server requires.
function httpFetchState(origin = 'http://localhost:4747', fetchImpl = globalThis.fetch) {
  return async () => {
    const res = await fetchImpl(origin + '/api/state', { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  };
}

module.exports = { urgencyOf, diff, dayRise, trayTitle, dockBadge, notification, createWatcher, httpFetchState };
