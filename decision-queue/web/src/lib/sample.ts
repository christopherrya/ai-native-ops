// A made-up queue for showing the app to people. It lives only in the page:
// nothing here is read from or written to the server, so the real decisions
// stay exactly as they are and come back when the sample view is closed.
import type { Item, LogRow, State } from './types';

export const SAMPLE_PREFIX = 'sample-';
export const isSample = (id: string) => id.startsWith(SAMPLE_PREFIX);

const mins = (now: number, n: number) => new Date(now - n * 60_000).toISOString();
const hours = (now: number, n: number) => new Date(now + n * 3_600_000).toISOString();

function item(now: number, n: number, x: Partial<Item> & Pick<Item, 'title' | 'question' | 'options' | 'area' | 'risk'>, worker: string, age: number): Item {
  return {
    id: SAMPLE_PREFIX + n,
    created: mins(now, age),
    worker: { name: worker },
    evidence: { files: [], links: [], images: [] },
    urgency: 'today',
    item_hash: 'sample',
    mode: x.risk === 'outward' ? 'sealed' : 'queue',
    blocks: 0,
    ...x,
  };
}

export function sampleState(now = Date.now()): State {
  const open: Item[] = [
    item(now, 1, {
      title: 'Publish the pricing page?',
      question: 'The new pricing page is reviewed and the prices match billing. Should I publish it now?',
      area: 'Website',
      risk: 'outward',
      kind: 'tool',
      urgency: 'now',
      due: hours(now, 3),
      target: 'Website CMS, page /pricing',
      cost: 'No spend. Replaces the live page.',
      undo: 'Restore the previous version from the CMS history. About 2 minutes.',
      options: [
        { label: 'Publish now', detail: 'Live in about a minute.' },
        { label: 'Publish Monday at 9 AM', detail: 'Scheduled in the CMS. Nothing changes before then.' },
        { label: 'Hold', detail: 'Nothing is published. The draft waits.' },
      ],
      recommended: 1,
      evidence: { text: 'Copy approved in the review doc. All 14 links checked. The three plan prices match the billing system.', files: [], links: [], images: [] },
      blocks: 2,
      goal: 'sample-goal-1',
    }, 'Pricing page', 12),
    item(now, 2, {
      title: 'Spend $120 on extra test runners?',
      question: 'The test suite queues for 40 minutes at peak. Should I buy a month of four extra runners?',
      area: 'Engineering',
      risk: 'outward',
      kind: 'spend',
      mode: 'attach',
      target: 'CI provider, billing',
      cost: '$120 for one month.',
      undo: 'Cancel before the next billing date. No refund for the current month.',
      options: [
        { label: 'Buy the runners', detail: 'Queue time drops to about 5 minutes.' },
        { label: 'Skip it', detail: 'Builds keep waiting at peak.' },
      ],
      recommended: 1,
      blocks: 1,
      goal: 'sample-goal-1',
    }, 'Build speed', 34),
    item(now, 3, {
      title: 'Post the release note in the team channel',
      question: 'Here is the note for the team channel. You send it, so change anything that doesn\'t sound like you.',
      area: 'Docs',
      risk: 'outward',
      kind: 'chat-draft',
      target: '#releases',
      cost: 'None',
      undo: 'Delete the message.',
      text: 'Version 2.4 is out. Exports are twice as fast, and the onboarding guide has a new first step. Notes are in the changelog. Tell me if anything looks off.',
      options: [
        { label: 'I sent it' },
        { label: 'Dropped' },
      ],
      recommended: 1,
    }, 'Release notes', 51),
    item(now, 4, {
      title: 'Which example goes first in the onboarding guide?',
      question: 'The guide opens with one worked example. Which one should it be?',
      area: 'Docs',
      risk: 'reversible',
      urgency: 'week',
      options: [
        { label: 'Import a CSV', detail: 'What most new users do first.' },
        { label: 'Connect the API', detail: 'Shows more of the product. Harder first step.' },
        { label: 'Invite a teammate', detail: 'Short, but teaches the least.' },
      ],
      recommended: 1,
      evidence: { text: 'In last month\'s signups, 61% imported a CSV in their first session and 22% connected the API.', files: [], links: [], images: [] },
      blocks: 1,
      goal: 'sample-goal-2',
    }, 'Onboarding guide', 95),
    item(now, 5, {
      title: 'Merge the onboarding PR?',
      question: 'The PR fixes the empty state on the first screen. Tests and the preview build pass. Merge it?',
      area: 'Engineering',
      risk: 'reversible',
      options: [
        { label: 'Merge it', detail: 'Deploys about 5 minutes later.' },
        { label: 'Wait, I want to read it first' },
      ],
      recommended: 1,
      history: { label: 'Merge it', times: 6, of: 7, choice: 1 },
    }, 'Onboarding fix', 140),
    item(now, 6, {
      title: 'Check the weekly numbers before the review',
      question: 'The weekly metrics page is updated. Does anything on it look wrong to you?',
      area: 'Ops',
      risk: 'read-only',
      urgency: 'week',
      due: hours(now, 46),
      options: [
        { label: 'Looks right' },
        { label: 'Something is off', detail: 'Add a note and I\'ll fix it.' },
      ],
      evidence: { text: 'Signups: 1,204. Activated: 318. Support tickets: 14. Churned accounts: 3.', files: [], links: [], images: [] },
    }, 'Weekly metrics', 220),
  ];

  const row = (n: number, title: string, area: string, worker: string, label: string, risk: string, ago: number, kind?: string): LogRow => ({
    id: SAMPLE_PREFIX + 'done-' + n,
    title, area, worker: { name: worker }, risk, kind,
    choice: 1, choice_label: label, notes: '', edited: false, correction: [],
    created: mins(now, ago + 18), answered_at: mins(now, ago), picked_up_at: mins(now, ago - 1), verified: true,
  });
  const log: LogRow[] = [
    row(1, 'Update the support macro for refunds', 'Ops', 'Support macros', 'Update it', 'outward', 65, 'tool'),
    row(2, 'Turn on the new signup flow for 10% of visitors', 'Website', 'Signup test', 'Turn it on', 'outward', 190, 'launch'),
    row(3, 'Keep the old export format for one more release', 'Engineering', 'Export rewrite', 'Keep it', 'reversible', 260),
    row(4, 'Close four finished agent sessions', 'General', 'orchestrator', 'Close them', 'reversible', 410),
  ];

  return {
    now: new Date(now).toISOString(),
    open,
    log,
    stats: [{ week: 'this week', answers: 23, corrections: 1 }],
    week: 'this week',
    blocked: [],
    progress: {
      state: 'ok',
      updated_at: mins(now, 25),
      objectives_at: mins(now, 25),
      day: { pct: 70, headline: 'Today is about 70% done. The pricing page is the one thing still waiting on you.' },
      goals: [
        { id: 'sample-goal-1', title: 'Pricing page live', pct: 65, note: 'Reviewed and checked. Waiting on your yes to publish.', items: [SAMPLE_PREFIX + 1, SAMPLE_PREFIX + 2] },
        { id: 'sample-goal-2', title: 'Onboarding guide shipped', pct: 85, note: 'Drafted. One open question on the first example.', items: [SAMPLE_PREFIX + 4] },
        { id: 'sample-goal-3', title: 'Merge the open fixes', pct: 100, note: 'All merged and deployed.' },
      ],
      objectives: [
        { n: 1, name: 'Launch the self-serve plan', pct: 42 },
        { n: 2, name: 'Cut support tickets by a third', pct: 71 },
      ],
    },
    trust: { enrolled: true, pinned: true, fingerprint: 'sample' },
    approval_window_hours: 24,
    build: null,
  };
}

// What signing does in the sample view: the picked cards leave the queue and
// show up as answered. No signature, no server call, nothing saved.
export function sampleSign(s: State, picks: { id: string; choice: number; notes: string }[], now = Date.now()): State {
  const done: LogRow[] = [];
  for (const p of picks) {
    const i = s.open.find((x) => x.id === p.id);
    if (!i) continue;
    done.push({
      id: i.id, title: i.title, area: i.area, worker: i.worker, risk: i.risk, kind: i.kind,
      choice: p.choice, choice_label: i.options[p.choice - 1]?.label || '', notes: p.notes, edited: false, correction: [],
      created: i.created, answered_at: new Date(now).toISOString(), picked_up_at: null, verified: true,
    });
  }
  const ids = new Set(done.map((d) => d.id));
  return { ...s, now: new Date(now).toISOString(), open: s.open.filter((i) => !ids.has(i.id)), log: [...done, ...s.log] };
}
