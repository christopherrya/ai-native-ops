// Pure helpers for the queue view: order, labels, the signing hand-off and
// what each key does. Kept out of the components so they can be tested alone.
import type { Item, Pick } from './types';

export const answerable = (i: Item) => i.mode === 'queue' || i.mode === 'sealed' || i.mode === 'touchid';
export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
export const urgencyOf = (i: Item) => (i.rank && i.rank.urgency) || i.urgency;

// Open items in server order (most bars blocked first), skipped ones last.
export function order(open: Item[], skipped: string[]): Item[] {
  const front = open.filter((i) => !skipped.includes(i.id));
  const back = skipped.map((id) => open.find((i) => i.id === id)).filter((i): i is Item => !!i);
  return [...front, ...back];
}

const KINDS: Record<string, string> = {
  ticket: 'Ticket update',
  'chat-draft': 'Chat draft, you send it',
  'email-draft': 'Email draft, you send it',
  'crm-write': 'CRM write',
  import: 'Production import',
  tool: 'Tool change',
  spend: 'Spend',
  launch: 'Launch',
};
export function riskLabel(i: Pick_<Item, 'risk' | 'kind'>): string {
  if (i.risk === 'read-only') return 'Read only';
  if (i.risk === 'reversible') return 'Reversible';
  return 'Outward: ' + (KINDS[i.kind || ''] || i.kind || 'other');
}
type Pick_<T, K extends keyof T> = { [P in K]: T[P] };

export const URGENCY: Record<string, string> = { now: 'Now', today: 'Today', week: 'This week', whenever: 'Whenever' };

export function dueText(due: string | undefined, now = new Date()): { text: string; late: boolean } | null {
  if (!due) return null;
  const d = new Date(due);
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (d < now) return { text: 'Overdue since ' + d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ', ' + time, late: true };
  if (d.toDateString() === now.toDateString()) return { text: 'Due today ' + time, late: false };
  return { text: 'Due ' + d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }) + ', ' + time, late: false };
}

export const when = (t: string) => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

// 20 cells, one per 5%, the same bar `dq progress` prints.
export const cellsOn = (pct: number) => Math.max(0, Math.min(20, Math.round(pct / 5)));

// The signing page (public/sign.html) reads its job from the URL fragment, so
// nothing about the picks reaches the server until /api/prepare.
export type Job = { v: 1; action: 'sign'; picks: Pick[]; back: 'app' | 'web' } | { v: 1; action: 'enroll' | 'test'; back: 'app' | 'web' };

function toB64u(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function fromB64u(s: string): string {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}
export const signHash = (job: Job) => '#job=' + toB64u(JSON.stringify(job));
export const signUrl = (job: Job) => '/sign.html' + signHash(job);

export function buildPicks(
  open: Item[],
  picks: Map<string, number>,
  notes: Map<string, string>,
  texts: Map<string, string>,
): Pick[] {
  const out: Pick[] = [];
  for (const [id, choice] of picks) {
    const i = open.find((x) => x.id === id);
    if (!i) continue;
    const p: Pick = { id, choice, item_hash: i.item_hash, notes: (notes.get(id) || '').trim() };
    if (texts.has(id) && texts.get(id) !== i.text) p.edited_text = texts.get(id);
    out.push(p);
  }
  return out;
}

// What a key press does. Same keys as the old page.
export type Action =
  | { type: 'move'; to: number }
  | { type: 'pick'; n: number }
  | { type: 'review' }
  | { type: 'skip' }
  | { type: 'evidence' }
  | { type: 'focus'; field: 'notes' | 'text' }
  | { type: 'take' }
  | { type: 'takeAll' }
  | { type: 'usual' }
  | { type: 'snooze' }
  | { type: 'zen' }
  | { type: 'group' }
  | { type: 'none' };

export interface KeyContext {
  list: Item[];
  cur: number;
  picks: Map<string, number>;
}

export function keyAction(key: string, shift: boolean, ctx: KeyContext): Action {
  const { list, cur, picks } = ctx;
  const i = list[cur];
  if (key === 'A' || (key === 'a' && shift)) return { type: 'takeAll' };
  if (key === 'a' && i) return { type: 'take' };
  if (key === 'u' && i) return { type: 'usual' };
  if (key === 'z' && i) return { type: 'snooze' };
  if (key === 'f') return { type: 'zen' };
  if (key === 'g') return { type: 'group' };
  if (key === 'j') return { type: 'move', to: Math.min(Math.max(list.length - 1, 0), cur + 1) };
  if (key === 'k') return { type: 'move', to: Math.max(0, cur - 1) };
  if (i && /^[1-4]$/.test(key)) return { type: 'pick', n: Number(key) };
  // Enter opens the review as soon as anything is picked; a second Enter in
  // the review signs. No reaching for the Sign button.
  if (key === 'Enter') return picks.size ? { type: 'review' } : { type: 'none' };
  if (key === 's' && i) return { type: 'skip' };
  if (key === 'v' && i) return { type: 'evidence' };
  if (key === 'n' && i) return { type: 'focus', field: 'notes' };
  if (key === 'e' && i) return { type: 'focus', field: 'text' };
  return { type: 'none' };
}
