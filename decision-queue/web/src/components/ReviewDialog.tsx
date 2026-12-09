import { useEffect, useRef } from 'react';
import type { Item, Pick } from '@/lib/types';
import { riskLabel } from '@/lib/queue';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/kbd';

// Styled like shadcn's Dialog but built on the native <dialog>, so no script
// injects styles into the page (the server's CSP allows none).
interface Props {
  open: boolean;
  picks: Pick[];
  items: Item[];
  mode: 'here' | 'browser' | 'web' | 'sample';
  error: string;
  busy: boolean;
  onCancel(): void;
  onSign(): void;
  onBrowser?(): void;
}

const LEAD = {
  here: 'Touch ID signs them here. Nothing counts until the queue checks the signature.',
  browser: 'Your browser opens to sign them with your passkey, then brings you back here.',
  web: 'The signing page opens, shows these again and asks for your passkey.',
  sample: 'This is the sample view, so nothing is signed or saved. In the real queue, your passkey signs them.',
};

export function ReviewDialog({ open, picks, items, mode, error, busy, onCancel, onSign, onBrowser }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    // jsdom has no showModal, so tests fall back to the open attribute.
    if (open && !d.open) {
      if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
    }
    if (!open && d.open) {
      if (typeof d.close === 'function') d.close(); else d.removeAttribute('open');
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="review-title"
      onCancel={(e) => { e.preventDefault(); onCancel(); }}
      className="m-auto w-[min(640px,calc(100vw-32px))] rounded-lg border bg-background p-0 text-foreground backdrop:bg-black/40"
    >
      <div className="p-5">
        <h2 id="review-title" className="text-lg font-semibold">Review {picks.length === 1 ? '1 answer' : `${picks.length} answers`}</h2>
        <p className="mt-1 text-[13px] text-muted-foreground">
          {LEAD[mode]}
        </p>
        <ul className="mt-4 max-h-[50vh] space-y-3 overflow-y-auto">
          {picks.map((p) => {
            const i = items.find((x) => x.id === p.id);
            if (!i) return null;
            return (
              <li key={p.id} className="rounded-md border p-3 text-[13px]">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-medium">{i.title}</span>
                  {i.recommended && p.choice !== i.recommended && <Badge variant="outline">Not the recommendation</Badge>}
                  {p.edited_text !== undefined && <Badge variant="outline">Text edited</Badge>}
                </div>
                <p className="mt-1">{p.choice}. {i.options[p.choice - 1]?.label}</p>
                {p.notes && <p className="mt-1 text-muted-foreground">Notes: {p.notes}</p>}
                {i.risk === 'outward' && <p className="mt-1 text-muted-foreground">{riskLabel(i)} · {i.target} · cost {i.cost}</p>}
              </li>
            );
          })}
        </ul>
        {error && <p role="alert" className="mt-3 text-[13px] text-destructive">{error}</p>}
      </div>
      <div className="flex justify-end gap-2 border-t px-5 py-3">
        {onBrowser && error && <Button variant="ghost" onClick={onBrowser} disabled={busy}>Sign in the browser instead</Button>}
        <Button variant="outline" onClick={onCancel}>Cancel <Kbd>esc</Kbd></Button>
        <Button autoFocus onClick={onSign} disabled={busy || picks.length === 0}>
          {busy ? 'Waiting for Touch ID' : mode === 'browser' ? 'Sign in the browser' : mode === 'sample' ? 'Sign (sample)' : mode === 'here' ? 'Sign with Touch ID' : 'Sign with your passkey'} <Kbd className="border-primary-foreground/30 bg-transparent text-primary-foreground">enter</Kbd>
        </Button>
      </div>
    </dialog>
  );
}
