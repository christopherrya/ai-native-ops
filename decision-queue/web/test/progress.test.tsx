import { describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { ProgressPanel } from '@/components/ProgressPanel';
import { App } from '@/App';
import type { Progress } from '@/lib/types';
import { mockFetch, state } from './fixtures';

const progress = (day: number, goal = 70): Progress => ({
  state: 'ok', updated_at: '2026-11-17T11:00:00Z', objectives_at: '2026-11-17T11:00:00Z', stale: false,
  day: { pct: day, headline: 'Most of today is done', items: [] },
  goals: [{ id: 'g1', title: 'Release 2.4 ready', pct: goal, items: [] }],
  objectives: [],
});
const fresh = () => document.querySelectorAll('[data-fresh="true"]').length;

describe('the Day card', () => {
  it('shows the day as a large number', () => {
    localStorage.clear();
    render(<ProgressPanel progress={progress(80)} open={[]} onJump={() => {}} />);
    const n = screen.getByLabelText('Day 80%');
    expect(n).toHaveTextContent('80%');
    expect(n.className).toMatch(/text-4xl/);
  });

  it('first look: no animation and no "Up from"', () => {
    localStorage.clear();
    render(<ProgressPanel progress={progress(80)} open={[]} onJump={() => {}} />);
    expect(screen.queryByText(/Up from/)).toBeNull();
    expect(fresh()).toBe(0);
  });

  it('when the day goes up, the new cells fill in and it says where it came from', () => {
    localStorage.clear();
    const { rerender } = render(<ProgressPanel progress={progress(75)} open={[]} onJump={() => {}} />);
    rerender(<ProgressPanel progress={progress(85, 80)} open={[]} onJump={() => {}} />);
    expect(screen.getByText('Up from 75%')).toBeInTheDocument();
    // Day: cells 16 and 17 are new. Goal: 70 to 80 adds cells 15 and 16.
    expect(fresh()).toBe(4);
    const cells = [...document.querySelectorAll<HTMLElement>('[data-fresh="true"]')];
    expect(cells.every((c) => c.classList.contains('dq-cell-fill'))).toBe(true);
    expect(cells[0].style.animationDelay).toBe('0ms');
    expect(cells[1].style.animationDelay).toBe('90ms');
  });

  it('a rise since the last look animates on open too', () => {
    localStorage.setItem('dq-seen-progress', JSON.stringify({ day: 60 }));
    render(<ProgressPanel progress={progress(80)} open={[]} onJump={() => {}} />);
    expect(screen.getByText('Up from 60%')).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('dq-seen-progress')!).day).toBe(80);
  });

  it('going down does not animate', () => {
    localStorage.clear();
    const { rerender } = render(<ProgressPanel progress={progress(80)} open={[]} onJump={() => {}} />);
    rerender(<ProgressPanel progress={progress(70)} open={[]} onJump={() => {}} />);
    expect(screen.queryByText(/Up from/)).toBeNull();
    expect(fresh()).toBe(0);
  });

  it('the page picks up a rise on its next poll', async () => {
    localStorage.clear();
    let pct = 70;
    mockFetch(() => state({ progress: progress(pct) }));
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      render(<App pollMs={1000} />);
      await screen.findByLabelText('Day 70%');
      pct = 90;
      await act(async () => { await vi.advanceTimersByTimeAsync(1100); });
      expect(await screen.findByText('Up from 70%')).toBeInTheDocument();
      expect(screen.getByLabelText('Day 90%')).toBeInTheDocument();
    } finally { vi.useRealTimers(); }
  });
});

describe('header and layout', () => {
  it('has no logo image, just the title', async () => {
    mockFetch(state());
    render(<App pollMs={60000} />);
    await screen.findByRole('article', { name: 'Pick a sender' });
    expect(screen.getByTestId('header').querySelector('img')).toBeNull();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Decisions');
  });

  it('in the app, the header keeps 80px clear for the window buttons and is the drag area', async () => {
    mockFetch(state());
    window.dqApp = { isApp: true, onFocusItem: () => () => {}, onSigned: () => () => {}, nativeStatus: async () => ({ ok: true, available: false, set_up: false, pinned: false }) } as never;
    render(<App pollMs={60000} />);
    await screen.findByRole('article', { name: 'Pick a sender' });
    const header = screen.getByTestId('header');
    expect(header.className).toMatch(/\bpl-20\b/);
    expect(header.className).toMatch(/\bapp-drag\b/);
  });

  it('in a browser there is no gap for window buttons', async () => {
    mockFetch(state());
    render(<App pollMs={60000} />);
    await screen.findByRole('article', { name: 'Pick a sender' });
    expect(screen.getByTestId('header').className).not.toMatch(/\bpl-20\b|app-drag/);
  });
});
