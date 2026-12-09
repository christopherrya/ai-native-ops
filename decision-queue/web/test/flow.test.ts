import { describe, expect, it } from 'vitest';
import { ago, barsFor, dayTimeline, groupItems, makeSnooze, minutes, nextGroup, nextUnpicked, recommended, snoozed, takeAll, usual } from '@/lib/flow';
import { keyAction } from '@/lib/queue';
import { item, state } from './fixtures';

const a = item({ id: 'q-20261117-aaaaaa', worker: { name: 'A', job: 'ja' }, area: 'Engineering', recommended: 2 });
const b = item({ id: 'q-20261117-bbbbbb', worker: { name: 'B', job: 'jb' }, area: 'Support', recommended: 1, history: { label: 'Founder address', times: 3, of: 3, choice: 2 } });
const c = item({ id: 'q-20261117-cccccc', worker: { name: 'A', job: 'ja' }, area: 'Support', mode: 'attach', risk: 'outward', kind: 'spend' });
const d = item({ id: 'q-20261117-dddddd', worker: { name: 'C', job: 'jc' }, area: 'Engineering', recommended: undefined });

describe('taking the recommendation', () => {
  it('a takes the recommendation, only on cards you can answer', () => {
    expect(recommended(a)).toBe(2);
    expect(recommended(c)).toBeNull();
    expect(recommended(d)).toBeNull();
    expect(recommended(item({ recommended: 9 }))).toBeNull();
  });
  it('u takes what you picked before, once it has happened at least twice', () => {
    expect(usual(b)).toBe(2);
    expect(usual(a)).toBeNull();
    expect(usual(item({ history: { label: 'x', times: 1, of: 1, choice: 1 } }))).toBeNull();
    expect(usual(item({ history: { label: 'x', times: 3, of: 3, choice: null } }))).toBeNull();
  });
  it('after a pick, goes to the next unpicked card, wrapping, and says when all are picked', () => {
    const list = [a, b, c, d];
    expect(nextUnpicked(list, 0, new Map([[a.id, 2]]))).toBe(1);
    expect(nextUnpicked(list, 1, new Map([[a.id, 2], [b.id, 1]]))).toBe(3);
    expect(nextUnpicked(list, 3, new Map([[b.id, 1], [d.id, 1]]))).toBe(0);
    expect(nextUnpicked(list, 3, new Map([[a.id, 2], [b.id, 1], [d.id, 1]]))).toBeNull();
  });
  it('Shift+A takes every recommendation and keeps picks you already made', () => {
    const picks = takeAll([a, b, c, d], new Map([[b.id, 2]]));
    expect([...picks]).toEqual([[b.id, 2], [a.id, 2]]);
  });
  it('the keys map to the new actions', () => {
    const ctx = { list: [a], cur: 0, picks: new Map<string, number>() };
    expect(keyAction('a', false, ctx)).toEqual({ type: 'take' });
    expect(keyAction('A', true, ctx)).toEqual({ type: 'takeAll' });
    expect(keyAction('u', false, ctx)).toEqual({ type: 'usual' });
    expect(keyAction('z', false, ctx)).toEqual({ type: 'snooze' });
    expect(keyAction('f', false, ctx)).toEqual({ type: 'zen' });
    expect(keyAction('g', false, ctx)).toEqual({ type: 'group' });
  });
});

describe('grouping', () => {
  it('keeps rank: groups in the order of their best card, cards in order inside', () => {
    const list = [a, b, c, d];
    expect(groupItems(list, 'none')).toEqual([{ key: 'all', label: '', items: list }]);
    expect(groupItems(list, 'worker').map((g) => [g.label, g.items.map((i) => i.id)])).toEqual([['A', [a.id, c.id]], ['B', [b.id]], ['C', [d.id]]]);
    expect(groupItems(list, 'area').map((g) => [g.label, g.items.length])).toEqual([['Engineering', 2], ['Support', 2]]);
    expect([nextGroup('none'), nextGroup('worker'), nextGroup('area')]).toEqual(['worker', 'area', 'none']);
  });
});

describe('snooze', () => {
  const now = new Date(2026, 10, 17, 15, 0);
  it('an hour, tomorrow at 9, or until progress.json is written again', () => {
    const hour = makeSnooze('hour', now);
    expect(snoozed(hour, new Date(2026, 10, 17, 15, 59), null)).toBe(true);
    expect(snoozed(hour, new Date(2026, 10, 17, 16, 1), null)).toBe(false);
    const tomorrow = makeSnooze('tomorrow', now);
    expect(new Date(tomorrow.until!).getDate()).toBe(18);
    expect(new Date(tomorrow.until!).getHours()).toBe(9);
    const prog = makeSnooze('progress', now, '2026-11-17T11:00:00Z');
    expect(snoozed(prog, now, '2026-11-17T11:00:00Z')).toBe(true);
    expect(snoozed(prog, now, '2026-11-17T14:00:00Z')).toBe(false);
    expect(snoozed(undefined, now, null)).toBe(false);
  });
});

describe('what a card holds up', () => {
  it('lists each goal and objective an item sits under', () => {
    const m = barsFor(state().progress);
    expect(m.get('q-20261117-aaaaaa')).toEqual([{ label: 'Release 2.4 ready', pct: 70 }, { label: 'Objective 0 · Engineering', pct: 40 }]);
    expect(m.get('q-20261117-bbbbbb')).toBeUndefined();
    expect(barsFor({ state: 'missing' }).size).toBe(0);
  });
});

describe('the day timeline', () => {
  it('spans from asked to answered, open ones run to now, with wait times', () => {
    const now = new Date(2026, 10, 17, 16, 0);
    const at = (h: number, m = 0) => new Date(2026, 10, 17, h, m).toISOString();
    const log = [
      { ...state().log[0], id: 'x1', created: at(9), answered_at: at(9, 30), picked_up_at: at(9, 31) },
      { ...state().log[0], id: 'x2', created: at(10), answered_at: at(11) },
      { ...state().log[0], id: 'old', created: '2026-11-15T10:00:00Z', answered_at: '2026-11-15T11:00:00Z' },
    ];
    const open = [item({ id: 'o1', created: at(14) })];
    const d = dayTimeline(open, log, now);
    expect(d.spans.map((s) => s.id)).toEqual(['x1', 'x2', 'o1']);
    expect(d.answered).toBe(2);
    expect(d.open).toBe(1);
    expect(d.avgWaitMin).toBe(45);
    expect(d.longestOpenMin).toBe(120);
    expect(d.spans[0].pickedUp).toBe(Date.parse(at(9, 31)));
    expect(d.spans[2].end).toBeNull();
  });
  it('says durations plainly', () => {
    expect([minutes(5), minutes(60), minutes(130)]).toEqual(['5 min', '1 h', '2 h 10 min']);
    expect([ago(0, 4000), ago(0, 300000), ago(0, 7200000)]).toEqual(['4s ago', '5 min ago', '2 h ago']);
  });
});
