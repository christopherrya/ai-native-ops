// Pure helpers for the faster workflows: taking
// recommendations, grouping, snoozing, which bars a card holds up, and the
// day timeline. No React here, so each one is tested on its own.
import type { Item, LogRow, Progress } from './types';
import { answerable } from './queue';

// ---- Taking the recommendation -------------------------------------------

// The pick `a` would make on this card: the recommendation, if it can be answered.
export function recommended(i: Item | undefined): number | null {
  if (!i || !answerable(i) || !i.recommended) return null;
  return i.recommended >= 1 && i.recommended <= i.options.length ? i.recommended : null;
}

// The pick `u` would make: what you chose the last times this was asked.
export function usual(i: Item | undefined): number | null {
  if (!i || !answerable(i) || !i.history || i.history.choice === null || i.history.times < 2) return null;
  return i.history.choice;
}

// After a pick on card `cur`, where to go: the next card still unpicked, or
// null when everything answerable is picked (time to review).
export function nextUnpicked(list: Item[], cur: number, picks: Map<string, number>): number | null {
  for (let step = 1; step <= list.length; step++) {
    const n = (cur + step) % list.length;
    if (n !== cur && answerable(list[n]) && !picks.has(list[n].id)) return n;
  }
  return null;
}

// Shift+A: the recommendation on every answerable card not already picked.
export function takeAll(list: Item[], picks: Map<string, number>): Map<string, number> {
  const next = new Map(picks);
  for (const i of list) {
    const r = recommended(i);
    if (r && !next.has(i.id)) next.set(i.id, r);
  }
  return next;
}

// ---- Grouping ------------------------------------------------------------

export type GroupMode = 'none' | 'worker' | 'area';
export const GROUP_MODES: GroupMode[] = ['none', 'worker', 'area'];
export const nextGroup = (m: GroupMode): GroupMode => GROUP_MODES[(GROUP_MODES.indexOf(m) + 1) % GROUP_MODES.length];

export interface Group { key: string; label: string; items: Item[] }

// Keeps the queue's rank: groups come in the order of their best-ranked card,
// and cards keep their order inside a group.
export function groupItems(list: Item[], mode: GroupMode): Group[] {
  if (mode === 'none') return [{ key: 'all', label: '', items: list }];
  const by = new Map<string, Group>();
  for (const i of list) {
    const label = mode === 'worker' ? i.worker.name : i.area;
    const key = mode === 'worker' ? i.worker.job || i.worker.name : i.area;
    if (!by.has(key)) by.set(key, { key, label, items: [] });
    by.get(key)!.items.push(i);
  }
  return [...by.values()];
}

// ---- Snooze --------------------------------------------------------------

export type SnoozeKind = 'hour' | 'tomorrow' | 'progress';
export interface Snooze { until?: string; progressAt?: string | null }

export function makeSnooze(kind: SnoozeKind, now: Date, progressAt?: string | null): Snooze {
  if (kind === 'hour') return { until: new Date(now.getTime() + 3600000).toISOString() };
  if (kind === 'tomorrow') {
    const t = new Date(now);
    t.setDate(t.getDate() + 1);
    t.setHours(9, 0, 0, 0);
    return { until: t.toISOString() };
  }
  return { progressAt: progressAt || null };
}

// Still hidden? A time snooze ends at its time; a progress snooze ends as soon
// as progress.json is written again.
export function snoozed(s: Snooze | undefined, now: Date, progressAt?: string | null): boolean {
  if (!s) return false;
  if (s.until) return now.getTime() < Date.parse(s.until);
  return (s.progressAt || null) === (progressAt || null);
}

export function snoozeLabel(s: Snooze): string {
  if (!s.until) return 'until progress changes';
  const d = new Date(s.until);
  return 'until ' + d.toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
}

// ---- Which bars a card holds up -------------------------------------------

export function barsFor(progress: Progress | undefined): Map<string, { label: string; pct: number }[]> {
  const out = new Map<string, { label: string; pct: number }[]>();
  if (!progress || progress.state !== 'ok') return out;
  const add = (ids: string[] | undefined, label: string, pct: number) => {
    for (const id of ids || []) {
      if (!out.has(id)) out.set(id, []);
      out.get(id)!.push({ label, pct: Math.round(pct) });
    }
  };
  for (const g of progress.goals || []) add(g.items, g.title, g.pct);
  for (const o of progress.objectives || []) add(o.items, `Objective ${o.n} · ${o.name}`, o.pct);
  return out;
}

// ---- The day timeline -----------------------------------------------------

export interface Span { id: string; title: string; worker: string; start: number; end: number | null; pickedUp: number | null }
export interface Day { from: number; to: number; spans: Span[]; answered: number; open: number; avgWaitMin: number | null; longestOpenMin: number | null }

const startOfDay = (now: Date) => { const d = new Date(now); d.setHours(0, 0, 0, 0); return d.getTime(); };

// Everything asked or answered today. A span runs from when the worker asked
// to when you answered (or now, while it's open).
export function dayTimeline(open: Item[], log: LogRow[], now: Date): Day {
  const midnight = startOfDay(now);
  const t = now.getTime();
  const spans: Span[] = [];
  for (const r of log) {
    const end = Date.parse(r.answered_at);
    if (end < midnight) continue;
    const start = r.created ? Date.parse(r.created) : end;
    spans.push({ id: r.id, title: r.title, worker: r.worker.name, start, end, pickedUp: r.picked_up_at ? Date.parse(r.picked_up_at) : null });
  }
  for (const i of open) {
    const start = Date.parse(i.created);
    spans.push({ id: i.id, title: i.title, worker: i.worker.name, start, end: null, pickedUp: null });
  }
  spans.sort((a, b) => a.start - b.start);
  const answered = spans.filter((s) => s.end !== null);
  const waits = answered.map((s) => (s.end! - s.start) / 60000);
  const openSpans = spans.filter((s) => s.end === null);
  const first = spans.length ? Math.min(...spans.map((s) => s.start)) : t;
  return {
    from: Math.max(midnight, Math.min(first, t - 3600000)),
    to: t,
    spans,
    answered: answered.length,
    open: openSpans.length,
    avgWaitMin: waits.length ? Math.round(waits.reduce((a, b) => a + b, 0) / waits.length) : null,
    longestOpenMin: openSpans.length ? Math.round(Math.max(...openSpans.map((s) => t - s.start)) / 60000) : null,
  };
}

export function minutes(m: number): string {
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

export function ago(at: number, now: number): string {
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  return `${Math.round(s / 3600)} h ago`;
}
