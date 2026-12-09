import type { Item, LogRow } from '@/lib/types';
import { dayTimeline, minutes } from '@/lib/flow';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';

// Today at a glance: one thin line per decision, from when the worker asked
// to when you answered. Lines still running are decisions still waiting.
export function Timeline({ open, log, now }: { open: Item[]; log: LogRow[]; now: Date }) {
  const d = dayTimeline(open, log, now);
  if (!d.spans.length) return null;
  const span = Math.max(1, d.to - d.from);
  const x = (t: number) => `${(Math.min(Math.max(t, d.from), d.to) - d.from) / span * 100}%`;
  const hours: number[] = [];
  const h = new Date(d.from);
  h.setMinutes(0, 0, 0);
  for (let t = h.getTime() + 3600000; t < d.to; t += 3600000) hours.push(t);
  const step = Math.ceil(hours.length / 8) || 1;
  const rows = d.spans.slice(-14);

  const summary = [
    d.answered ? `${d.answered} answered today` : 'Nothing answered yet today',
    d.avgWaitMin !== null ? `workers waited ${minutes(d.avgWaitMin)} on average` : '',
    d.open ? `${d.open} still waiting, the longest for ${minutes(d.longestOpenMin!)}` : 'nothing waiting',
  ].filter(Boolean).join(', ') + '.';

  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Today</h3>
        <p className="text-[13px] text-muted-foreground" data-testid="timeline-summary">{summary}</p>
      </div>
      <div className="relative mt-3" role="img" aria-label={summary}>
        <div className="space-y-1">
          {rows.map((s) => (
            <div key={s.id} className="relative h-1.5" title={`${s.title} · ${s.worker}${s.end ? ` · waited ${minutes(Math.round((s.end - s.start) / 60000))}` : ' · still waiting'}`}>
              <span
                data-state={s.end ? 'answered' : 'open'}
                className={cn('absolute top-0 h-1.5 rounded-full', s.end ? 'bg-primary' : 'bg-warning/70')}
                style={{ left: x(s.start), width: `max(6px, calc(${x(s.end ?? d.to)} - ${x(s.start)}))` }}
              />
              {s.pickedUp && <span className="absolute top-0 h-1.5 w-0.5 bg-foreground" style={{ left: x(s.pickedUp) }} />}
            </div>
          ))}
        </div>
        <div className="relative mt-2 h-4 text-[11px] tabular-nums text-muted-foreground">
          {hours.filter((_, n) => n % step === 0).map((t) => (
            <span key={t} className="absolute -translate-x-1/2" style={{ left: x(t) }}>
              {new Date(t).toLocaleTimeString([], { hour: 'numeric' })}
            </span>
          ))}
        </div>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        Blue: answered. Amber: still waiting on you. A dark tick marks when the worker picked up your answer.
      </p>
    </Card>
  );
}
