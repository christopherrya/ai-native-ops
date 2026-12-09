'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { tempHome, fakePasskey, ask } = require('./helpers');

tempHome();
const store = require('../lib/store');
const sign = require('../lib/sign');
const answers = require('../lib/answers');
const policy = require('../lib/policy');

const owner = fakePasskey();
fs.mkdirSync(path.dirname(store.trustFile()), { recursive: true });
fs.writeFileSync(store.trustFile(), JSON.stringify(owner.trust));

// Answer items the way the page does: prepare, sign with the passkey, commit.
function answer(picks, key = owner, opts) {
  const p = answers.prepare(picks.map(([item, choice, extra]) => ({ id: item.id, choice, item_hash: sign.itemHash(item), ...extra })));
  return answers.commit(p.records, key.assert(p.challenge, opts));
}
const sealed = (over = {}) => ask({ risk: 'outward', kind: 'ticket', text: 'Done, the list is in the sheet.', target: 'ABC-123', cost: 'none', undo: 'delete the comment', ...over });

test('canonical JSON ignores key order', () => {
  assert.equal(sign.canonical({ b: 1, a: [2, { d: 1, c: null }] }), sign.canonical({ a: [2, { c: null, d: 1 }], b: 1 }));
  assert.notEqual(sign.canonical({ a: 1 }), sign.canonical({ a: 2 }));
});

test('item hash covers what the owner sees, and ignores bookkeeping', () => {
  const item = store.createItem(sealed());
  const h = sign.itemHash(item);
  assert.equal(sign.itemHash({ ...item, status: 'answered', rank: { urgency: 'now' }, used: 'x' }), h);
  for (const change of [{ text: 'Different text' }, { target: 'ABC-999' }, { cost: '$500' }, { title: 'x' }, { options: [{ label: 'A' }, { label: 'C' }] }, { recommended: 2 }]) {
    assert.notEqual(sign.itemHash({ ...item, ...change }), h, JSON.stringify(change));
  }
});

test('a signed answer verifies and dq check returns VERIFIED', () => {
  const item = store.createItem(ask());
  assert.equal(store.check(item.id).state, 'OPEN');
  const r = answer([[item, 2, { notes: 'go with beta' }]]);
  assert.deepEqual(r.saved, [item.id]);
  const c = store.check(item.id);
  assert.equal(c.state, 'VERIFIED');
  assert.equal(c.choice, 2);
  assert.equal(c.choice_label, 'Beta');
  assert.equal(c.notes, 'go with beta');
  assert.equal(c.pinned, false);
});

test('one signature covers a batch of three', () => {
  const items = [store.createItem(ask()), store.createItem(ask({ text: 'draft' })), store.createItem(sealed())];
  const r = answer([[items[0], 1], [items[1], 1, { edited_text: 'draft, edited' }], [items[2], 1]]);
  assert.equal(r.saved.length, 3);
  for (const i of items) assert.equal(store.check(i.id).state, 'VERIFIED');
  const sigs = new Set(items.map((i) => store.readItem(i.id).answer.proof.signature));
  assert.equal(sigs.size, 1);
  const edited = store.check(items[1].id);
  assert.equal(edited.text, 'draft, edited');
  assert.equal(edited.text_edited, true);
});

test('an answer an agent writes into the file is UNVERIFIED', () => {
  const item = store.createItem(ask());
  item.status = 'answered';
  item.answer = { v: 1, item_id: item.id, item_hash: sign.itemHash(item), choice: 1, choice_label: 'Alpha', notes: 'owner said yes', edited_text: null, answered_at: new Date().toISOString() };
  store.writeItem(item);
  assert.equal(store.check(item.id).state, 'UNVERIFIED');
});

test('a signature made with another key is UNVERIFIED and never saved by the server', () => {
  const mallory = fakePasskey();
  const item = store.createItem(ask());
  assert.throws(() => answer([[item, 1]], mallory), /Signature check failed/);
  assert.equal(store.check(item.id).state, 'OPEN');
  // Written straight to disk with a full, well-formed proof from the wrong key.
  const rec = { v: 1, item_id: item.id, item_hash: sign.itemHash(item), choice: 1, choice_label: 'Alpha', notes: '', edited_text: null, answered_at: new Date().toISOString() };
  const batch = [sign.answerDigest(rec)];
  item.answer = { ...rec, proof: { batch, ...mallory.assert(sign.batchChallenge(batch)) } };
  store.writeItem(item);
  const c = store.check(item.id);
  assert.equal(c.state, 'UNVERIFIED');
  assert.match(c.reason, /does not match the key/);
});

test('changing the choice, notes or text after signing breaks the answer', () => {
  for (const tamper of [(a) => { a.choice = 1; a.choice_label = 'Alpha'; }, (a) => { a.notes = 'and also send it'; }, (a) => { a.edited_text = 'new text'; }, (a) => { a.answered_at = new Date(Date.now() + 9e7).toISOString(); }]) {
    const item = store.createItem(ask({ text: 'draft' }));
    answer([[item, 2]]);
    const saved = store.readItem(item.id);
    tamper(saved.answer);
    store.writeItem(saved);
    assert.equal(store.check(item.id).state, 'UNVERIFIED');
  }
});

test('changing the item after it was answered breaks the answer', () => {
  const item = store.createItem(sealed());
  answer([[item, 1]]);
  const saved = store.readItem(item.id);
  saved.text = 'Something the owner never saw';
  store.writeItem(saved);
  const c = store.check(item.id);
  assert.equal(c.state, 'UNVERIFIED');
  assert.match(c.reason, /item changed/);
});

test('a real answer copied onto another item is UNVERIFIED', () => {
  const a = store.createItem(ask()), b = store.createItem(sealed());
  answer([[a, 1]]);
  const target = store.readItem(b.id);
  target.answer = store.readItem(a.id).answer;
  target.status = 'answered';
  store.writeItem(target);
  assert.equal(store.check(b.id).state, 'UNVERIFIED');
  const forged = store.readItem(b.id);
  forged.answer = { ...forged.answer, item_id: b.id, item_hash: sign.itemHash(forged) };
  store.writeItem(forged);
  assert.equal(store.check(b.id).state, 'UNVERIFIED');
});

test('signature needs Touch ID, the right page and the right type', () => {
  const digests = ['aa', 'bb'];
  const ch = sign.batchChallenge(digests);
  assert.equal(sign.verifyAssertion(owner.trust, ch, owner.assert(ch)).ok, true);
  assert.equal(sign.batchChallenge(['bb', 'aa']), ch);
  assert.match(sign.verifyAssertion(owner.trust, ch, owner.assert(ch, { flags: 0x01 })).reason, /Touch ID/);
  assert.match(sign.verifyAssertion(owner.trust, ch, owner.assert(ch, { flags: 0x04 })).reason, /presence/);
  assert.match(sign.verifyAssertion(owner.trust, ch, owner.assert(ch, { from: 'http://localhost:9999' })).reason, /different page/);
  assert.match(sign.verifyAssertion(owner.trust, ch, owner.assert(ch, { type: 'webauthn.create' })).reason, /type/);
  assert.match(sign.verifyAssertion(owner.trust, ch, owner.assert(ch, { rp: 'evil.example' })).reason, /site id/);
  assert.match(sign.verifyAssertion(owner.trust, ch, owner.assert(sign.batchChallenge(['cc']))).reason, /different answers/);
  assert.equal(sign.verifyAssertion(null, ch, owner.assert(ch)).ok, false);
  assert.equal(sign.verifyAssertion(owner.trust, ch, { clientDataJSON: 'x', authenticatorData: 'y', signature: 'z' }).ok, false);
});

test('prepare refuses stale, closed, attach-only and out-of-range picks', () => {
  const item = store.createItem(ask());
  assert.throws(() => answers.prepare([{ id: item.id, choice: 1, item_hash: 'old' }]), /changed since/);
  assert.throws(() => answers.prepare([{ id: item.id, choice: 3, item_hash: sign.itemHash(item) }]), /Bad choice/);
  assert.throws(() => answers.prepare([]), /Nothing staged/);
  const spend = store.createItem(sealed({ kind: 'spend' }));
  assert.throws(() => answers.prepare([{ id: spend.id, choice: 1, item_hash: sign.itemHash(spend) }]), /own session/);
  answer([[item, 1]]);
  assert.throws(() => answers.prepare([{ id: item.id, choice: 1, item_hash: sign.itemHash(item) }]), /no longer open/);
});

test('an item that changes between prepare and commit is left open', () => {
  const item = store.createItem(ask({ key: 'race' }));
  const p = answers.prepare([{ id: item.id, choice: 1, item_hash: sign.itemHash(item) }]);
  store.createItem(ask({ key: 'race', question: 'A different question?' }));
  const r = answers.commit(p.records, owner.assert(p.challenge));
  assert.deepEqual(r.saved, []);
  assert.equal(r.skipped.length, 1);
  assert.equal(store.check(item.id).state, 'OPEN');
});

test('outward approval works once and expires after 24 hours', () => {
  const item = store.createItem(sealed());
  answer([[item, 1]]);
  assert.equal(store.check(item.id).state, 'VERIFIED');
  assert.equal(store.check(item.id, Date.now() + 25 * 3600000).state, 'EXPIRED');
  store.markUsed(item.id);
  assert.equal(store.check(item.id).state, 'USED');
  const plain = store.createItem(ask());
  answer([[plain, 1]]);
  assert.equal(store.check(plain.id, Date.now() + 25 * 3600000).state, 'VERIFIED');
});

test('a kind set to touchid: a browser passkey answer is not saved and does not approve', () => {
  const file = path.join(policy.PINNED_DIR(), 'policy.json');
  fs.mkdirSync(policy.PINNED_DIR(), { recursive: true });
  const touchid = () => fs.writeFileSync(file, JSON.stringify({ outward: { 'crm-write': 'touchid' } }));
  touchid();
  const sf = store.createItem(sealed({ kind: 'crm-write' }));
  const p = answers.prepare([{ id: sf.id, choice: 1, item_hash: sign.itemHash(sf) }]);
  const r = answers.commit(p.records, owner.assert(p.challenge));
  assert.deepEqual(r.saved, []);
  assert.match(r.skipped[0].reason, /Touch ID in the Mac app/);
  assert.equal(store.check(sf.id).state, 'OPEN');
  // A passkey answer saved under the default (sealed) stops approving once the kind is set to touchid.
  fs.rmSync(file);
  answer([[sf, 1]]);
  assert.equal(store.check(sf.id).state, 'VERIFIED');
  touchid();
  const c = store.check(sf.id);
  assert.equal(c.state, 'NOT-APPROVABLE');
  assert.match(c.reason, /Touch ID in the Mac app/);
  fs.rmSync(file);
});

test('a signed answer on an attach-only kind does not count as approval', () => {
  const item = store.createItem(sealed({ kind: 'ticket' }));
  answer([[item, 1]]);
  const file = path.join(policy.PINNED_DIR(), 'policy.json');
  fs.mkdirSync(policy.PINNED_DIR(), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ outward: { ticket: 'attach' } }));
  assert.equal(store.check(item.id).state, 'NOT-APPROVABLE');
  fs.rmSync(file);
});

test('the pinned key wins over the key in the queue folder', () => {
  const item = store.createItem(ask());
  answer([[item, 1]]);
  const other = fakePasskey();
  fs.mkdirSync(policy.PINNED_DIR(), { recursive: true });
  fs.writeFileSync(store.pinnedTrustFile(), JSON.stringify(other.trust));
  assert.equal(store.loadTrust().pinned, true);
  assert.equal(store.check(item.id).state, 'UNVERIFIED');
  fs.writeFileSync(store.pinnedTrustFile(), JSON.stringify(owner.trust));
  const c = store.check(item.id);
  assert.equal(c.state, 'VERIFIED');
  assert.equal(c.pinned, true);
  // Swapping the unpinned copy changes nothing once a pinned key exists.
  fs.writeFileSync(store.trustFile(), JSON.stringify(other.trust));
  assert.equal(store.check(item.id).state, 'VERIFIED');
  fs.rmSync(store.pinnedTrustFile());
  fs.writeFileSync(store.trustFile(), JSON.stringify(owner.trust));
});

test('a second key cannot be enrolled over the first', () => {
  assert.throws(() => store.saveTrust(fakePasskey().trust), /already enrolled/);
});
