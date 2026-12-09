import type { LogRow } from '@/lib/types';
import { ago } from '@/lib/flow';
import { Card } from '@/components/ui/card';

export interface Signed { id: string; title: string; choice: string; worker: string; at: number }

// What you signed in this window, and whether each worker has read it yet.
// When the queue is empty it becomes the "All clear" card.
export function JustAnswered({ signed, log, now, clear }: { signed: Signed[]; log: LogRow[]; now: number; clear: boolean }) {
  if (!signed.length) return null;
  const pickedUp = (id: string) => {
    const r = log.find((x) => x.id === id);
    return r && r.picked_up_at ? Date.parse(r.picked_up_at) : null;
  };
  const read = signed.filter((s) => pickedUp(s.id)).length;
  return (
    <Card className="p-4" data-testid="just-answered">
      {clear ? (
        <>
          <p className="text-base font-semibold">All clear</p>
          <p className="mt-0.5 text-[13px] text-muted-foreground">
            You answered {signed.length === 1 ? '1 decision' : `${signed.length} decisions`}.{' '}
            {read === signed.length ? 'Every worker has its answer.' : `${read} of ${signed.length} workers have read theirs so far.`}
          </p>
        </>
      ) : (
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Just answered</p>
      )}
      <ul className="mt-3 space-y-1.5">
        {signed.map((s) => {
          const at = pickedUp(s.id);
          return (
            <li key={s.id} className="flex items-baseline gap-2 text-[13px]">
              <span className={at ? 'text-primary' : 'text-muted-foreground'} aria-hidden="true">{at ? '●' : '○'}</span>
              <span className="min-w-0 flex-1 truncate" title={s.title}>{s.title} <span className="text-muted-foreground">· {s.choice}</span></span>
              <span className="shrink-0 text-xs text-muted-foreground" data-testid={'pickup-' + s.id}>
                {at ? `${s.worker} picked it up ${ago(at, now)}` : `waiting for ${s.worker} to read it`}
              </span>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
