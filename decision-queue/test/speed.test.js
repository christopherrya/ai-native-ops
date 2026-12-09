'use strict';
// Server side of faster answering: pick-up receipts, "you picked this before"
// hints and the data the day timeline draws from.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { tempHome, fakePasskey, ask } = require('./helpers');

tempHome();
const store = require('../lib/store');
const sign = require('../lib/sign');
const answers = require('../lib/answers');
const { state } = require('../server');

const owner = fakePasskey('http://localhost:4747');
store.saveTrust(owner.trust);
const dq = (...args) => { try { return execFileSync(process.execPath, [path.join(__dirname, '..', 'bin', 'dq'), ...args], { encoding: 'utf8' }); } catch (e) { return e.stdout; } };

function answer(item, choice, at) {
  const p = answers.prepare([{ id: item.id, choice, item_hash: sign.itemHash(item), notes: '' }], at || new Date());
  answers.commit(p.records, owner.assert(p.challenge), at || new Date());
}

test('dq get records when the worker first got a VERIFIED answer, and prints the same as before', () => {
  const item = store.createItem(ask({ title: 'Receipt test' }));
  assert.equal(store.pickedUpAt(item.id), null);
  assert.match(dq('get', item.id), /^OPEN/);
  assert.equal(store.pickedUpAt(item.id), null, 'an open item gets no receipt');
  answer(item, 1);
  const out = dq('get', item.id);
  assert.match(out, /^VERIFIED choice=1 label="Alpha" key=UNPINNED\n$/);
  const first = store.pickedUpAt(item.id);
  assert.ok(first);
  dq('get', item.id);
  assert.equal(store.pickedUpAt(item.id), first, 'only the first read counts');
  // The receipt sits outside the item, so the signed answer is untouched.
  assert.equal(store.check(item.id).state, 'VERIFIED');
  assert.ok(fs.existsSync(path.join(store.receiptsDir(), item.id + '.json')));
  assert.equal(store.markPickedUp('../etc'), null);
});

test('an UNVERIFIED answer gets no receipt', () => {
  const item = store.createItem(ask({ title: 'Forged' }));
  const it = store.readItem(item.id);
  it.answer = { v: 1, item_id: it.id, item_hash: sign.itemHash(it), choice: 1, choice_label: 'Alpha', notes: '', edited_text: null, answered_at: new Date().toISOString(), proof: { batch: [] } };
  it.status = 'answered';
  store.writeItem(it);
  assert.match(dq('get', item.id), /^UNVERIFIED/);
  assert.equal(store.pickedUpAt(item.id), null);
});

test('history: the run of identical signed picks on the same question', () => {
  const t = (d) => new Date(Date.UTC(2026, 10, d, 12));
  for (const [d, choice] of [[10, 2], [11, 1], [12, 1], [13, 1]]) {
    const item = store.createItem(ask({ title: 'Mid-market?', key: 'evergreen-mid', options: ['Keep', 'Drop'] }));
    answer(item, choice, t(d));
  }
  const open = store.createItem(ask({ title: 'Mid-market?', key: 'evergreen-mid', options: ['Drop', 'Keep'] }));
  const answered = store.listItems().filter((i) => i.answer);
  const h = store.answerHistory(open, answered, () => true);
  assert.deepEqual(h, { label: 'Keep', times: 3, of: 4, choice: 2 }, 'mapped onto the new option order');
  assert.equal(store.answerHistory(store.createItem(ask({ title: 'No key' })), answered, () => true), null);
  assert.equal(store.answerHistory(open, answered, () => false), null, 'unsigned answers never count');
  const renamed = { ...open, id: 'q-20261117-ffffff', options: [{ label: 'Yes' }, { label: 'No' }] };
  assert.equal(store.answerHistory(renamed, answered, () => true).choice, null, 'no matching option, no shortcut');
});

test('/api/state carries the history, and the log carries created and picked-up times', async () => {
  const st = await state();
  const open = st.open.find((i) => i.key === 'evergreen-mid' && i.options[0].label === 'Drop');
  assert.deepEqual(open.history, { label: 'Keep', times: 3, of: 4, choice: 2 });
  const row = st.log.find((r) => r.title === 'Receipt test');
  assert.ok(row.created);
  assert.ok(row.picked_up_at);
  assert.ok(Date.parse(row.picked_up_at) >= Date.parse(row.answered_at));
});
