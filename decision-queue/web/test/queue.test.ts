import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { buildPicks, cellsOn, fromB64u, keyAction, order, riskLabel, signHash, signUrl, type Job } from '@/lib/queue';
import { item } from './fixtures';

const a = item({ id: 'q-20261117-aaaaaa' });
const b = item({ id: 'q-20261117-bbbbbb' });
const c = item({ id: 'q-20261117-cccccc', mode: 'attach', risk: 'outward', kind: 'spend' });

describe('order', () => {
  it('keeps server order and moves skipped items to the end', () => {
    expect(order([a, b, c], []).map((i) => i.id)).toEqual([a.id, b.id, c.id]);
    expect(order([a, b, c], [a.id]).map((i) => i.id)).toEqual([b.id, c.id, a.id]);
    expect(order([b, c], [a.id]).map((i) => i.id)).toEqual([b.id, c.id]);
  });
});

describe('keyAction: the same keys as the old page', () => {
  const list = [a, b, c];
  const none = new Map<string, number>();
  it('moves with j and k inside the list', () => {
    expect(keyAction('j', false, { list, cur: 0, picks: none })).toEqual({ type: 'move', to: 1 });
    expect(keyAction('j', false, { list, cur: 2, picks: none })).toEqual({ type: 'move', to: 2 });
    expect(keyAction('k', false, { list, cur: 0, picks: none })).toEqual({ type: 'move', to: 0 });
  });
  it('picks with 1 to 4', () => {
    for (const k of ['1', '2', '3', '4']) expect(keyAction(k, false, { list, cur: 0, picks: none })).toEqual({ type: 'pick', n: Number(k) });
    expect(keyAction('5', false, { list, cur: 0, picks: none })).toEqual({ type: 'none' });
  });
  it('enter opens the review as soon as anything is picked, from any card', () => {
    expect(keyAction('Enter', false, { list, cur: 0, picks: none })).toEqual({ type: 'none' });
    expect(keyAction('Enter', false, { list, cur: 0, picks: new Map([[a.id, 1]]) })).toEqual({ type: 'review' });
    expect(keyAction('Enter', false, { list, cur: 1, picks: new Map([[a.id, 1]]) })).toEqual({ type: 'review' });
    expect(keyAction('Enter', false, { list, cur: 1, picks: new Map([[a.id, 1], [b.id, 2]]) })).toEqual({ type: 'review' });
  });
  it('shift+enter opens the review when something is picked', () => {
    expect(keyAction('Enter', true, { list, cur: 0, picks: none })).toEqual({ type: 'none' });
    expect(keyAction('Enter', true, { list, cur: 0, picks: new Map([[a.id, 1]]) })).toEqual({ type: 'review' });
  });
  it('s skips, v toggles evidence, n and e focus the boxes', () => {
    const ctx = { list, cur: 0, picks: none };
    expect(keyAction('s', false, ctx)).toEqual({ type: 'skip' });
    expect(keyAction('v', false, ctx)).toEqual({ type: 'evidence' });
    expect(keyAction('n', false, ctx)).toEqual({ type: 'focus', field: 'notes' });
    expect(keyAction('e', false, ctx)).toEqual({ type: 'focus', field: 'text' });
    expect(keyAction('x', false, ctx)).toEqual({ type: 'none' });
  });
});

describe('signing hand-off', () => {
  it('round-trips through the fragment the plain signing page reads', () => {
    const job: Job = { v: 1, action: 'sign', picks: [{ id: a.id, choice: 2, item_hash: a.item_hash, notes: 'Ünïcode — ok', edited_text: 'new text' }], back: 'app' };
    const hash = signHash(job);
    // The same pattern public/sign.js uses.
    const signJs = fs.readFileSync(path.resolve(__dirname, '../public/sign.js'), 'utf8');
    expect(signJs).toContain('/^#job=([A-Za-z0-9_-]+)$/');
    const m = /^#job=([A-Za-z0-9_-]+)$/.exec(hash);
    expect(m).not.toBeNull();
    expect(JSON.parse(fromB64u(m![1]))).toEqual(job);
    expect(signUrl(job)).toBe('/sign.html' + hash);
  });

  it('builds picks with trimmed notes and only changed text', () => {
    const withText = item({ id: 'q-20261117-eeeeee', text: 'draft' });
    const picks = buildPicks([a, withText], new Map([[a.id, 1], [withText.id, 2], ['q-gone', 1]]), new Map([[a.id, '  note  ']]), new Map([[a.id, 'x'], [withText.id, 'draft']]));
    expect(picks).toEqual([
      { id: a.id, choice: 1, item_hash: a.item_hash, notes: 'note', edited_text: 'x' },
      { id: withText.id, choice: 2, item_hash: withText.item_hash, notes: '' },
    ]);
  });
});

describe('labels', () => {
  it('20 cells, one per 5%', () => {
    expect([0, 2, 3, 50, 99, 100, 140, -5].map(cellsOn)).toEqual([0, 0, 1, 10, 20, 20, 20, 0]);
  });
  it('names the risk', () => {
    expect(riskLabel({ risk: 'read-only' })).toBe('Read only');
    expect(riskLabel({ risk: 'outward', kind: 'spend' })).toBe('Outward: Spend');
    expect(riskLabel({ risk: 'outward', kind: 'odd' })).toBe('Outward: odd');
  });
});
