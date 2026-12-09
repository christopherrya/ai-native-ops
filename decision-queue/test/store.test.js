'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { tempHome, ask } = require('./helpers');

tempHome();
const store = require('../lib/store');
const policy = require('../lib/policy');

const sealed = (over = {}) => ask({ risk: 'outward', kind: 'ticket', text: 'Done, the list is in the sheet.', target: 'ABC-123', cost: 'none', undo: 'delete the comment', ...over });

test('ask writes one valid JSON file per item and no temp files', () => {
  const item = store.createItem(ask());
  assert.match(item.id, /^q-\d{8}-[0-9a-f]{6}$/);
  const files = fs.readdirSync(store.itemsDir());
  assert.ok(files.includes(item.id + '.json'));
  assert.ok(!files.some((f) => f.endsWith('.tmp')));
  const read = store.readItem(item.id);
  assert.equal(read.title, 'Pick a name');
  assert.equal(read.status, 'open');
  assert.deepEqual(read.options, [{ label: 'Alpha' }, { label: 'Beta' }]);
});

test('ask rejects missing fields and bad values', () => {
  assert.throws(() => store.createItem(ask({ title: '' })), /title/);
  assert.throws(() => store.createItem(ask({ options: ['only one'] })), /2 to 4/);
  assert.throws(() => store.createItem(ask({ risk: 'yolo' })), /risk/);
  assert.throws(() => store.createItem(ask({ recommended: 5 })), /recommend/);
  assert.throws(() => store.createItem(ask({ due: 'not a date' })), /date/);
});

test('item ids cannot escape the items folder', () => {
  assert.throws(() => store.readItem('../../etc/passwd'), /bad item id/);
  assert.equal(store.validId('q-20261111-abc123'), true);
  assert.equal(store.validId('q-20261111-abc123/..'), false);
});

test('outward items must be sealed: exact text, target, cost, undo', () => {
  assert.throws(() => store.createItem(ask({ risk: 'outward' })), /--kind/);
  assert.throws(() => store.createItem(sealed({ text: '' })), /Missing: --text/);
  assert.throws(() => store.createItem(sealed({ cost: '', undo: '' })), /--cost, --undo/);
  assert.equal(store.createItem(sealed()).kind, 'ticket');
});

test('sending chat messages or email is refused, drafts need a link', () => {
  assert.throws(() => store.createItem(sealed({ kind: 'chat-send' })), /never send/);
  assert.throws(() => store.createItem(sealed({ kind: 'email-send' })), /email-draft/);
  assert.throws(() => store.createItem(sealed({ kind: 'chat-draft', options: [] })), /--link/);
  const d = store.createItem(sealed({ kind: 'chat-draft', options: [], recommended: 0, link: 'https://chat.example.com/c/C1', target: '#team' }));
  assert.deepEqual(d.options.map((o) => o.label), ['I sent it', 'Dropped']);
  assert.equal(d.recommended, 1);
});

test('policy: tickets, CRM writes, imports, tool changes and drafts are sealed, sends are refused, spend and launches are attach-only', () => {
  const pol = policy.loadPolicy();
  for (const kind of ['ticket', 'crm-write', 'import', 'tool', 'other', 'chat-draft', 'email-draft']) assert.equal(policy.modeFor({ risk: 'outward', kind }, pol), 'sealed', kind);
  for (const kind of ['chat-send', 'email-send']) assert.equal(policy.modeFor({ risk: 'outward', kind }, pol), 'never', kind);
  for (const kind of ['spend', 'launch', 'something-new']) assert.equal(policy.modeFor({ risk: 'outward', kind }, pol), 'attach', kind);
  assert.equal(policy.modeFor({ risk: 'reversible' }, pol), 'queue');
});

test('policy can only be widened from the pinned folder', () => {
  fs.mkdirSync(policy.PINNED_DIR(), { recursive: true });
  const file = path.join(policy.PINNED_DIR(), 'policy.json');
  fs.writeFileSync(file, JSON.stringify({ outward: { 'crm-write': 'touchid', spend: 'nonsense' } }));
  const pol = policy.loadPolicy();
  assert.equal(pol.outward['crm-write'], 'touchid');
  assert.equal(pol.outward.spend, 'attach');
  fs.rmSync(file);
});

test('a repeat ask with the same worker and key replaces the open item', () => {
  const a = store.createItem(ask({ key: 'name-choice', title: 'First' }));
  const b = store.createItem(ask({ key: 'name-choice', title: 'Second' }));
  assert.equal(b.id, a.id);
  assert.equal(store.readItem(a.id).title, 'Second');
  const other = store.createItem(ask({ key: 'name-choice', worker: { name: 'someone-else', job: 'zzz' } }));
  assert.notEqual(other.id, a.id);
});

test('ranking: overdue, then urgency, then risk, then age', () => {
  const now = Date.parse('2026-11-11T12:00:00Z');
  const mk = (id, o) => ({ id, created: '2026-11-11T10:00:00Z', urgency: 'today', risk: 'read-only', ...o });
  const ranked = store.rankItems([
    mk('week', { urgency: 'week' }),
    mk('today-ro', {}),
    mk('today-out', { risk: 'outward' }),
    mk('now', { urgency: 'now' }),
    mk('overdue', { urgency: 'whenever', due: '2026-11-10T12:00:00Z' }),
    mk('bumped', { urgency: 'whenever', rank: { urgency: 'now' }, created: '2026-11-11T11:00:00Z' }),
    mk('today-old', { created: '2026-11-09T10:00:00Z' }),
  ], now).map((i) => i.id);
  assert.deepEqual(ranked, ['overdue', 'now', 'bumped', 'today-out', 'today-old', 'today-ro', 'week']);
});

test('status: open, expired, withdrawn, merged', () => {
  const now = Date.now();
  const old = store.createItem(ask({ expires: new Date(now - 1000).toISOString() }));
  assert.equal(store.status(old, now), 'expired');
  const w = store.createItem(ask());
  store.withdraw(w.id, 'answered in session');
  assert.equal(store.status(store.readItem(w.id)), 'withdrawn');
  assert.equal(store.check(w.id).state, 'WITHDRAWN');
  const keep = store.createItem(ask()), dup = store.createItem(ask());
  store.merge(keep.id, [dup.id]);
  assert.equal(store.readItem(dup.id).merged_into, keep.id);
  assert.equal(store.check(dup.id).state, 'OPEN');
  assert.equal(store.check(dup.id).merged_into, keep.id);
  assert.throws(() => store.merge(keep.id, [store.createItem(sealed()).id]), /outward/);
  assert.equal(store.check('q-20000101-000000').state, 'MISSING');
});

test('corrections: logged for a different pick or edited text, counted per week', () => {
  const before = fs.existsSync(store.correctionsFile()) ? fs.readFileSync(store.correctionsFile(), 'utf8').split('\n').filter(Boolean).length : 0;
  const item = store.createItem(ask({ text: 'draft v1' }));
  const at = '2026-11-11T15:00:00.000Z';
  assert.equal(store.logCorrection(item, { choice: 1, edited_text: null, notes: '', answered_at: at }), null);
  const c1 = store.logCorrection(item, { choice: 2, choice_label: 'Beta', edited_text: null, notes: 'shorter', answered_at: at });
  assert.deepEqual(c1.kinds, ['choice']);
  const c2 = store.logCorrection(item, { choice: 1, choice_label: 'Alpha', edited_text: 'draft v2', notes: '', answered_at: at });
  assert.deepEqual(c2.kinds, ['edit']);
  assert.equal(c2.original_text, 'draft v1');
  const lines = fs.readFileSync(store.correctionsFile(), 'utf8').split('\n').filter(Boolean).map(JSON.parse);
  assert.equal(lines.length, before + 2);
  assert.equal(lines.at(-1).week, '2026-W46');

  const stats = store.weeklyStats([
    { recommended: 1, answer: { choice: 1, edited_text: null, answered_at: '2026-11-03T10:00:00Z' } },
    { recommended: 1, answer: { choice: 2, edited_text: null, answered_at: at } },
    { recommended: 1, answer: { choice: 1, edited_text: 'x', answered_at: at } },
    { recommended: 1, answer: { choice: 1, edited_text: null, answered_at: at } },
    { recommended: 1 },
  ]);
  assert.deepEqual(stats, [{ week: '2026-W45', answers: 1, corrections: 0 }, { week: '2026-W46', answers: 3, corrections: 2 }]);
});
