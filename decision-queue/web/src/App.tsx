import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { NativeStatus, State } from '@/lib/types';
import { answerable, buildPicks, keyAction, order, plural, signHash, signUrl, type Job } from '@/lib/queue';
import { DecisionCard } from '@/components/DecisionCard';
import { ProgressPanel } from '@/components/ProgressPanel';
import { AnsweredLog } from '@/components/AnsweredLog';
import { ReviewDialog } from '@/components/ReviewDialog';
import { AppKeyCard } from '@/components/AppKeyCard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Kbd } from '@/components/ui/kbd';
import { cn } from '@/lib/utils';
import { barsFor, groupItems, makeSnooze, nextGroup, nextUnpicked, recommended, snoozeLabel, snoozed, takeAll, usual, type GroupMode, type Snooze, type SnoozeKind } from '@/lib/flow';
import { CommandPalette, type Command } from '@/components/CommandPalette';
import { Timeline } from '@/components/Timeline';
import { JustAnswered, type Signed } from '@/components/JustAnswered';
import { Cells } from '@/components/ProgressPanel';
import { isSample, sampleSign, sampleState } from '@/lib/sample';
import { SampleWash } from '@/components/ui/sample-wash';

const SAVED = 'dq-picks';
const SNOOZE = 'dq-snooze';
const GROUP = 'dq-group';
const load = <T,>(key: string, fallback: T): T => { try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback; } catch { return fallback; } };
const save = (key: string, v: unknown) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* not kept */ } };
const typing = () => ['TEXTAREA', 'INPUT'].includes(document.activeElement?.tagName || '');

// Two card columns when the queue column is wide enough: beside the progress
// panel from 1,280px, or full width (panel below) from 760 to 1,099px.
const TWO_COLS = '(min-width: 1280px), (min-width: 760px) and (max-width: 1099px)';
function useMedia(q: string): boolean {
  const get = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(q).matches;
  const [on, setOn] = useState(get);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const m = window.matchMedia(q);
    const f = () => setOn(m.matches);
    f();
    m.addEventListener?.('change', f);
    return () => m.removeEventListener?.('change', f);
  }, [q]);
  return on;
}

// Picks survive the trip to the signing page and back in a browser tab.
function loadSaved(): { picks: [string, number][]; notes: [string, string][]; texts: [string, string][] } | null {
  try { return JSON.parse(sessionStorage.getItem(SAVED) || 'null'); } catch { return null; }
}

export function App({ pollMs = 4000 }: { pollMs?: number }) {
  const isApp = typeof window !== 'undefined' && !!window.dqApp?.isApp;
  const saved = useMemo(loadSaved, []);
  // The sample view (for showing the app to people) swaps in a made-up queue.
  // The real one keeps loading underneath and is never written to from here.
  const startSample = useMemo(() => typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('sample'), []);
  const [real, setS] = useState<State | null>(null);
  const [sample, setSample] = useState(startSample);
  const [demo, setDemo] = useState<State | null>(() => (startSample ? sampleState() : null));
  const S = sample ? demo : real;
  const stash = useRef<{ picks: Map<string, number>; notes: Map<string, string>; texts: Map<string, string> } | null>(null);
  const [down, setDown] = useState('');
  const [cur, setCur] = useState(0);
  const [picks, setPicks] = useState(() => new Map<string, number>(saved?.picks || []));
  const [notes, setNotes] = useState(() => new Map<string, string>(saved?.notes || []));
  const [texts, setTexts] = useState(() => new Map<string, string>(saved?.texts || []));
  const [openEv, setOpenEv] = useState(() => new Set<string>());
  const [skipped, setSkipped] = useState<string[]>([]);
  const [review, setReview] = useState(false);
  const [reviewErr, setReviewErr] = useState('');
  const [waiting, setWaiting] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [native, setNative] = useState<NativeStatus | null>(null);
  const [keyMsg, setKeyMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const cards = useRef(new Map<string, HTMLElement>());
  // Faster answering: grouping, focus, snooze, palette, receipts.
  const [group, setGroup] = useState<GroupMode>(() => load<GroupMode>(GROUP, 'none'));
  const [zen, setZen] = useState(false);
  const [snoozes, setSnoozes] = useState<Record<string, Snooze>>(() => load(SNOOZE, {}));
  const [showSnoozed, setShowSnoozed] = useState(false);
  const [snoozeFor, setSnoozeFor] = useState<string | null>(null);
  const [palette, setPalette] = useState(false);
  const [submitted, setSubmitted] = useState<Map<string, Signed>>(() => new Map());
  const [signed, setSigned] = useState<Signed[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const twoCols = useMedia(TWO_COLS);

  // After a rebuild the server serves a new script. Reload onto it once nothing is picked.
  useEffect(() => {
    if (!S?.build || picks.size || review || busy) return;
    const mine = Array.from(document.scripts).map((x) => x.src).find((src) => /\/app-[\w-]+\.js$/.test(src));
    if (mine && !mine.endsWith('/' + S.build)) window.location.reload();
  }, [S, picks.size, review, busy]);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch('/api/state', { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      setS(await res.json());
      setNow(Date.now());
      setDown('');
    } catch (e) {
      setDown((e as Error).message || 'no answer');
    }
  }, []);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, pollMs);
    return () => clearInterval(t);
  }, [refresh, pollMs]);

  // Snoozed cards drop out until their time, or until progress.json changes.
  const progressAt = S?.progress?.updated_at || null;
  const isSnoozed = useCallback((id: string) => snoozed(snoozes[id], new Date(now), progressAt), [snoozes, now, progressAt]);
  const snoozedCount = useMemo(() => (S ? S.open.filter((i) => isSnoozed(i.id)).length : 0), [S, isSnoozed]);
  const groups = useMemo(() => {
    if (!S) return [];
    const ranked = order(S.open, skipped).filter((i) => showSnoozed || !isSnoozed(i.id));
    return groupItems(ranked, group);
  }, [S, skipped, showSnoozed, isSnoozed, group]);
  // Keys move through the cards in the order they're drawn.
  const list = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  const bars = useMemo(() => barsFor(S?.progress), [S]);

  useEffect(() => { save(SNOOZE, snoozes); }, [snoozes]);
  useEffect(() => { save(GROUP, group); }, [group]);

  // Answers you sent show up under "Just answered" once the server has them.
  useEffect(() => {
    if (!S || !submitted.size) return;
    const landed = [...submitted.values()].filter((x) => S.log.some((r) => r.id === x.id && r.verified));
    if (!landed.length) return;
    setSigned((prev) => [...landed.filter((x) => !prev.some((q) => q.id === x.id)), ...prev]);
    setSubmitted((m) => { const n = new Map(m); for (const x of landed) n.delete(x.id); return n; });
  }, [S, submitted]);

  // In the app: can this Mac sign here with the pinned app key?
  const loadNative = useCallback(async () => {
    if (!window.dqApp?.nativeStatus) return;
    try { setNative(await window.dqApp.nativeStatus()); } catch { setNative(null); }
  }, []);
  useEffect(() => { loadNative(); }, [loadNative, S?.app_key?.set_up, S?.app_key?.pinned, S?.app_key?.fingerprint]);
  const signHere = !!(native && native.available && native.pinned && !native.mismatch);

  // Drop picks for items that were answered, withdrawn or expired.
  useEffect(() => {
    if (!S) return;
    const ids = new Set(S.open.map((i) => i.id));
    if ([...picks.keys()].some((id) => !ids.has(id))) {
      setPicks((m) => new Map([...m].filter(([id]) => ids.has(id))));
    }
    if (waiting && ![...picks.keys()].some((id) => ids.has(id))) setWaiting(false);
    if (cur >= list.length && list.length) setCur(list.length - 1);
  }, [S]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    try { sessionStorage.setItem(SAVED, JSON.stringify({ picks: [...picks], notes: [...notes], texts: [...texts] })); } catch { /* not kept */ }
  }, [picks, notes, texts]);

  useEffect(() => { document.title = (list.length ? `(${list.length}) ` : '') + 'Decisions'; }, [list.length]);

  const focusCard = useCallback((id?: string) => {
    requestAnimationFrame(() => {
      const el = id ? cards.current.get(id) : document.querySelector('[aria-current="true"]');
      el?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    });
  }, []);

  const jumpTo = useCallback((id: string) => {
    const n = list.findIndex((i) => i.id === id);
    if (n === -1) return;
    setCur(n);
    focusCard(id);
  }, [list, focusCard]);

  // From the app: a notification was clicked, or the browser finished signing.
  useEffect(() => {
    const app = window.dqApp;
    if (!app) return;
    const offFocus = app.onFocusItem((id) => { refresh().then(() => jumpTo(id)); });
    const offSigned = app.onSigned(() => { refresh(); });
    return () => { offFocus(); offSigned(); };
  }, [refresh, jumpTo]);

  const choose = useCallback((id: string, n: number) => {
    const i = S?.open.find((x) => x.id === id);
    if (!i || !answerable(i) || n > i.options.length) return;
    setPicks((m) => {
      const next = new Map(m);
      if (next.get(id) === n) next.delete(id); else next.set(id, n);
      return next;
    });
  }, [S]);

  const staged = useMemo(() => (S ? buildPicks(S.open, picks, notes, texts) : []), [S, picks, notes, texts]);

  const handOff = useCallback(async (job: Job) => {
    if (window.dqApp) {
      const r = await window.dqApp.signInBrowser(signHash(job));
      if (!r.ok) throw new Error(r.error || 'Could not open the browser.');
      return;
    }
    window.location.assign(signUrl(job));
  }, []);

  const toggleSample = useCallback(() => {
    setReview(false); setReviewErr(''); setWaiting(false); setSkipped([]); setCur(0); setZen(false); setSnoozeFor(null);
    if (!sample) {
      stash.current = { picks, notes, texts };
      setPicks(new Map()); setNotes(new Map()); setTexts(new Map());
      setDemo(sampleState());
      setSample(true);
    } else {
      const back = stash.current;
      setPicks(back?.picks || new Map()); setNotes(back?.notes || new Map()); setTexts(back?.texts || new Map());
      stash.current = null;
      setSigned((prev) => prev.filter((x) => !isSample(x.id)));
      setSample(false);
    }
  }, [sample, picks, notes, texts]);
  // The Mac app's View menu flips it with this event.
  useEffect(() => {
    const f = () => toggleSample();
    window.addEventListener('dq-sample', f);
    return () => window.removeEventListener('dq-sample', f);
  }, [toggleSample]);

  // Signing in the sample view: the cards move to Answered. No signature, no server.
  const signSample = useCallback(() => {
    if (!demo) return;
    const at = Date.now();
    const done: Signed[] = staged.flatMap((pk) => {
      const i = demo.open.find((x) => x.id === pk.id);
      return i ? [{ id: i.id, title: i.title, choice: i.options[pk.choice - 1]?.label || '', worker: i.worker.name, at }] : [];
    });
    setDemo(sampleSign(demo, staged, at));
    setSigned((prev) => [...done, ...prev]);
    forget(staged.map((pk) => pk.id));
    setReview(false);
  }, [demo, staged]); // eslint-disable-line react-hooks/exhaustive-deps

  const openReview = useCallback(() => {
    if (!picks.size || !(S?.trust.enrolled || signHere)) return;
    setReviewErr('');
    setReview(true);
  }, [picks, S, signHere]);

  const forget = useCallback((ids: string[]) => {
    const drop = <V,>(m: Map<string, V>) => new Map([...m].filter(([id]) => !ids.includes(id)));
    setPicks(drop); setNotes(drop); setTexts(drop);
  }, []);

  const remember = useCallback(() => {
    if (!S) return;
    setSubmitted((m) => {
      const n = new Map(m);
      for (const pk of staged) {
        const i = S.open.find((x) => x.id === pk.id);
        if (i) n.set(i.id, { id: i.id, title: i.title, choice: i.options[pk.choice - 1]?.label || '', worker: i.worker.name, at: Date.now() });
      }
      return n;
    });
  }, [S, staged]);

  const signInBrowser = useCallback(async () => {
    // Kinds set to 'touchid' in policy.json count only with the Mac app's key.
    const needApp = staged.filter((pk) => S?.open.find((x) => x.id === pk.id)?.mode === 'touchid').length;
    if (needApp) { setReviewErr(plural(needApp, 'outward approval') + (needApp === 1 ? ' needs' : ' need') + ' Touch ID in the Mac app. Unpick ' + (needApp === 1 ? 'it' : 'them') + ' to sign the rest in the browser.'); return; }
    remember();
    try {
      await handOff({ v: 1, action: 'sign', picks: staged, back: isApp ? 'app' : 'web' });
      setReview(false);
      setWaiting(true);
    } catch (e) {
      setReviewErr((e as Error).message);
    }
  }, [handOff, staged, isApp, S]);

  const sign = useCallback(async () => {
    if (busy) return;
    if (sample) return signSample();
    if (!signHere || !window.dqApp) return signInBrowser();
    setBusy(true);
    setReviewErr('');
    remember();
    try {
      const r = await window.dqApp.signNative(staged);
      if (!r.ok) { setReviewErr(r.error || 'Not signed.'); return; }
      forget(r.saved || []);
      setReview(false);
      if (r.skipped && r.skipped.length) setKeyMsg({ ok: false, text: plural(r.skipped.length, 'answer') + ' changed before signing and stayed open.' });
      refresh();
    } finally { setBusy(false); }
  }, [busy, sample, signSample, signHere, signInBrowser, staged, forget, refresh, remember]);

  const setupKey = async () => {
    if (!window.dqApp) return;
    setBusy(true);
    const r = await window.dqApp.nativeSetup();
    setBusy(false);
    setKeyMsg(r.ok ? { ok: true, text: 'Key made. Press Test key next.' } : { ok: false, text: 'Setup did not finish: ' + r.error });
    await refresh();
    loadNative();
  };

  const testAppKey = async () => {
    if (!window.dqApp) return;
    setBusy(true);
    const r = await window.dqApp.nativeTest();
    setBusy(false);
    setKeyMsg(r.ok ? { ok: true, text: 'Test passed. This is your key (' + r.fingerprint + ').' } : { ok: false, text: 'Test failed: ' + r.error });
  };

  // Pick on the current card and move on: to the next unpicked card, or to
  // the review once everything is picked.
  const pickAndGo = useCallback((choice: number | null) => {
    const i = list[cur];
    if (!i || !choice) return;
    const nextPicks = new Map(picks).set(i.id, choice);
    setPicks(nextPicks);
    const n = nextUnpicked(list, cur, nextPicks);
    if (n === null) { if (S?.trust.enrolled || signHere) { setReviewErr(''); setReview(true); } }
    else { setCur(n); focusCard(list[n].id); }
  }, [list, cur, picks, S, signHere, focusCard]);

  const pickAll = useCallback(() => {
    const nextPicks = takeAll(list, picks);
    setPicks(nextPicks);
    if (nextPicks.size && (S?.trust.enrolled || signHere)) { setReviewErr(''); setReview(true); }
  }, [list, picks, S, signHere]);

  const doSnooze = useCallback((id: string, kind: SnoozeKind) => {
    setSnoozes((m) => ({ ...m, [id]: makeSnooze(kind, new Date(), progressAt) }));
    setPicks((m) => { const n = new Map(m); n.delete(id); return n; });
    setSnoozeFor(null);
  }, [progressAt]);

  const skip = useCallback((id: string) => {
    setPicks((m) => { const n = new Map(m); n.delete(id); return n; });
    setSkipped((s) => s.filter((x) => x !== id).concat(id));
    focusCard();
  }, [focusCard]);

  // Keyboard: the old keys plus a, A, u, z, f, g and Cmd+K.
  const keyState = useRef({ list, cur, picks, review, palette, snoozeFor, openReview, sign, choose, pickAndGo, pickAll, doSnooze, skip });
  keyState.current = { list, cur, picks, review, palette, snoozeFor, openReview, sign, choose, pickAndGo, pickAll, doSnooze, skip };
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const k = keyState.current;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette((v) => !v); return; }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (k.palette) return;
      if (k.review) {
        // A held-down Enter from opening the review doesn't also sign.
        if (e.key === 'Enter' && !e.repeat) { e.preventDefault(); k.sign(); }
        return;
      }
      if (typing()) {
        const el = document.activeElement as HTMLElement;
        if (e.key === 'Escape') el.blur();
        // Enter in the notes box opens the review, like Enter anywhere else.
        else if (e.key === 'Enter' && !e.shiftKey && el.dataset.field === 'notes' && k.picks.size) { e.preventDefault(); el.blur(); k.openReview(); }
        return;
      }
      if (k.snoozeFor) {
        e.preventDefault();
        const kinds: Record<string, SnoozeKind> = { 1: 'hour', 2: 'tomorrow', 3: 'progress' };
        if (kinds[e.key]) k.doSnooze(k.snoozeFor, kinds[e.key]);
        else setSnoozeFor(null);
        return;
      }
      const a = keyAction(e.key, e.shiftKey, { list: k.list, cur: k.cur, picks: k.picks });
      const i = k.list[k.cur];
      if (a.type === 'none') return;
      e.preventDefault();
      if (a.type === 'move') { setCur(a.to); focusCard(k.list[a.to]?.id); }
      else if (a.type === 'pick' && i) k.choose(i.id, a.n);
      else if (a.type === 'review') k.openReview();
      else if (a.type === 'skip' && i) k.skip(i.id);
      else if (a.type === 'evidence' && i) {
        setOpenEv((s) => { const n = new Set(s); if (n.has(i.id)) n.delete(i.id); else n.add(i.id); return n; });
      } else if (a.type === 'focus' && i) {
        cards.current.get(i.id)?.querySelector<HTMLElement>(`[data-field="${a.field}"]`)?.focus();
      } else if (a.type === 'take') k.pickAndGo(recommended(i));
      else if (a.type === 'usual') k.pickAndGo(usual(i));
      else if (a.type === 'takeAll') k.pickAll();
      else if (a.type === 'snooze' && i) setSnoozeFor(i.id);
      else if (a.type === 'zen') setZen((z) => !z);
      else if (a.type === 'group') setGroup((g) => nextGroup(g));
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [focusCard]);

  const commands: Command[] = useMemo(() => {
    const c: Command[] = [
      { id: 'sample', group: 'View', label: sample ? 'Leave the sample view' : 'Sample view: a made-up queue for showing the app', run: toggleSample },
      { id: 'take-all', group: 'Answer', label: 'Take every recommendation and review', hint: '⇧A', run: pickAll },
      { id: 'review', group: 'Answer', label: `Sign ${picks.size} picked`, hint: '↵', run: openReview },
      { id: 'zen', group: 'View', label: zen ? 'Leave focus mode' : 'Focus mode: one card at a time', hint: 'f', run: () => setZen((z) => !z) },
      { id: 'group-none', group: 'View', label: 'Show the queue in rank order', run: () => setGroup('none') },
      { id: 'group-worker', group: 'View', label: 'Group by worker', run: () => setGroup('worker') },
      { id: 'group-area', group: 'View', label: 'Group by area', run: () => setGroup('area') },
      { id: 'snoozed', group: 'View', label: showSnoozed ? 'Hide snoozed decisions' : `Show snoozed decisions (${snoozedCount})`, run: () => setShowSnoozed((v) => !v) },
      { id: 'unsnooze', group: 'View', label: 'Wake every snoozed decision', run: () => setSnoozes({}) },
    ];
    if (!sample && (signHere || S?.trust.enrolled)) c.push({ id: 'test', group: 'Key', label: 'Test the signing key', run: () => { if (signHere) testAppKey(); else handOff({ v: 1, action: 'test', back: isApp ? 'app' : 'web' }); } });
    if (isApp) c.push({ id: 'browser', group: 'App', label: 'Open the queue in your browser', run: () => { window.dqApp?.openExternal(window.location.origin + '/'); } });
    for (const i of S?.open || []) {
      c.push({ id: 'go-' + i.id, group: 'Jump', label: i.title + ' · ' + i.worker.name, run: () => { if (isSnoozed(i.id)) setShowSnoozed(true); setTimeout(() => jumpTo(i.id), 0); } });
    }
    return c;
  }, [sample, toggleSample, pickAll, openReview, picks.size, zen, showSnoozed, snoozedCount, signHere, S, isApp, handOff, jumpTo, isSnoozed]); // eslint-disable-line react-hooks/exhaustive-deps

  const restart = async () => {
    if (!window.dqApp) return;
    setRestarting(true);
    await window.dqApp.restartServer();
    setTimeout(() => { setRestarting(false); refresh(); }, 1500);
  };

  const outward = list.filter((i) => i.risk === 'outward').length;

  const renderCard = (i: typeof list[number], large: boolean) => {
    const n = list.indexOf(i);
    const sn = snoozes[i.id];
    return (
      <div key={i.id}>
        {isSnoozed(i.id) && sn && (
          <p className="mb-1 text-xs text-muted-foreground">
            Snoozed {snoozeLabel(sn)}.{' '}
            <button type="button" className="text-primary hover:underline" onClick={() => setSnoozes((m) => { const x = { ...m }; delete x[i.id]; return x; })}>Wake it</button>
          </p>
        )}
        <DecisionCard
          ref={(el) => { if (el) cards.current.set(i.id, el); else cards.current.delete(i.id); }}
          item={i}
          n={n}
          total={list.length}
          current={n === cur}
          pick={picks.get(i.id)}
          note={notes.get(i.id) || ''}
          text={texts.get(i.id)}
          evidenceOpen={openEv.has(i.id) || large}
          isApp={isApp}
          onSelect={() => setCur(n)}
          onPick={(k) => { setCur(n); choose(i.id, k); }}
          onNote={(v) => setNotes((m) => new Map(m).set(i.id, v))}
          onText={(v) => setTexts((m) => new Map(m).set(i.id, v))}
          onToggleEvidence={(o) => setOpenEv((s) => { const x = new Set(s); if (o) x.add(i.id); else x.delete(i.id); return x; })}
          onOpenLink={(url) => window.dqApp?.openExternal(url)}
          bars={bars.get(i.id)}
          snoozeOpen={snoozeFor === i.id}
          onSnooze={(kind) => doSnooze(i.id, kind)}
          onCloseSnooze={() => setSnoozeFor(null)}
          large={large}
        />
      </div>
    );
  };
  const t = S?.trust;

  return (
    <div className="min-h-screen min-w-0 overflow-x-clip pb-20">
      {sample && <SampleWash />}
      {/* In the app the window buttons sit at the top left, so the header keeps 80px clear for them. */}
      <header data-testid="header" className={cn('sticky top-0 z-10 border-b bg-background/95 backdrop-blur', isApp && 'app-drag pl-20')}>
        <div className="mx-auto flex h-14 min-w-0 max-w-[1440px] items-center gap-3 px-6">
          <h1 className="shrink-0 text-xl font-semibold tracking-tight">Decisions</h1>
          {S && <Badge variant="solid" className="shrink-0" aria-label="Open decisions">{list.length} open</Badge>}
          <span className="min-w-0 truncate text-[13px] text-muted-foreground">
            {[outward ? `${outward} outward` : '', picks.size ? `${picks.size} picked` : ''].filter(Boolean).join(' · ')}
          </span>
          <span className="flex-1" />
          <Button variant={sample ? 'outline' : 'ghost'} size="sm" className="shrink-0" onClick={toggleSample} data-testid="sample-toggle">
            {sample ? 'Leave sample view' : 'Sample view'}
          </Button>
          {!sample && t?.enrolled && t.pinned && (
            <span className="hidden min-w-0 truncate text-xs text-muted-foreground lg:inline">
              {signHere ? `App key ${native?.fingerprint} pinned` : `Passkey ${t.fingerprint} pinned`}
            </span>
          )}
          {!sample && (signHere || t?.enrolled) && (
            <Button variant="ghost" size="sm" className="shrink-0" onClick={() => (signHere ? testAppKey() : handOff({ v: 1, action: 'test', back: isApp ? 'app' : 'web' }))}>Test key</Button>
          )}
        </div>
      </header>

      <div className="mx-auto max-w-[1440px] space-y-3 px-6 pt-4">
        {sample && (
          <Card role="status" data-testid="sample-banner" className="flex flex-wrap items-center gap-3 border-primary/40 p-4 text-[13px]">
            <span className="flex-1">
              <strong className="font-medium">Sample view.</strong> These decisions are made up, so pick and sign as much as you like. Nothing is saved and no worker hears about it.{' '}
              {real ? `Your ${plural(real.open.length, 'real decision')} ${real.open.length === 1 ? 'is' : 'are'} untouched and waiting.` : 'Your real decisions are untouched.'}
            </span>
            <Button size="sm" variant="outline" onClick={toggleSample}>Back to my queue</Button>
          </Card>
        )}
        {!sample && down && (
          <Card role="alert" className="flex flex-wrap items-center gap-3 border-destructive/40 p-4 text-[13px]">
            <span>Can't reach the queue server at {window.location.host || 'localhost:4747'} ({down}). Agents can't ask or read answers until it's back.</span>
            {isApp && <Button size="sm" variant="outline" onClick={restart} disabled={restarting}>{restarting ? 'Restarting' : 'Restart server'}</Button>}
          </Card>
        )}
        {!sample && isApp && native && <AppKeyCard native={native} message={keyMsg} busy={busy} onSetup={setupKey} onTest={testAppKey} />}
        {t && !t.enrolled && (
          <Card className="flex flex-wrap items-center gap-3 p-4 text-[13px]">
            <span className="flex-1"><strong className="font-medium">Set up a passkey first.</strong> Answers are signed with a passkey so agents can tell they came from you.</span>
            <Button size="sm" onClick={() => handOff({ v: 1, action: 'enroll', back: isApp ? 'app' : 'web' })}>Set up a passkey</Button>
          </Card>
        )}
        {t && t.enrolled && !t.pinned && (
          <Card className="space-y-2 border-warning/40 p-4 text-[13px]">
            <p><strong className="font-medium">Key {t.fingerprint} isn't pinned yet.</strong> Pinning is optional. Press Test key. If it passes, run this in your own terminal so no agent can swap the key:</p>
            <pre className="overflow-x-auto rounded-sm bg-muted p-2 font-mono text-xs">{t.pin_command}</pre>
          </Card>
        )}
        {S && S.blocked.length > 0 && (
          <details className="text-[13px] text-muted-foreground">
            <summary className="cursor-pointer select-none">{plural(S.blocked.length, 'worker')} blocked with nothing in the queue</summary>
            <ul className="mt-1 list-disc pl-5">{S.blocked.map((w) => <li key={w.job || w.name}>{w.name}</li>)}</ul>
          </details>
        )}
        {waiting && (
          <Card role="status" className="p-4 text-[13px]">
            {isApp ? 'Waiting for your passkey in the browser. This clears once the answers are saved.' : 'Waiting for the signature.'}
          </Card>
        )}
        {keyMsg && signHere && !keyMsg.ok && (
          <Card role="status" className="p-4 text-[13px] text-destructive">
            {keyMsg.text}
          </Card>
        )}
      </div>

      <main className="mx-auto grid max-w-[1440px] grid-cols-1 gap-8 px-6 pt-4 min-[1100px]:grid-cols-[minmax(0,1fr)_380px]">
        <section aria-labelledby="h-queue" className="min-w-0">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <div>
              <h2 id="h-queue" className="mb-1 text-2xl font-semibold tracking-tight">Waiting on you</h2>
              <p className="text-[13px] text-muted-foreground">Ranked. The ones holding up the most progress bars come first.</p>
            </div>
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <button type="button" className="hover:text-foreground" onClick={() => setGroup((g) => nextGroup(g))} data-testid="group-toggle">
                {group === 'none' ? 'Rank order' : group === 'worker' ? 'By worker' : 'By area'} <Kbd>g</Kbd>
              </button>
              {snoozedCount > 0 && (
                <button type="button" className="hover:text-foreground" onClick={() => setShowSnoozed((v) => !v)} data-testid="snoozed-toggle">
                  {showSnoozed ? 'Hide' : 'Show'} {snoozedCount} snoozed
                </button>
              )}
            </div>
          </div>
          {!S && !down && <p className="text-[13px] text-muted-foreground">Loading.</p>}
          {S && <div className="mb-3"><JustAnswered signed={signed} log={S.log} now={now} clear={list.length === 0} /></div>}
          {S && list.length === 0 && !signed.length && (
            <Card className="p-8 text-center">
              <p className="font-medium">Nothing waiting on you</p>
              <p className="mt-1 text-[13px] text-muted-foreground">
                {snoozedCount ? `${snoozedCount} snoozed. ` : ''}When a worker asks something, it shows up here within a few seconds.
              </p>
            </Card>
          )}
          {zen && list[cur] ? (
            <div data-testid="focus-mode">
              <div className="mb-3 flex items-center gap-3 text-xs text-muted-foreground">
                <span>Focus · {cur + 1} of {list.length}</span>
                {S?.progress?.day && <span className="w-40"><Cells pct={S.progress.day.pct} /></span>}
                <span className="flex-1" />
                <span>Press <Kbd>f</Kbd> to see them all</span>
              </div>
              {renderCard(list[cur], true)}
            </div>
          ) : (
            <div className="space-y-8">
              {groups.map((g) => (
                <div key={g.key}>
                  {g.label && <h3 className="mb-3 text-xs font-medium text-muted-foreground" data-testid="group-label">{g.label} · {g.items.length}</h3>}
                  {/* Two-column masonry. Cards alternate left,
                      right so rank still reads across, then down. */}
                  {twoCols ? (
                    <div className="grid grid-cols-2 items-start gap-5" data-testid="card-grid">
                      {[0, 1].map((c) => (
                        <div key={c} className="flex min-w-0 flex-col gap-5">
                          {g.items.filter((_, k) => k % 2 === c).map((i) => renderCard(i, false))}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="flex flex-col gap-5" data-testid="card-grid">{g.items.map((i) => renderCard(i, false))}</div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        <section aria-labelledby="h-progress" className="min-[1100px]:sticky min-[1100px]:top-20 min-[1100px]:max-h-[calc(100vh-160px)] min-[1100px]:self-start min-[1100px]:overflow-y-auto">
          <h2 id="h-progress" className="mb-3 text-[13px] font-semibold uppercase tracking-wide text-muted-foreground">Progress</h2>
          {S && <ProgressPanel progress={S.progress} open={S.open} onJump={jumpTo} />}
        </section>
      </main>

      <section aria-labelledby="h-log" className="mx-auto max-w-[1440px] px-6 pt-10">
        <h2 id="h-log" className="mb-3 text-[13px] font-semibold uppercase tracking-wide text-muted-foreground">Answered</h2>
        {S && <div className="mb-4"><Timeline open={S.open} log={S.log} now={new Date(now)} /></div>}
        {S && <AnsweredLog state={S} />}
      </section>

      <footer className="fixed inset-x-0 bottom-0 border-t bg-background/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center gap-4 px-6">
          <p className="hidden min-w-0 flex-1 items-center gap-1.5 overflow-hidden whitespace-nowrap text-xs text-muted-foreground md:flex" aria-label="Keyboard shortcuts">
            <Kbd>a</Kbd> take recommended <Kbd>⇧A</Kbd> all <Kbd>j</Kbd><Kbd>k</Kbd> move <Kbd>1</Kbd>–<Kbd>4</Kbd> pick <Kbd>z</Kbd> snooze <Kbd>f</Kbd> focus <Kbd>⌘K</Kbd> more
          </p>
          <span className="flex-1 md:hidden" />
          <Button className="shrink-0" onClick={openReview} disabled={picks.size === 0 || !(t?.enrolled || signHere)}>
            {sample ? `Sign ${picks.size} (sample)` : signHere ? `Sign ${picks.size} with Touch ID` : `Sign ${picks.size} with your passkey`} <Kbd className="border-primary-foreground/30 bg-transparent text-primary-foreground">enter</Kbd>
          </Button>
        </div>
      </footer>

      <CommandPalette open={palette} commands={commands} onClose={() => setPalette(false)} />

      <ReviewDialog
        open={review}
        picks={staged}
        items={S?.open || []}
        mode={sample ? 'sample' : signHere ? 'here' : isApp ? 'browser' : 'web'}
        error={reviewErr}
        busy={busy}
        onCancel={() => setReview(false)}
        onSign={sign}
        onBrowser={signHere && !sample ? signInBrowser : undefined}
      />
    </div>
  );
}
