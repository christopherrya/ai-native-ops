'use strict';
// Progress panel data. Something you run (a script, an agent or you by hand)
// writes <home>/progress.json through `dq progress set`; the page reads it
// through /api/state. Nothing here calls another service: whatever writes the
// file copies the numbers in. Node built-ins only.
const fs = require('fs');
const path = require('path');

const { home } = require('./store');
const file = () => path.join(home(), 'progress.json');

// An item without a --goal or --objective tag lands under every goal and
// objective whose "areas" list in progress.json names its area. There is no
// built-in mapping: progress.json is the only place areas are tied to bars.

const STALE_HOURS = 12;
const MAX_GOALS = 12;
const MAX_OBJECTIVES = 12;

const str = (v, max = 300) => (v === undefined || v === null ? '' : String(v).trim().slice(0, max));
const slug = (s) => str(s, 120).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

function pct(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, Math.round(n * 10) / 10));
}

// 20 blocks, one per 5%.
function bar(p) {
  const full = Math.max(0, Math.min(20, Math.round(pct(p) / 5)));
  return '█'.repeat(full) + '░'.repeat(20 - full);
}

// "3", 3, "Objective 3", "obj-3" all mean objective 3.
function objectiveNumber(v) {
  if (v === undefined || v === null || v === '') return null;
  const m = String(v).match(/(\d+)/);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isInteger(n) && n >= 0 && n <= 99 ? n : null;
}

const areas = (v) => (Array.isArray(v) ? v.map((a) => str(a, 60)).filter(Boolean) : []);

// Check and clean what was written. Throws with a plain message.
function normalize(raw, { now = new Date() } = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('progress must be a JSON object');
  const out = { v: 1 };
  const at = Date.parse(raw.updated_at);
  out.updated_at = Number.isNaN(at) ? now.toISOString() : new Date(at).toISOString();
  const day = raw.day && typeof raw.day === 'object' ? raw.day : {};
  if (day.pct === undefined) throw new Error('day.pct is required');
  out.day = { pct: pct(day.pct), headline: str(day.headline, 400) };

  const seen = new Set();
  out.goals = (Array.isArray(raw.goals) ? raw.goals : []).slice(0, MAX_GOALS).map((g, n) => {
    if (!g || !str(g.title)) throw new Error('goal ' + (n + 1) + ' needs a title');
    let id = slug(g.id) || slug(g.title) || 'goal-' + (n + 1);
    while (seen.has(id)) id += '-' + (n + 1);
    seen.add(id);
    return { id, title: str(g.title, 200), pct: pct(g.pct), note: str(g.note, 300), areas: areas(g.areas) };
  });

  const nums = new Set();
  out.objectives = (Array.isArray(raw.objectives) ? raw.objectives : []).slice(0, MAX_OBJECTIVES).map((o, k) => {
    const n = objectiveNumber(o && (o.n ?? o.name));
    if (n === null) throw new Error('objective ' + (k + 1) + ' needs a number (n)');
    if (nums.has(n)) throw new Error('objective ' + n + ' is listed twice');
    nums.add(n);
    return {
      n, name: str(o.name, 200).replace(/^objective\s*\d+\s*[·:.-]?\s*/i, ''), pct: pct(o.pct),
      areas: areas(o.areas),
    };
  }).sort((a, b) => a.n - b.n);
  const oat = Date.parse(raw.objectives_at);
  out.objectives_at = Number.isNaN(oat) ? out.updated_at : new Date(oat).toISOString();
  out.source = str(raw.source, 120) || undefined;
  return out;
}

// Read the file. Never throws: the page must load even when the file is bad.
function read() {
  let text;
  try { text = fs.readFileSync(file(), 'utf8'); } catch (e) {
    if (e.code === 'ENOENT') return { state: 'missing' };
    return { state: 'error', error: 'could not read progress.json: ' + e.message };
  }
  try { return { state: 'ok', data: normalize(JSON.parse(text)) }; } catch (e) {
    return { state: 'error', error: 'progress.json: ' + e.message };
  }
}

function write(raw, { now = new Date() } = {}) {
  const data = normalize({ ...raw, updated_at: raw.updated_at || now.toISOString() }, { now });
  fs.mkdirSync(home(), { recursive: true });
  const tmp = file() + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n');
  fs.renameSync(tmp, file());
  return data;
}

// Which bars an open item blocks. A tagged item counts only where it is
// tagged; an untagged one counts wherever its area is listed.
function matches(item, bar, kind) {
  const goalTag = slug(item.goal);
  const objTag = objectiveNumber(item.objective);
  if (goalTag || objTag !== null) {
    return kind === 'goal' ? goalTag !== '' && goalTag === bar.id : objTag !== null && objTag === bar.n;
  }
  return bar.areas.includes(item.area);
}

// The panel the page draws: bars, and the open items under each.
function view(openItems, { now = Date.now() } = {}) {
  const r = read();
  const base = { state: r.state, error: r.error, file: file() };
  const blocks = {};
  for (const i of openItems) blocks[i.id] = 0;
  if (r.state !== 'ok') return { ...base, blocks };
  const d = r.data;
  const under = (b, kind) => openItems.filter((i) => matches(i, b, kind)).map((i) => {
    blocks[i.id] += 1;
    return i.id;
  });
  const goals = d.goals.map((g) => ({ ...g, bar: bar(g.pct), items: under(g, 'goal') }));
  const objectives = d.objectives.map((o) => ({ ...o, bar: bar(o.pct), items: under(o, 'objective') }));
  const age = (now - Date.parse(d.updated_at)) / 3600000;
  return {
    ...base, updated_at: d.updated_at, objectives_at: d.objectives_at, stale: age > STALE_HOURS,
    day: { ...d.day, bar: bar(d.day.pct) }, goals, objectives, blocks,
  };
}

// Plain text, for `dq progress` with no file.
function text(v) {
  if (v.state === 'missing') return 'No progress yet. Save one with: dq progress set <file> (it goes to ' + v.file + ')';
  if (v.state === 'error') return v.error;
  const pad = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s.padEnd(n));
  const lines = [`Day ${v.day.bar} ${v.day.pct}%` + (v.day.headline ? '  ' + v.day.headline : ''), ''];
  for (const g of v.goals) lines.push(`${pad(g.title, 56)} ${g.bar} ${g.pct}%` + (g.items.length ? `  (${g.items.length} open)` : ''));
  if (v.goals.length) lines.push('');
  for (const o of v.objectives) lines.push(`${pad('Objective ' + o.n + ' · ' + o.name, 56)} ${o.bar} ${o.pct}%` + (o.items.length ? `  (${o.items.length} open)` : ''));
  lines.push('', 'as of ' + v.updated_at + (v.stale ? ' (stale)' : ''));
  return lines.join('\n');
}

module.exports = { STALE_HOURS, file, pct, bar, objectiveNumber, slug, normalize, read, write, matches, view, text };
