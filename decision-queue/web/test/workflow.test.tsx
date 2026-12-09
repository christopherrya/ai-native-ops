import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from '@/App';
import { ProgressPanel } from '@/components/ProgressPanel';
import type { DqApp, State } from '@/lib/types';
import { mockFetch, state } from './fixtures';

const key = (k: string, extra: Partial<KeyboardEventInit> = {}) => act(() => { fireEvent.keyDown(document, { key: k, ...extra }); });
const cards = () => screen.getAllByRole('article');
const titles = () => cards().map((c) => c.getAttribute('aria-label'));
const currentTitle = () => cards().find((c) => c.getAttribute('aria-current') === 'true')?.getAttribute('aria-label');
const pressed = (card: HTMLElement) => within(card).getAllByRole('button', { pressed: true }).map((b) => b.textContent);

async function renderApp(s: State | (() => State) = state()) {
  mockFetch(s);
  render(<App pollMs={60000} />);
  await screen.findByRole('article', { name: 'Pick a sender' });
}

function nativeApp(signNative = vi.fn(async () => ({ ok: true, saved: ['q-20261117-aaaaaa'], skipped: [] }))) {
  const app = {
    isApp: true,
    signInBrowser: vi.fn(async () => ({ ok: true })), openExternal: vi.fn(async () => ({ ok: true })), restartServer: vi.fn(async () => ({ ok: true })),
    nativeStatus: vi.fn(async () => ({ ok: true, available: true, set_up: true, pinned: true, mismatch: false, fingerprint: 'ecf9-b8fb-3bba-d176' })),
    nativeSetup: vi.fn(), nativeTest: vi.fn(), signNative,
    onFocusItem: vi.fn(() => () => {}), onSigned: vi.fn(() => () => {}),
  } as unknown as DqApp;
  window.dqApp = app;
  return app;
}

describe('a and Shift+A', () => {
  it('a takes the recommendation and moves to the next unpicked card', async () => {
    await renderApp();
    key('a');
    expect(pressed(cards()[0])[0]).toMatch(/Team address/);
    expect(currentTitle()).toBe('Hold the list?');
  });

  it('a on the last unpicked card opens the review', async () => {
    await renderApp();
    key('a');
    key('a');
    expect(await screen.findByRole('dialog', { name: /Review 2 answers/ })).toBeInTheDocument();
  });

  it('Shift+A picks every recommendation and opens the review for one Touch ID', async () => {
    const app = nativeApp();
    await renderApp();
    await waitFor(() => expect(app.nativeStatus).toHaveBeenCalled());
    key('A', { shiftKey: true });
    const dialog = await screen.findByRole('dialog', { name: /Review 2 answers/ });
    fireEvent.click(within(dialog).getByRole('button', { name: /Sign with Touch ID/ }));
    await waitFor(() => expect(app.signNative).toHaveBeenCalledTimes(1));
    expect((app.signNative as ReturnType<typeof vi.fn>).mock.calls[0][0].map((p: { id: string; choice: number }) => [p.id, p.choice]))
      .toEqual([['q-20261117-aaaaaa', 1], ['q-20261117-bbbbbb', 1]]);
  });
});

describe('u: what you picked before', () => {
  it('shows the hint and u picks it', async () => {
    const s = state();
    s.open[0].history = { label: 'Founder address', times: 3, of: 4, choice: 2 };
    await renderApp(s);
    expect(within(cards()[0]).getByTestId('history')).toHaveTextContent('You picked Founder address the last 3 times this was asked.');
    key('u');
    expect(pressed(cards()[0])[0]).toMatch(/Founder address/);
  });
});

describe('snooze', () => {
  it('z then 1 hides the card for an hour, and it can be shown and woken', async () => {
    await renderApp();
    key('z');
    expect(screen.getByRole('menu', { name: 'Snooze' })).toBeInTheDocument();
    key('1');
    expect(titles()).toEqual(['Hold the list?', 'Buy credits']);
    const stored = JSON.parse(localStorage.getItem('dq-snooze')!);
    expect(Object.keys(stored)).toEqual(['q-20261117-aaaaaa']);
    fireEvent.click(screen.getByTestId('snoozed-toggle'));
    expect(titles()).toContain('Pick a sender');
    fireEvent.click(screen.getByRole('button', { name: 'Wake it' }));
    expect(JSON.parse(localStorage.getItem('dq-snooze')!)).toEqual({});
  });

  it('a progress snooze ends when progress.json is written again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      let s = state();
      mockFetch(() => s);
      render(<App pollMs={1000} />);
      await screen.findByRole('article', { name: 'Pick a sender' });
      key('z');
      key('3');
      expect(titles()).not.toContain('Pick a sender');
      await act(async () => { await vi.advanceTimersByTimeAsync(1100); });
      expect(titles()).not.toContain('Pick a sender');
      s = state({ progress: { ...state().progress, updated_at: '2026-11-17T15:00:00Z' } });
      await act(async () => { await vi.advanceTimersByTimeAsync(1100); });
      await waitFor(() => expect(titles()).toContain('Pick a sender'));
    } finally { vi.useRealTimers(); }
  });

  it('any other key closes the snooze menu', async () => {
    await renderApp();
    key('z');
    key('x');
    expect(screen.queryByRole('menu', { name: 'Snooze' })).toBeNull();
    expect(titles()).toContain('Pick a sender');
  });
});

describe('focus mode and grouping', () => {
  it('f shows one large card; j moves; f again shows all', async () => {
    await renderApp();
    key('f');
    expect(screen.getByTestId('focus-mode')).toHaveTextContent('Focus · 1 of 3');
    expect(cards()).toHaveLength(1);
    key('j');
    expect(titles()).toEqual(['Hold the list?']);
    key('f');
    expect(cards()).toHaveLength(3);
  });

  it('g cycles rank order, by worker, by area, and remembers it', async () => {
    const s = state();
    s.open[1] = { ...s.open[1], worker: { name: 'worker-b', job: 'job2' }, area: 'Support' };
    await renderApp(s);
    expect(screen.queryAllByTestId('group-label')).toHaveLength(0);
    key('g');
    expect(screen.getAllByTestId('group-label').map((g) => g.textContent)).toEqual(['worker-a · 2', 'worker-b · 1']);
    expect(titles()).toEqual(['Pick a sender', 'Buy credits', 'Hold the list?']);
    key('g');
    expect(screen.getAllByTestId('group-label').map((g) => g.textContent)).toEqual(['Engineering · 2', 'Support · 1']);
    expect(JSON.parse(localStorage.getItem('dq-group')!)).toBe('area');
    key('g');
    expect(screen.queryAllByTestId('group-label')).toHaveLength(0);
  });
});

describe('Cmd+K', () => {
  it('opens, filters, and jumps to a decision', async () => {
    await renderApp();
    key('k', { metaKey: true });
    const dialog = screen.getByRole('dialog', { name: 'Commands' });
    const input = within(dialog).getByLabelText('Search commands');
    fireEvent.change(input, { target: { value: 'hold list' } });
    const options = within(dialog).getAllByRole('option');
    expect(options).toHaveLength(1);
    expect(options[0]).toHaveTextContent('Hold the list?');
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(currentTitle()).toBe('Hold the list?'));
  });

  it('runs commands: group by worker', async () => {
    await renderApp();
    key('k', { ctrlKey: true });
    const dialog = screen.getByRole('dialog', { name: 'Commands' });
    fireEvent.change(within(dialog).getByLabelText('Search commands'), { target: { value: 'group by worker' } });
    fireEvent.keyDown(within(dialog).getByLabelText('Search commands'), { key: 'Enter' });
    expect(screen.getAllByTestId('group-label')[0]).toHaveTextContent('worker-a');
  });

  it('keys typed in the palette do not pick', async () => {
    await renderApp();
    key('k', { metaKey: true });
    key('1');
    key('a');
    expect(within(cards()[0]).queryAllByRole('button', { pressed: true })).toHaveLength(0);
  });
});

describe('holds up, just answered, all clear, timeline', () => {
  it('each card names the bars it holds up', async () => {
    await renderApp();
    expect(within(cards()[0]).getByTestId('holds-up')).toHaveTextContent('Holds up: Release 2.4 ready (70%), Objective 0 · Engineering (40%)');
    expect(within(cards()[1]).queryByTestId('holds-up')).toBeNull();
  });

  it('after signing: just answered, then picked up, then all clear', async () => {
    let s = state({ open: [state().open[0]] });
    nativeApp();
    await renderApp(() => s);
    await waitFor(() => expect(window.dqApp!.nativeStatus).toHaveBeenCalled());
    key('a');
    const dialog = await screen.findByRole('dialog');
    const answeredRow = { id: 'q-20261117-aaaaaa', title: 'Pick a sender', area: 'Engineering', worker: { name: 'worker-a' }, risk: 'reversible', choice: 1, choice_label: 'Team address', notes: '', edited: false, correction: [], answered_at: new Date().toISOString(), verified: true, created: new Date(Date.now() - 600000).toISOString(), picked_up_at: null as string | null };
    s = state({ open: [], log: [answeredRow, ...state().log] });
    fireEvent.click(within(dialog).getByRole('button', { name: /Sign with Touch ID/ }));
    const box = await screen.findByTestId('just-answered');
    expect(box).toHaveTextContent('All clear');
    expect(box).toHaveTextContent('You answered 1 decision. 0 of 1 workers have read theirs so far.');
    expect(within(box).getByTestId('pickup-q-20261117-aaaaaa')).toHaveTextContent('waiting for worker-a to read it');
  });

  it('the timeline sums up today', async () => {
    const now = Date.now();
    const s = state();
    s.open = s.open.map((i) => ({ ...i, created: new Date(now - 30 * 60000).toISOString() }));
    s.log = [{ ...s.log[0], created: new Date(now - 90 * 60000).toISOString(), answered_at: new Date(now - 60 * 60000).toISOString() }];
    await renderApp(s);
    expect(screen.getByTestId('timeline-summary')).toHaveTextContent('1 answered today, workers waited 30 min on average, 3 still waiting, the longest for 30 min.');
  });
});

describe('Day done', () => {
  it('at 100% the day card says so and the bar sweeps', () => {
    render(<ProgressPanel progress={{ ...state().progress, day: { pct: 100, headline: 'All goals met' } }} open={[]} onJump={() => {}} />);
    expect(screen.getByTestId('day-label')).toHaveTextContent('Day done');
    expect(document.querySelector('[data-done="true"]')).not.toBeNull();
  });
  it('below 100% it is just Day', () => {
    render(<ProgressPanel progress={state().progress} open={[]} onJump={() => {}} />);
    expect(screen.getByTestId('day-label')).toHaveTextContent('Day');
    expect(document.querySelector('[data-done="true"]')).toBeNull();
  });
});

describe('pick-up receipts reach the page on the next poll', () => {
  it('shows who picked up the answer', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const row = { ...state().log[0], id: 'q-20261117-aaaaaa', title: 'Pick a sender', worker: { name: 'worker-a' }, choice_label: 'Team address', picked_up_at: null as string | null };
      let s = state({ open: [state().open[0]] });
      nativeApp();
      mockFetch(() => s);
      render(<App pollMs={1000} />);
      await screen.findByRole('article', { name: 'Pick a sender' });
      await waitFor(() => expect(window.dqApp!.nativeStatus).toHaveBeenCalled());
      key('a');
      const dialog = await screen.findByRole('dialog');
      s = state({ open: [], log: [row] });
      fireEvent.click(within(dialog).getByRole('button', { name: /Sign with Touch ID/ }));
      await screen.findByTestId('just-answered');
      s = state({ open: [], log: [{ ...row, picked_up_at: new Date().toISOString() }] });
      await act(async () => { await vi.advanceTimersByTimeAsync(1100); });
      await waitFor(() => expect(screen.getByTestId('pickup-q-20261117-aaaaaa')).toHaveTextContent(/worker-a picked it up \d+s ago/));
      expect(screen.getByTestId('just-answered')).toHaveTextContent('Every worker has its answer.');
    } finally { vi.useRealTimers(); }
  });
});

