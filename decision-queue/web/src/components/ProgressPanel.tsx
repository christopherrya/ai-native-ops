import type { Bar, Item, Progress } from '@/lib/types';
import { cellsOn, riskLabel, when } from '@/lib/queue';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { useCountUp, useRise } from '@/lib/seen';

// 20 cells, one per 5%. Cells that are new since the last look fill in one
// after another, so a rise is easy to notice.
export function Cells({ pct, from = pct, run = 0, size = 'sm', done = false }: { pct: number; from?: number; run?: number; size?: 'sm' | 'lg'; done?: boolean }) {
  const on = cellsOn(pct);
  const was = cellsOn(from);
  return (
    <span className={cn('flex gap-0.5', done && 'dq-done')} data-done={done ? 'true' : undefined} role="img" aria-label={Math.round(pct) + '%'}>
      {Array.from({ length: 20 }, (_, k) => {
        const fresh = k >= was && k < on;
        return (
          <i
            key={fresh ? `${k}-${run}` : k}
            data-fresh={fresh ? 'true' : undefined}
            className={cn('block flex-1 rounded-[1px]', size === 'lg' ? 'h-2.5' : 'h-1.5', k < on ? 'bg-primary' : 'bg-border', fresh && 'dq-cell-fill')}
            style={fresh ? { animationDelay: `${(k - was) * 90}ms` } : done ? { animationDelay: `${k * 40}ms` } : undefined}
          />
        );
      })}
    </span>
  );
}

// The day bar: a large number that counts up when the day moves forward.
function DayRow({ bar, note, open, onJump }: { bar: Bar & { headline?: string }; note?: string; open: Item[]; onJump(id: string): void }) {
  const { from, rose, run } = useRise('day', bar.pct);
  const n = useCountUp(from, bar.pct, run);
  const done = bar.pct >= 100;
  return (
    <div className="pt-3 pb-2.5">
      <div className="flex items-end justify-between gap-3">
        <span className={cn('text-[13px] font-medium', done && 'text-primary')} data-testid="day-label">{done ? 'Day done' : 'Day'}</span>
        <span className="flex flex-col items-end">
          <span className={cn('text-4xl font-semibold leading-none tracking-tight tabular-nums', rose && 'text-primary')} aria-label={`Day ${Math.round(bar.pct)}%`}>
            {Math.round(n)}%
          </span>
          {rose && <span className="mt-1 text-xs text-primary" role="status">Up from {Math.round(from)}%</span>}
        </span>
      </div>
      <div className="mt-3"><Cells pct={bar.pct} from={from} run={run} size="lg" done={done} /></div>
      {note && <p className="mt-2 text-[13px] text-muted-foreground">{note}</p>}
      <Blocking bar={bar} open={open} onJump={onJump} />
    </div>
  );
}

function Blocking({ bar, open, onJump }: { bar: Bar; open: Item[]; onJump(id: string): void }) {
  const items = (bar.items || []).map((id) => open.find((i) => i.id === id)).filter((i): i is Item => !!i);
  if (!items.length) return null;
  return (
    <ul className="mt-1.5 space-y-1">
      {items.map((i) => (
        <li key={i.id}>
          <button type="button" onClick={() => onJump(i.id)} className="w-full truncate text-left text-xs text-primary hover:underline" title={i.title}>
            {i.title} <span className="text-muted-foreground">· {riskLabel(i)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function Row({ id, label, bar, note, open, onJump }: { id: string; label: string; bar: Bar; note?: string; open: Item[]; onJump(id: string): void }) {
  const { from, rose, run } = useRise(id, bar.pct);
  const n = useCountUp(from, bar.pct, run);
  return (
    <div className="py-2.5">
      <div className="flex items-start justify-between gap-3">
        <span className="min-w-0 break-words text-[13px] font-medium">{label}</span>
        <span className={cn('shrink-0 text-xs tabular-nums', rose ? 'font-medium text-primary' : 'text-muted-foreground')}>{Math.round(n)}%</span>
      </div>
      <div className="mt-1.5"><Cells pct={bar.pct} from={from} run={run} /></div>
      {note && <p className="mt-1 break-words text-xs text-muted-foreground">{note}</p>}
      <Blocking bar={bar} open={open} onJump={onJump} />
    </div>
  );
}

export function ProgressPanel({ progress: P, open, onJump }: { progress: Progress; open: Item[]; onJump(id: string): void }) {
  if (P.state === 'missing') {
    return (
      <Card className="p-4">
        <p className="font-medium">No progress yet</p>
        <p className="mt-1 text-[13px] text-muted-foreground">The bars fill in the next time the progress skill runs ("where are we").</p>
      </Card>
    );
  }
  if (P.state === 'error') {
    return <Card className="p-4 text-[13px] text-destructive">{P.error}</Card>;
  }
  return (
    <div className="space-y-3">
      {P.day && (
        <Card className="px-4 py-2">
          <DayRow bar={P.day} note={P.day.headline} open={open} onJump={onJump} />
          <p className={cn('pb-2 text-xs', P.stale ? 'text-warning' : 'text-muted-foreground')}>
            {P.stale ? 'Stale. ' : ''}As of {when(P.updated_at!)}. Objectives as of {when(P.objectives_at!)}.
          </p>
        </Card>
      )}
      {P.goals && P.goals.length > 0 && (
        <Card className="px-4 py-2">
          <h3 className="pt-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Today's goals</h3>
          <div className="divide-y">{P.goals.map((g) => <Row key={g.id} id={'g:' + g.id} label={g.title} bar={g} note={g.note} open={open} onJump={onJump} />)}</div>
        </Card>
      )}
      {P.objectives && P.objectives.length > 0 && (
        <Card className="px-4 py-2">
          <h3 className="pt-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Objectives</h3>
          <div className="divide-y">{P.objectives.map((o) => <Row key={o.n} id={'o:' + o.n} label={`${o.n} · ${o.name}`} bar={o} open={open} onJump={onJump} />)}</div>
        </Card>
      )}
    </div>
  );
}
