import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from '@/App';
import type { DqApp, NativeStatus } from '@/lib/types';
import { mockFetch, state } from './fixtures';

const key = (k: string, shift = false) => act(() => { fireEvent.keyDown(document, { key: k, shiftKey: shift }); });
const cards = () => screen.getAllByRole('article');
const currentTitle = () => cards().find((c) => c.getAttribute('aria-current') === 'true')?.getAttribute('aria-label');

async function renderApp() {
  render(<App pollMs={60000} />);
  await screen.findByRole('article', { name: 'Pick a sender' });
}

function fakeApp(native: Partial<NativeStatus> = {}, over: Partial<DqApp> = {}): DqApp {
  const app: DqApp = {
    isApp: true,
    signInBrowser: vi.fn(async () => ({ ok: true })),
    openExternal: vi.fn(async () => ({ ok: true })),
    restartServer: vi.fn(async () => ({ ok: true })),
    nativeStatus: vi.fn(async () => ({ ok: true, available: true, set_up: true, pinned: true, mismatch: false, fingerprint: 'ab12-cd34-ef56-7890', ...native })),
    nativeSetup: vi.fn(async () => ({ ok: true, fingerprint: 'ab12-cd34-ef56-7890' })),
    nativeTest: vi.fn(async () => ({ ok: true, fingerprint: 'ab12-cd34-ef56-7890' })),
    signNative: vi.fn(async () => ({ ok: true, saved: ['q-20261117-aaaaaa'], skipped: [] })),
    onFocusItem: vi.fn(() => () => {}),
    onSigned: vi.fn(() => () => {}),
    ...over,
  };
  window.dqApp = app;
  return app;
}

describe('layout', () => {
  it('shows open decisions first, then progress, then the answered log', async () => {
    mockFetch(state());
    await renderApp();
    const heads = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(heads.slice(0, 3)).toEqual(['Waiting on you', 'Progress', 'Answered']);
    expect(cards().map((c) => c.getAttribute('aria-label'))).toEqual(['Pick a sender', 'Hold the list?', 'Buy credits']);
    expect(within(cards()[0]).getByText('Blocks 2 bars')).toBeInTheDocument();
    expect(within(cards()[1]).queryByText(/Blocks/)).toBeNull();
    expect(screen.getByLabelText('Open decisions')).toHaveTextContent('3 open');
    const progressSection = screen.getByRole('heading', { name: 'Progress' }).closest('section')!;
    expect(within(progressSection).getByText('Release 2.4 ready')).toBeInTheDocument();
    expect(within(cards()[0]).getByTestId('holds-up')).toHaveTextContent('Holds up: Release 2.4 ready (70%), Objective 0 · Engineering (40%)');
    expect(screen.getByText('Old question')).toBeInTheDocument();
    expect(screen.getByText('Verified')).toBeInTheDocument();
    expect(document.title).toBe('(3) Decisions');
  });

  it('attach-only items say where to approve them and offer no options', async () => {
    mockFetch(state());
    await renderApp();
    const spend = cards()[2];
    expect(within(spend).queryByRole('group', { name: 'Options' })).toBeNull();
    expect(within(spend).getByText('job1')).toBeInTheDocument();
    expect(spend).toHaveTextContent("in the agent's own session");
    expect(within(spend).getByText('Outward: Spend')).toBeInTheDocument();
  });

  it('outward items set to touchid get options and say only app Touch ID approves them', async () => {
    const base = state();
    mockFetch(state({ open: [...base.open, { ...base.open[0], id: 'q-20261118-eeeeee', title: 'Write 3 contacts', risk: 'outward', kind: 'crm-write', mode: 'touchid', target: 'CRM', cost: 'none', undo: 'revert', text: 'Update 3 contacts', options: [{ label: 'Write it' }, { label: 'Hold' }], blocks: 0 }] }));
    await renderApp();
    const sf = cards().find((c) => within(c).queryByText('Write 3 contacts'))!;
    expect(within(sf).getByRole('group', { name: 'Options' })).toBeInTheDocument();
    expect(within(sf).getByTestId('touchid-only')).toHaveTextContent('Touch ID in the Mac app');
    expect(within(sf).getByText('Outward: CRM write')).toBeInTheDocument();
    expect(within(sf).queryByText(/own session/)).toBeNull();
    fireEvent.click(within(sf).getByRole('button', { name: /Write it/ }));
    expect(screen.getByRole('button', { name: /Sign 1 with your passkey/ })).toBeInTheDocument();
  });

  it('has plain empty states', async () => {
    mockFetch(state({ open: [], log: [], stats: [], progress: { state: 'missing' } }));
    render(<App pollMs={60000} />);
    expect(await screen.findByText('Nothing waiting on you')).toBeInTheDocument();
    expect(screen.getByText('No progress yet')).toBeInTheDocument();
    expect(screen.getByText(/Nothing answered yet/)).toBeInTheDocument();
    expect(document.title).toBe('Decisions');
  });

  it('says so when the server is down', async () => {
    mockFetch(new Error('Failed to fetch'));
    render(<App pollMs={60000} />);
    expect(await screen.findByRole('alert')).toHaveTextContent("Can't reach the queue server at ");
  });

  it('a progress link jumps to its card', async () => {
    mockFetch(state());
    await renderApp();
    key('j');
    expect(currentTitle()).toBe('Hold the list?');
    fireEvent.click(screen.getAllByRole('button', { name: /Pick a sender/ })[0]);
    expect(currentTitle()).toBe('Pick a sender');
  });
});

describe('keyboard', () => {
  it('j and k move, numbers pick, enter moves on, s skips', async () => {
    mockFetch(state());
    await renderApp();
    expect(currentTitle()).toBe('Pick a sender');
    key('j');
    expect(currentTitle()).toBe('Hold the list?');
    key('k');
    expect(currentTitle()).toBe('Pick a sender');
    key('2');
    expect(within(cards()[0]).getByRole('button', { name: /Founder address/ })).toHaveAttribute('aria-pressed', 'true');
    key('2');
    expect(within(cards()[0]).getByRole('button', { name: /Founder address/ })).toHaveAttribute('aria-pressed', 'false');
    key('1');
    key('j');
    expect(currentTitle()).toBe('Hold the list?');
    key('s');
    expect(cards().map((c) => c.getAttribute('aria-label'))).toEqual(['Pick a sender', 'Buy credits', 'Hold the list?']);
  });

  it('n focuses notes, escape leaves it, and keys typed there do not pick', async () => {
    mockFetch(state());
    await renderApp();
    key('n');
    const notes = within(cards()[0]).getByLabelText('Notes');
    expect(notes).toHaveFocus();
    fireEvent.keyDown(notes, { key: '1' });
    expect(within(cards()[0]).getByRole('button', { name: /Team address/ })).toHaveAttribute('aria-pressed', 'false');
    fireEvent.keyDown(notes, { key: 'Escape' });
    expect(notes).not.toHaveFocus();
  });

  it('v opens the evidence, and so does the Evidence link in the card footer', async () => {
    mockFetch(state());
    await renderApp();
    expect(within(cards()[0]).queryByRole('region', { name: 'Evidence' })).toBeNull();
    key('v');
    expect(within(cards()[0]).getByRole('region', { name: 'Evidence' })).toHaveTextContent('Two sets are free.');
    key('v');
    expect(within(cards()[0]).queryByRole('region', { name: 'Evidence' })).toBeNull();
    fireEvent.click(within(cards()[1]).getByRole('button', { name: 'Evidence ↗' }));
    expect(within(cards()[1]).getByRole('region', { name: 'Evidence' })).toBeInTheDocument();
  });

  it('wide screens lay the cards out in two columns, rank alternating left and right', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} }));
    mockFetch(state());
    await renderApp();
    const cols = [...screen.getByTestId('card-grid').children];
    expect(cols).toHaveLength(2);
    expect(within(cols[0] as HTMLElement).getAllByRole('article').map((a) => a.getAttribute('aria-label'))).toEqual(['Pick a sender', 'Buy credits']);
    expect(within(cols[1] as HTMLElement).getAllByRole('article').map((a) => a.getAttribute('aria-label'))).toEqual(['Hold the list?']);
    key('j');
    expect(screen.getByRole('article', { name: 'Hold the list?' })).toHaveAttribute('aria-current', 'true');
    vi.unstubAllGlobals();
  });

  it('cards show the worker, area and urgency in the header and the recommendation in the footer', async () => {
    mockFetch(state());
    await renderApp();
    const c = cards()[0];
    expect(within(c).getByText('worker-a')).toBeInTheDocument();
    expect(within(c).getByTestId('subtitle')).toHaveTextContent('Engineering · Today');
    expect(within(c).getByTestId('recommended')).toHaveTextContent('Team address · recommended');
  });

  it('pick, enter opens the review, enter again signs: no mouse', async () => {
    mockFetch(state());
    const assign = vi.fn();
    vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, assign } as Location);
    await renderApp();
    key('1');
    expect(screen.queryByRole('dialog')).toBeNull();
    key('Enter');
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Review 1 answer')).toBeInTheDocument();
    // Holding Enter down after opening the review doesn't sign.
    act(() => { fireEvent.keyDown(document, { key: 'Enter', repeat: true }); });
    expect(assign).not.toHaveBeenCalled();
    key('Enter');
    await waitFor(() => expect(assign).toHaveBeenCalledTimes(1));
  });

  it('enter does nothing with nothing picked; enter in the notes box opens the review', async () => {
    mockFetch(state());
    await renderApp();
    key('Enter');
    expect(screen.queryByRole('dialog')).toBeNull();
    key('1');
    const notes = within(cards()[0]).getByLabelText('Notes');
    notes.focus();
    act(() => { fireEvent.keyDown(notes, { key: 'Enter' }); });
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(notes).not.toHaveFocus();
  });

  it('shift+enter opens the review; in a browser, enter goes to the signing page', async () => {
    mockFetch(state());
    const assign = vi.fn();
    vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, assign } as Location);
    await renderApp();
    key('1');
    key('Enter', true);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Review 1 answer')).toBeInTheDocument();
    expect(within(dialog).getByText('1. Team address')).toBeInTheDocument();
    key('Enter');
    await waitFor(() => expect(assign).toHaveBeenCalledTimes(1));
    expect(assign.mock.calls[0][0]).toMatch(/^\/sign\.html#job=[A-Za-z0-9_-]+$/);
  });
});

describe('in the Mac app', () => {
  it('signs here with Touch ID when the app key is pinned', async () => {
    mockFetch(state());
    const app = fakeApp();
    await renderApp();
    await waitFor(() => expect(app.nativeStatus).toHaveBeenCalled());
    key('1');
    key('Enter', true);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/Touch ID signs them here/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: /Sign with Touch ID/ }));
    await waitFor(() => expect(app.signNative).toHaveBeenCalledTimes(1));
    expect(app.signNative).toHaveBeenCalledWith([{ id: 'q-20261117-aaaaaa', choice: 1, item_hash: 'a'.repeat(64), notes: '' }]);
    expect(app.signInBrowser).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('a cancelled Touch ID keeps the picks and offers the browser', async () => {
    mockFetch(state());
    const app = fakeApp({}, { signNative: vi.fn(async () => ({ ok: false, cancelled: true, error: 'Touch ID was cancelled. Nothing was signed.' })) });
    await renderApp();
    await waitFor(() => expect(app.nativeStatus).toHaveBeenCalled());
    key('1');
    key('Enter', true);
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /Sign with Touch ID/ }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Touch ID was cancelled');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Sign in the browser instead' }));
    await waitFor(() => expect(app.signInBrowser).toHaveBeenCalledTimes(1));
    expect((app.signInBrowser as ReturnType<typeof vi.fn>).mock.calls[0][0]).toMatch(/^#job=/);
  });

  it('falls back to the browser while the app key is not pinned, and shows the pin command', async () => {
    mockFetch(state());
    const app = fakeApp({ pinned: false, pin_command: 'sudo mkdir -p "/Library/Application Support/decision-queue" && printf ...' });
    await renderApp();
    expect(await screen.findByText(/App key ab12-cd34-ef56-7890 isn't pinned yet/)).toBeInTheDocument();
    expect(screen.getByText(/^sudo mkdir -p/)).toBeInTheDocument();
    key('1');
    key('Enter', true);
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /Sign in the browser/ }));
    await waitFor(() => expect(app.signInBrowser).toHaveBeenCalledTimes(1));
    expect(app.signNative).not.toHaveBeenCalled();
  });

  it('offers setup when there is no app key, and warns when the keys do not match', async () => {
    mockFetch(state());
    const app = fakeApp({ set_up: false, pinned: false });
    await renderApp();
    fireEvent.click(await screen.findByRole('button', { name: 'Set up Touch ID in the app' }));
    await waitFor(() => expect(app.nativeSetup).toHaveBeenCalledTimes(1));
    cleanupApp();
    mockFetch(state());
    fakeApp({ set_up: true, pinned: false, mismatch: true });
    await renderApp();
    expect(await screen.findByText(/Don't pin the app key/)).toBeInTheDocument();
  });

  it('opens evidence links through the app', async () => {
    mockFetch(state({ open: [state().open[0]] }));
    const app = fakeApp();
    const s = state();
    s.open[0].evidence.links = ['https://tracker.example.com/issue/ABC-123'];
    mockFetch(s);
    await renderApp();
    key('v');
    fireEvent.click(screen.getByRole('button', { name: 'https://tracker.example.com/issue/ABC-123' }));
    expect(app.openExternal).toHaveBeenCalledWith('https://tracker.example.com/issue/ABC-123');
  });
});

function cleanupApp() {
  document.body.innerHTML = '';
}
