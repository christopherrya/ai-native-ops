import { useEffect, useMemo, useRef, useState } from 'react';
import { Kbd } from '@/components/ui/kbd';
import { cn } from '@/lib/utils';

export interface Command { id: string; label: string; hint?: string; group: string; run(): void }

// Cmd+K. Type to filter, arrows to move, Enter to run, Esc to close. Built on
// the native <dialog> like the review, so nothing injects styles.
export function CommandPalette({ open, commands, onClose }: { open: boolean; commands: Command[]; onClose(): void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState('');
  const [at, setAt] = useState(0);

  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return commands.filter((c) => words.every((w) => (c.label + ' ' + c.group).toLowerCase().includes(w))).slice(0, 12);
  }, [q, commands]);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      setQ('');
      setAt(0);
      if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
      setTimeout(() => input.current?.focus(), 0);
    }
    if (!open && d.open) {
      if (typeof d.close === 'function') d.close(); else d.removeAttribute('open');
    }
  }, [open]);

  useEffect(() => { setAt(0); }, [q]);

  const run = (c: Command | undefined) => {
    if (!c) return;
    onClose();
    c.run();
  };

  return (
    <dialog
      ref={ref}
      aria-label="Commands"
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      className="mx-auto mt-[12vh] w-[min(560px,calc(100vw-32px))] rounded-lg border bg-background p-0 text-foreground backdrop:bg-black/40"
    >
      <input
        ref={input}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setAt((n) => Math.min(shown.length - 1, n + 1)); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setAt((n) => Math.max(0, n - 1)); }
          else if (e.key === 'Enter') { e.preventDefault(); run(shown[at]); }
          else if (e.key === 'Escape') { e.preventDefault(); onClose(); }
        }}
        placeholder="Jump to a decision or run a command"
        aria-label="Search commands"
        className="h-12 w-full border-b bg-transparent px-4 text-sm outline-none placeholder:text-muted-foreground"
      />
      <ul role="listbox" aria-label="Results" className="max-h-[50vh] overflow-y-auto p-1">
        {shown.length === 0 && <li className="px-3 py-6 text-center text-[13px] text-muted-foreground">Nothing matches.</li>}
        {shown.map((c, n) => (
          <li key={c.id} role="option" aria-selected={n === at}>
            <button
              type="button"
              onMouseEnter={() => setAt(n)}
              onClick={() => run(c)}
              className={cn('flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-[13px]', n === at && 'bg-accent')}
            >
              <span className="w-16 shrink-0 text-xs text-muted-foreground">{c.group}</span>
              <span className="min-w-0 flex-1 truncate">{c.label}</span>
              {c.hint && <Kbd>{c.hint}</Kbd>}
            </button>
          </li>
        ))}
      </ul>
    </dialog>
  );
}
