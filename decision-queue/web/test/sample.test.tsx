import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from '@/App';
import { mockFetch, state } from './fixtures';

const key = (k: string) => act(() => { fireEvent.keyDown(document, { key: k }); });
const titles = () => screen.getAllByRole('article').map((c) => c.getAttribute('aria-label'));

// The setup file fakes requestAnimationFrame with a timer; cancel has to match so the progress count-up stops at unmount.
globalThis.cancelAnimationFrame = ((id: number) => clearTimeout(id)) as typeof cancelAnimationFrame;

describe('sample view', () => {
  it('shows a made-up queue, signs without the server, and gives the real queue back', async () => {
    mockFetch(state());
    const real = globalThis.fetch;
    const fetchMock = vi.fn(real);
    globalThis.fetch = fetchMock as typeof fetch;
    render(<App pollMs={60000} />);
    await screen.findByRole('article', { name: 'Pick a sender' });

    // A real pick made before the sample view survives it.
    key('1');
    fireEvent.click(screen.getByTestId('sample-toggle'));
    expect(screen.getByTestId('sample-banner')).toHaveTextContent('Your 3 real decisions are untouched and waiting.');
    expect(titles()[0]).toBe('Publish the pricing page?');
    expect(titles()).not.toContain('Pick a sender');
    expect(screen.getByLabelText('Open decisions')).toHaveTextContent('6 open');

    const calls = fetchMock.mock.calls.length;
    key('1');
    key('Enter');
    expect(screen.getByText(/nothing is signed or saved/)).toBeInTheDocument();
    key('Enter');
    await waitFor(() => expect(titles()).not.toContain('Publish the pricing page?'));
    expect(screen.getByLabelText('Open decisions')).toHaveTextContent('5 open');
    // Signing in the sample view sent nothing anywhere.
    const after = fetchMock.mock.calls.slice(calls).map((c) => String(c[0]));
    expect(after.every((u) => u === '/api/state')).toBe(true);

    fireEvent.click(screen.getByTestId('sample-toggle'));
    expect(screen.queryByTestId('sample-banner')).toBeNull();
    expect(titles()).toEqual(['Pick a sender', 'Hold the list?', 'Buy credits']);
    expect(screen.getAllByText(/1 picked/).length).toBeGreaterThan(0);
  });
});
