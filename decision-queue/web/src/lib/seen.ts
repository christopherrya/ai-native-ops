import { useEffect, useRef, useState } from 'react';

// Remembers the last value you saw for each progress bar, in this window's
// storage, so a bar that went up since then animates from the old value.
const KEY = 'dq-seen-progress';

function readAll(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; }
}
function write(key: string, pct: number) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...readAll(), [key]: pct })); } catch { /* not kept */ }
}

// Returns where the bar should animate from. Equal to pct when there is
// nothing to show: first sight, no change, or the bar went down.
export function useRise(key: string, pct: number): { from: number; rose: boolean; run: number } {
  const [state, setState] = useState(() => {
    const seen = readAll()[key];
    return { from: seen !== undefined && pct > seen ? seen : pct, run: 0 };
  });
  const last = useRef(pct);
  useEffect(() => {
    if (pct !== last.current) {
      const prev = last.current;
      last.current = pct;
      setState((s) => ({ from: pct > prev ? prev : pct, run: s.run + 1 }));
    }
    write(key, pct);
  }, [key, pct]);
  return { from: state.from, rose: state.from < pct, run: state.run };
}

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// Counts a number up from `from` to `to` over about a second.
export function useCountUp(from: number, to: number, run: number, ms = 1000): number {
  const [n, setN] = useState(from);
  useEffect(() => {
    if (from >= to || reduced() || typeof requestAnimationFrame !== 'function') { setN(to); return; }
    let raf = 0;
    const start = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / ms);
      const eased = 1 - Math.pow(1 - k, 3);
      setN(from + (to - from) * eased);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    setN(from);
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [from, to, run, ms]);
  return n;
}
