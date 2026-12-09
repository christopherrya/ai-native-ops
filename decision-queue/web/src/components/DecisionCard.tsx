import { forwardRef } from 'react';
import type { Item } from '@/lib/types';
import { answerable, dueText, plural, riskLabel, URGENCY, urgencyOf } from '@/lib/queue';
import { Card } from '@/components/ui/card';
import { Input, Textarea } from '@/components/ui/input';
import { Kbd } from '@/components/ui/kbd';
import { cn } from '@/lib/utils';
import type { SnoozeKind } from '@/lib/flow';

interface Props {
  item: Item;
  n: number;
  total: number;
  current: boolean;
  pick?: number;
  note: string;
  text?: string;
  evidenceOpen: boolean;
  isApp: boolean;
  onSelect(): void;
  onPick(n: number): void;
  onNote(v: string): void;
  onText(v: string): void;
  onToggleEvidence(open: boolean): void;
  onOpenLink(url: string): void;
  // Faster answering: bars held up, snooze, focus.
  bars?: { label: string; pct: number }[];
  snoozeOpen?: boolean;
  onSnooze?(kind: SnoozeKind): void;
  onCloseSnooze?(): void;
  large?: boolean;
}

const safeLink = (l: string) => /^(https?|slack):\/\//i.test(l);

// One decision as a testimonial-style card: the worker in the
// header, the question in the body beside a thin rule, the recommendation,
// what it holds up and the evidence link in the footer.
export const DecisionCard = forwardRef<HTMLElement, Props>(function DecisionCard(p, ref) {
  const { item: i } = p;
  const due = dueText(i.due);
  const urgency = urgencyOf(i);
  const ev = i.evidence;
  const evParts = [
    ev.images.length ? plural(ev.images.length, 'image') : '',
    ev.files.length ? plural(ev.files.length, 'file') : '',
    ev.links.length ? plural(ev.links.length, 'link') : '',
  ].filter(Boolean);
  if (ev.text && !evParts.length) evParts.push('note');
  const hasEvidence = evParts.length > 0;
  const outward = i.risk === 'outward';
  const canAnswer = answerable(i);
  const recOpt = i.recommended ? i.options[i.recommended - 1] : undefined;

  const subtitle: { text: string; tone?: string }[] = [
    { text: i.area },
    { text: URGENCY[urgency] || urgency, tone: urgency === 'now' ? 'text-destructive' : undefined },
  ];
  if (due) subtitle.push({ text: due.text, tone: due.late ? 'text-destructive' : undefined });
  if (outward) subtitle.push({ text: riskLabel(i), tone: 'text-warning' });

  const link = (href: string, label: string) =>
    p.isApp ? (
      <button type="button" className="text-left text-primary underline-offset-4 hover:underline break-all" onClick={(e) => { e.stopPropagation(); p.onOpenLink(href); }}>
        {label}
      </button>
    ) : (
      <a className="text-primary underline-offset-4 hover:underline break-all" href={href} target="_blank" rel="noopener noreferrer">{label}</a>
    );

  return (
    <Card
      ref={ref as React.Ref<HTMLDivElement>}
      role="article"
      aria-current={p.current ? 'true' : undefined}
      aria-label={i.title}
      data-id={i.id}
      onClick={p.onSelect}
      className={cn(
        'min-w-0 scroll-mt-20 rounded-2xl bg-muted/70 p-6 transition-colors',
        p.large && 'p-8',
        p.current ? 'border-primary ring-1 ring-primary' : 'hover:border-muted-foreground/40',
        p.pick && !p.current && 'border-primary/50',
      )}
    >
      {/* Header: who is asking, the area and how soon. */}
      <div className="flex items-center gap-3">
        <Avatar label={initials(i.worker.name)} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium" title={i.worker.name}>{i.worker.name}</p>
          <p className="truncate text-[13px] text-muted-foreground" data-testid="subtitle">
            {subtitle.map((x, k) => <span key={k}>{k ? ' · ' : ''}<span className={x.tone}>{x.text}</span></span>)}
          </p>
        </div>
        <span className="shrink-0 self-start text-xs text-muted-foreground">{p.n + 1} of {p.total}</span>
      </div>

      {/* Body: the title and question beside a thin rule with an icon on it. */}
      <div className="relative mt-5 pl-7">
        <span aria-hidden="true" className="absolute top-2 bottom-1 left-[8px] w-px bg-border" />
        <span aria-hidden="true" className="absolute top-1 left-0 grid size-[17px] place-items-center rounded-full border bg-background text-muted-foreground">
          <QuestionIcon />
        </span>
        <h3 className={cn('font-medium tracking-tight', p.large ? 'text-2xl leading-8' : 'text-lg leading-7')}>{i.title}</h3>
        <p className={cn('mt-1.5 text-muted-foreground', p.large ? 'text-lg leading-7' : 'text-[15px] leading-6')}>{i.question}</p>
      </div>

      {i.history && i.history.choice !== null && i.history.times >= 2 && canAnswer && (
        <p className="mt-4 text-xs text-muted-foreground" data-testid="history">
          You picked <span className="text-foreground">{i.history.label}</span> the last {i.history.times} times this was asked. Press <Kbd>u</Kbd> to pick it again.
        </p>
      )}
      {p.snoozeOpen && (
        <div role="menu" aria-label="Snooze" className="mt-4 flex flex-wrap items-center gap-2 rounded-lg border bg-background p-2 text-[13px]" onClick={(e) => e.stopPropagation()}>
          <span className="text-muted-foreground">Snooze</span>
          <button type="button" role="menuitem" className="rounded-sm px-2 py-1 hover:bg-accent" onClick={() => p.onSnooze?.('hour')}><Kbd>1</Kbd> 1 hour</button>
          <button type="button" role="menuitem" className="rounded-sm px-2 py-1 hover:bg-accent" onClick={() => p.onSnooze?.('tomorrow')}><Kbd>2</Kbd> Tomorrow 9 AM</button>
          <button type="button" role="menuitem" className="rounded-sm px-2 py-1 hover:bg-accent" onClick={() => p.onSnooze?.('progress')}><Kbd>3</Kbd> Until progress changes</button>
          <button type="button" className="ml-auto rounded-sm px-2 py-1 text-muted-foreground hover:bg-accent" onClick={() => p.onCloseSnooze?.()}><Kbd>esc</Kbd></button>
        </div>
      )}

      {((hasEvidence && p.evidenceOpen) || i.text !== undefined || outward) && (
        <div className="mt-5 space-y-3">
          {hasEvidence && p.evidenceOpen && (
            <section aria-label="Evidence" className="rounded-xl border bg-background">
              <p className="px-3 pt-2.5 text-xs font-medium text-muted-foreground">Evidence · {evParts.join(' · ')}</p>
              <div className="space-y-3 px-3 pt-2 pb-3 text-[13px]">
                {ev.images.length > 0 && (
                  <div className="grid grid-cols-2 gap-2">
                    {ev.images.map((src) => <img key={src} src={src} alt="Evidence" loading="lazy" className="rounded-sm border" />)}
                  </div>
                )}
                {ev.text && <p className="whitespace-pre-wrap">{ev.text}</p>}
                {ev.files.length > 0 && <pre className="overflow-x-auto rounded-sm bg-muted p-2 font-mono text-xs">{ev.files.join('\n')}</pre>}
                {ev.links.length > 0 && <ul className="space-y-1">{ev.links.map((l) => <li key={l}>{safeLink(l) ? link(l, l) : l}</li>)}</ul>}
              </div>
            </section>
          )}

          {(i.text !== undefined || outward) && (
            <div className="rounded-xl border bg-background p-3">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{outward ? 'Exact text' : 'Draft'}</span>
                {canAnswer && i.text !== undefined && <span className="text-xs text-muted-foreground">Edit here to change it</span>}
              </div>
              {outward && (
                <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-[13px]">
                  <dt className="text-muted-foreground">Where</dt><dd>{i.target}</dd>
                  <dt className="text-muted-foreground">Cost</dt><dd>{i.cost}</dd>
                  <dt className="text-muted-foreground">Undo</dt><dd>{i.undo}</dd>
                </dl>
              )}
              {i.text !== undefined && (
                <Textarea
                  className="mt-2"
                  aria-label="Text"
                  data-field="text"
                  value={p.text ?? i.text}
                  readOnly={!canAnswer}
                  onChange={(e) => p.onText(e.target.value)}
                  onClick={(e) => e.stopPropagation()}
                />
              )}
              {i.link && safeLink(i.link) && <div className="mt-2 text-[13px]">{link(i.link, 'Open ' + (i.target || 'the link') + ' to send it')}</div>}
            </div>
          )}
        </div>
      )}

      <div className="mt-5">
        {canAnswer ? (
          <>
            <div className="grid gap-2" role="group" aria-label="Options">
              {i.options.map((o, k) => {
                const on = p.pick === k + 1;
                const rec = i.recommended === k + 1;
                return (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={on}
                    onClick={(e) => { e.stopPropagation(); p.onPick(k + 1); }}
                    className={cn(
                      'flex w-full items-start gap-3 rounded-lg border px-3 py-2 text-left text-sm transition-colors',
                      on ? 'border-primary bg-primary-soft' : 'bg-background hover:border-muted-foreground/40',
                    )}
                  >
                    <Kbd className={cn('mt-0.5', on && 'border-primary text-primary')}>{k + 1}</Kbd>
                    <span className="min-w-0 flex-1">
                      {o.label}
                      {o.detail && <span className="mt-0.5 block text-xs text-muted-foreground">{o.detail}</span>}
                    </span>
                    {rec && <span className="mt-0.5 shrink-0 text-xs text-muted-foreground">Recommended</span>}
                  </button>
                );
              })}
            </div>
            <Input
              className="mt-2 bg-background"
              placeholder="Notes for the worker (optional)"
              aria-label="Notes"
              data-field="notes"
              value={p.note}
              onChange={(e) => p.onNote(e.target.value)}
              onClick={(e) => e.stopPropagation()}
            />
            {i.mode === 'touchid' && (
              <p className="mt-2 text-xs text-muted-foreground" data-testid="touchid-only">
                Your answer approves this only when you sign with Touch ID in the Mac app. A browser passkey signature doesn't count.
              </p>
            )}
          </>
        ) : (
          <p className="rounded-lg border bg-background px-3 py-2 text-[13px] text-muted-foreground">
            You approve this one in the agent's own session, not here: <code className="font-mono text-foreground">{i.worker.job || i.worker.name}</code>
          </p>
        )}
      </div>

      {/* Footer: what we'd pick, what it holds up, and the evidence. */}
      {(recOpt || i.blocks > 0 || (p.bars && p.bars.length > 0) || hasEvidence) && (
        <div className="mt-5 flex items-start gap-3 border-t pt-4">
          {recOpt && <Avatar label={String(i.recommended)} small title="Recommended option" />}
          <div className="min-w-0 flex-1">
            {recOpt && (
              <p className="text-[13px]" data-testid="recommended">
                <span className="font-medium">{recOpt.label}</span>
                <span className="text-muted-foreground"> · recommended</span>
              </p>
            )}
            {i.blocks > 0 && (
              <p className="mt-0.5 text-xs text-muted-foreground"><span title={'Open under ' + plural(i.blocks, 'progress bar')}>Blocks {plural(i.blocks, 'bar')}</span></p>
            )}
            {p.bars && p.bars.length > 0 && (
              <p className="mt-0.5 text-xs text-muted-foreground" data-testid="holds-up">
                Holds up: {p.bars.map((b, n) => <span key={n}>{n ? ', ' : ''}<span className="text-foreground">{b.label}</span> ({b.pct}%)</span>)}
              </p>
            )}
          </div>
          {hasEvidence && (
            <button
              type="button"
              aria-expanded={p.evidenceOpen}
              className="shrink-0 pt-0.5 text-xs text-muted-foreground hover:text-foreground"
              onClick={(e) => { e.stopPropagation(); p.onToggleEvidence(!p.evidenceOpen); }}
            >
              {p.evidenceOpen ? 'Hide evidence' : 'Evidence ↗'}
            </button>
          )}
        </div>
      )}
    </Card>
  );
});

// Initials from the worker name, skipping ticket ids like ABC-123.
export function initials(name: string): string {
  const words = name.split(/\s+/).filter((w) => w && !/^[A-Z]+-\d+$/.test(w) && /[A-Za-z]/.test(w[0]));
  const s = words.slice(0, 2).map((w) => w[0].toUpperCase()).join('');
  return s || name.slice(0, 1).toUpperCase() || '?';
}

function Avatar({ label, small, title }: { label: string; small?: boolean; title?: string }) {
  return (
    <span
      aria-hidden="true"
      title={title}
      className={cn(
        'grid shrink-0 place-items-center rounded-full border bg-background font-medium text-muted-foreground',
        small ? 'size-7 text-xs' : 'size-10 text-sm',
      )}
    >
      {label}
    </span>
  );
}

function QuestionIcon() {
  return (
    <svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5.5 5.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.5V10" />
      <circle cx="8" cy="13" r=".6" fill="currentColor" />
    </svg>
  );
}
