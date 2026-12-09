import { useState } from 'react';
import type { LogRow, State } from '@/lib/types';
import { when } from '@/lib/queue';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

function Corrections({ stats, week }: { stats: State['stats']; week: string }) {
  if (!stats.length) return null;
  const max = Math.max(1, ...stats.map((w) => w.answers));
  const now = stats.find((w) => w.week === week);
  return (
    <figure>
      <div className="flex h-20 items-end gap-3" role="img" aria-label="Answers and corrections per week">
        {stats.map((w) => (
          <div key={w.week} className="flex flex-1 flex-col items-center gap-1" title={`${w.week}: ${w.corrections} of ${w.answers} were corrections`}>
            <div className="flex w-full max-w-8 flex-col-reverse overflow-hidden rounded-sm bg-muted" style={{ height: Math.max(2, Math.round((w.answers / max) * 64)) }}>
              <div className="bg-primary" style={{ height: w.answers ? `${(w.corrections / w.answers) * 100}%` : 0 }} />
            </div>
            <span className="text-[11px] tabular-nums text-muted-foreground">{w.week.slice(5)}</span>
          </div>
        ))}
      </div>
      <figcaption className="mt-2 text-xs text-muted-foreground">
        Gray is every answer that week. Blue is the part where you picked against the recommendation or edited the text.
        <br />
        {now ? `This week ${now.corrections} of ${now.answers} answers were corrections.` : 'No answers yet this week.'}
      </figcaption>
    </figure>
  );
}

function correctionLabel(r: LogRow): string | null {
  if (!r.correction.length) return null;
  const edit = r.correction.includes('edit');
  const choice = r.correction.includes('choice');
  if (edit && choice) return 'Different pick, edited';
  return edit ? 'Edited' : 'Different pick';
}

export const LOG_ROWS = 15;

export function AnsweredLog({ state }: { state: State }) {
  const [all, setAll] = useState(false);
  const rows = all ? state.log : state.log.slice(0, LOG_ROWS);
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
      <Card className="divide-y">
        {state.log.length === 0 && <p className="p-4 text-[13px] text-muted-foreground">Nothing answered yet. Answers you sign show up here with their check result.</p>}
        {rows.map((r) => {
          const c = correctionLabel(r);
          return (
            <div key={r.id} className="flex items-start gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-medium" title={r.title}>{r.title}</p>
                <p className="mt-0.5 truncate text-xs text-muted-foreground">
                  {r.choice}. {r.choice_label}{r.notes ? ` · ${r.notes}` : ''} · {r.area} · {r.worker.name}
                </p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <div className="flex gap-1">
                  {c && <Badge variant="outline">{c}</Badge>}
                  <Badge variant={r.verified ? 'default' : 'danger'} title={r.reason || ''}>{r.verified ? 'Verified' : 'Not verified'}</Badge>
                </div>
                <span className="text-xs tabular-nums text-muted-foreground">{when(r.answered_at)}</span>
              </div>
            </div>
          );
        })}
        {state.log.length > LOG_ROWS && (
          <div className="px-4 py-2">
            <Button variant="ghost" size="sm" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${state.log.length}`}</Button>
          </div>
        )}
      </Card>
      <Card className="h-fit p-4">
        <h3 className="mb-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">Corrections per week</h3>
        {state.stats.length ? <Corrections stats={state.stats} week={state.week} /> : <p className="text-[13px] text-muted-foreground">No answers yet.</p>}
      </Card>
    </div>
  );
}
