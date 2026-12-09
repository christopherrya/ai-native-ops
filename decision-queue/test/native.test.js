'use strict';
// Signing in the Mac app with a Secure Enclave key. A software
// P-256 key stands in for the Enclave; the signature format is the same
// (ECDSA P-256, SHA-256, DER), see app/native/dq-signer.swift.
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { execFileSync } = require('child_process');
const { tempHome, fakePasskey, ask } = require('./helpers');

tempHome();
const store = require('../lib/store');
const sign = require('../lib/sign');
const policy = require('../lib/policy');
const answers = require('../lib/answers');
const { createServer } = require('../server');

function fakeAppKey(curve = 'P-256') {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: curve });
  const spki = sign.b64u(publicKey.export({ format: 'der', type: 'spki' }));
  const signRaw = (bytes) => ({ type: 'se-p256', signature: sign.b64u(crypto.sign('sha256', bytes, { key: privateKey, dsaEncoding: 'der' })) });
  return { spki, sign: (challenge) => signRaw(sign.nativeMessage(challenge)), signRaw };
}
const pinAppKey = (spki) => {
  fs.mkdirSync(policy.PINNED_DIR(), { recursive: true });
  fs.writeFileSync(store.pinnedAppKeyFile(), JSON.stringify(store.appKeyRecord(spki)));
};
const unpin = () => fs.rmSync(store.pinnedAppKeyFile(), { force: true });
const dq = (...args) => { try { return execFileSync(process.execPath, [path.join(__dirname, '..', 'bin', 'dq'), ...args], { encoding: 'utf8' }); } catch (e) { return e.stdout; } };
const pick = (item, choice = 1) => ({ id: item.id, choice, item_hash: sign.itemHash(item), notes: '' });

const owner = fakePasskey('http://localhost:4747');
const app = fakeAppKey();
let server, port;

test.before(async () => {
  store.saveTrust(owner.trust);
  fs.mkdirSync(policy.PINNED_DIR(), { recursive: true });
  fs.writeFileSync(path.join(policy.PINNED_DIR(), 'passkey.json'), JSON.stringify(owner.trust));
  server = await createServer({ port: 0 });
  port = server.address().port;
});
test.after(() => server.close());

function call(p, body) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: p, method: body === undefined ? 'GET' : 'POST', headers: { Host: `localhost:${port}`, Origin: `http://localhost:${port}`, 'Content-Type': 'application/json' } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, json: JSON.parse(Buffer.concat(chunks).toString() || 'null') }));
    });
    req.on('error', reject);
    if (body !== undefined) req.write(JSON.stringify(body));
    req.end();
  });
}

test('an answer signed by the passkey before the app key existed', () => {
  const item = store.createItem(ask({ title: 'Old passkey answer' }));
  const p = answers.prepare([pick(item)]);
  answers.commit(p.records, owner.assert(p.challenge));
  assert.match(dq('get', item.id), /^VERIFIED .*key=pinned/);
  test.oldId = item.id;
});

test('the app saves a candidate key; the server takes only P-256 and only once', async () => {
  const bad = await call('/api/app-key', { public_key_spki: fakeAppKey('P-384').spki });
  assert.equal(bad.status, 400);
  assert.match(bad.json.error, /P-256/);
  assert.equal((await call('/api/app-key', { public_key_spki: 'not base64!' })).status, 400);
  const ok = await call('/api/app-key', { public_key_spki: app.spki });
  assert.equal(ok.status, 200);
  assert.equal(ok.json.fingerprint, sign.fingerprint({ public_key_spki: app.spki }));
  assert.match(ok.json.pin_command, /^sudo mkdir -p /);
  assert.equal((await call('/api/app-key', { public_key_spki: fakeAppKey().spki })).status, 400, 'a second key is refused');
  const st = (await call('/api/state')).json;
  assert.deepEqual([st.app_key.set_up, st.app_key.pinned, st.app_key.fingerprint, st.app_key.public_key_spki], [true, false, ok.json.fingerprint, app.spki]);
  assert.equal(st.app_key.pin_command, ok.json.pin_command);
});

test('an unpinned app key is refused: no answer signed with it counts', () => {
  const item = store.createItem(ask({ title: 'Signed with an unpinned key' }));
  const p = answers.prepare([pick(item)]);
  assert.throws(() => answers.commit(p.records, app.sign(p.challenge)), /app key is not pinned/);
  assert.equal(store.check(item.id).state, 'OPEN');
  // An agent writing the signed answer straight into the file gets nowhere either.
  const it = store.readItem(item.id);
  it.answer = { ...p.records[0], proof: { batch: [sign.answerDigest(p.records[0])], type: 'se-p256', ...app.sign(p.challenge) } };
  it.status = 'answered';
  store.writeItem(it);
  const c = store.check(item.id);
  assert.equal(c.state, 'UNVERIFIED');
  assert.equal(c.reason, 'app key is not pinned');
  assert.match(dq('get', item.id), /^UNVERIFIED/);
});

test('the key test works before pinning, so the owner can check the key first', async () => {
  const o = (await call('/api/test/options', { app: true })).json;
  const r = (await call('/api/test', { challenge: o.challenge, assertion: app.sign(o.challenge) })).json;
  assert.deepEqual(r, { ok: true, pinned: false, fingerprint: sign.fingerprint({ public_key_spki: app.spki }) });
  const wrong = (await call('/api/test', { challenge: o.challenge, assertion: fakeAppKey().sign(o.challenge) })).json;
  assert.equal(wrong.ok, false);
});

test('the pin command carries the key itself, so swapping the candidate file does not change what gets pinned', () => {
  const k = store.loadAppKey();
  const cmd = store.appKeyPinCommand(k);
  assert.ok(cmd.includes(app.spki));
  assert.ok(cmd.includes(store.pinnedAppKeyFile()));
  assert.ok(!cmd.includes(store.appKeyFile()), 'does not copy the agent-writable file');
  assert.doesNotMatch(cmd, /\$\(|`/, 'no command substitution');
  // dq trust shows the app key as unpinned, with the same command.
  const out = dq('trust');
  assert.match(out, /app key [0-9a-f-]+ {2}UNPINNED/);
  assert.ok(out.includes(cmd));
});

test('once pinned, app-signed answers read VERIFIED, and old passkey answers still do', () => {
  pinAppKey(app.spki);
  try {
    const item = store.createItem(ask({ title: 'Signed in the app', options: ['Ship', 'Wait'] }));
    const p = answers.prepare([{ ...pick(item, 2), notes: 'signed in the app' }]);
    const r = answers.commit(p.records, app.sign(p.challenge));
    assert.deepEqual(r.saved, [item.id]);
    const saved = store.readItem(item.id).answer.proof;
    assert.equal(saved.type, 'se-p256');
    assert.equal(saved.key_fingerprint, sign.fingerprint({ public_key_spki: app.spki }));
    assert.match(dq('get', item.id), /^VERIFIED choice=2 label="Wait" key=pinned\nnotes: signed in the app/);
    assert.equal(store.check(item.id).signed_with, 'app');
    assert.equal(store.check(test.oldId).state, 'VERIFIED');
    assert.equal(store.check(test.oldId).signed_with, 'passkey');
    test.appId = item.id;
  } finally { unpin(); }
});

test('unpinning the app key makes its answers UNVERIFIED again; passkey answers are untouched', () => {
  assert.equal(store.check(test.appId).state, 'UNVERIFIED');
  assert.equal(store.check(test.oldId).state, 'VERIFIED');
});

test('app signatures are bound to the answers, the key and the native prefix', () => {
  pinAppKey(app.spki);
  try {
    const a = store.createItem(ask({ title: 'A' }));
    const b = store.createItem(ask({ title: 'B' }));
    const p = answers.prepare([pick(a), pick(b)]);
    // Another key, the raw challenge without the prefix, and a passkey-shaped
    // proof marked as native are all refused.
    assert.throws(() => answers.commit(p.records, fakeAppKey().sign(p.challenge)), /does not match the app key/);
    assert.throws(() => answers.commit(p.records, app.signRaw(Buffer.from(p.challenge))), /does not match the app key/);
    assert.throws(() => answers.commit(p.records, { ...owner.assert(p.challenge), type: 'se-p256' }), /no signature|does not match/);
    // Changing a pick after signing breaks it.
    const swapped = p.records.map((r) => ({ ...r, choice: 2, choice_label: 'Beta' }));
    assert.throws(() => answers.commit(swapped, app.sign(p.challenge)), /does not match the app key/);
    answers.commit(p.records, app.sign(p.challenge));
    assert.equal(store.check(a.id).state, 'VERIFIED');
    const it = store.readItem(a.id);
    it.answer.choice = 2;
    store.writeItem(it);
    assert.equal(store.check(a.id).state, 'UNVERIFIED');
    // A native proof never verifies against the passkey path, and the reverse.
    assert.equal(sign.verifyProof(owner.trust, p.challenge, app.sign(p.challenge), null).ok, false);
    assert.equal(sign.verifyProof(null, p.challenge, owner.assert(p.challenge), { ...store.loadAppKey() }).ok, false);
  } finally { unpin(); }
});

test('the policy names both pinned key files, and attach-only kinds stay attach-only when signed in the app', () => {
  assert.deepEqual(policy.PINNED_KEYS, { passkey: 'passkey.json', app: 'app-key.json' });
  pinAppKey(app.spki);
  try {
    const item = store.createItem(ask({ title: 'Spend', risk: 'outward', kind: 'spend', options: ['Yes', 'No'], text: 'Buy', target: 'Data provider', cost: '$40', undo: 'refund' }));
    assert.throws(() => answers.prepare([pick(item)]), /agent's own session/);
  } finally { unpin(); }
});

test('kinds set to touchid in policy.json, signed with Touch ID in the app, read VERIFIED, once, for 24 hours', () => {
  pinAppKey(app.spki);
  const file = path.join(policy.PINNED_DIR(), 'policy.json');
  fs.writeFileSync(file, JSON.stringify({ outward: { 'crm-write': 'touchid', import: 'touchid', tool: 'touchid' } }));
  try {
    for (const kind of ['crm-write', 'import', 'tool']) {
      const item = store.createItem(ask({ title: kind, risk: 'outward', kind, options: ['Write it', 'Hold'], recommended: 1, text: 'Update 3 contacts', target: 'CRM', cost: 'none', undo: 'revert from the backup CSV' }));
      const p = answers.prepare([pick(item)]);
      assert.deepEqual(answers.commit(p.records, app.sign(p.challenge)).saved, [item.id]);
      const c = store.check(item.id);
      assert.equal(c.state, 'VERIFIED', kind);
      assert.equal(c.signed_with, 'app');
      assert.equal(store.check(item.id, Date.now() + 25 * 3600000).state, 'EXPIRED');
      store.markUsed(item.id);
      assert.equal(store.check(item.id).state, 'USED');
    }
  } finally { unpin(); fs.rmSync(file, { force: true }); }
});
