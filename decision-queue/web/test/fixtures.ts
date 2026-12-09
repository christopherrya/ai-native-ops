import type { Item, State } from '@/lib/types';

export function item(over: Partial<Item> = {}): Item {
  return {
    id: 'q-20261117-aaaaaa',
    created: '2026-11-17T10:00:00Z',
    worker: { name: 'worker-a', job: 'job1' },
    area: 'Engineering',
    title: 'Pick a sender',
    question: 'Which address sends the welcome email?',
    options: [{ label: 'Team address' }, { label: 'Founder address' }],
    recommended: 1,
    evidence: { text: 'Two sets are free.', files: [], links: [], images: [] },
    risk: 'reversible',
    urgency: 'today',
    item_hash: 'a'.repeat(64),
    mode: 'queue',
    blocks: 0,
    ...over,
  };
}

export function state(over: Partial<State> = {}): State {
  return {
    now: '2026-11-17T12:00:00Z',
    open: [
      item({ id: 'q-20261117-aaaaaa', title: 'Pick a sender', blocks: 2 }),
      item({ id: 'q-20261117-bbbbbb', title: 'Hold the list?', blocks: 0, options: [{ label: 'Hold' }, { label: 'Send' }, { label: 'Ask the team' }] }),
      item({ id: 'q-20261117-cccccc', title: 'Buy credits', risk: 'outward', kind: 'spend', mode: 'attach', target: 'Data provider', cost: '$40', undo: 'none', text: 'Buy 2,000 credits' }),
    ],
    log: [{
      id: 'q-20261116-dddddd', title: 'Old question', area: 'Setup', worker: { name: 'w' }, risk: 'read-only', choice: 1,
      choice_label: 'Yes', notes: '', edited: false, correction: [], answered_at: '2026-11-16T18:00:00Z', verified: true,
    }],
    stats: [{ week: '2026-W47', answers: 8, corrections: 3 }],
    week: '2026-W47',
    blocked: [],
    progress: {
      state: 'ok', updated_at: '2026-11-17T11:00:00Z', objectives_at: '2026-11-17T11:00:00Z', stale: false,
      day: { pct: 80, headline: 'Most of today is done', items: [] },
      goals: [{ id: 'g1', title: 'Release 2.4 ready', pct: 70, items: ['q-20261117-aaaaaa'] }],
      objectives: [{ n: 0, name: 'Engineering', pct: 40, items: ['q-20261117-aaaaaa'] }],
    },
    trust: { enrolled: true, pinned: true, fingerprint: 'c098-404a-b1eb-b834' },
    approval_window_hours: 24,
    ...over,
  };
}

export function mockFetch(s: State | (() => State) | Error) {
  const fn = async () => {
    if (s instanceof Error) throw s;
    const body = typeof s === 'function' ? s() : s;
    return { ok: true, status: 200, json: async () => body } as Response;
  };
  globalThis.fetch = fn as typeof fetch;
}
