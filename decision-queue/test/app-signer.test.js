'use strict';
// Signing in the Mac app, through the IPC handlers, with
// dq-signer replaced by a software key that answers the way the Swift helper
// does. The real helper needs a finger on Touch ID, so a person tests that part.
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const { tempHome, ask } = require('./helpers');

tempHome();
const ipc = require('../app/ipc');
const signer = require('../app/signer');
const store = require('../lib/store');
const sign = require('../lib/sign');
const policy = require('../lib/policy');
const { createServer } = require('../server');

const from = (url) => ({ senderFrame: { url } });
function fakeIpcMain() {
  const handlers = {};
  return { handlers, handle: (ch, fn) => { handlers[ch] = fn; } };
}

function fakeHelper() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const spki = sign.b64u(publicKey.export({ format: 'der', type: 'spki' }));
  const calls = [];
  let made = false;
  let cancel = false;
  const run = async (args) => {
    calls.push(args);
    const cmd = args[0];
    if (cmd === 'status') return { secure_enclave: true, biometry: true, key: made, ...(made ? { public_key_spki: spki } : {}) };
    if (cmd === 'create') { if (made) throw new Error('a key already exists'); made = true; return { public_key_spki: spki }; }
    if (cmd === 'sign') {
      if (cancel) throw Object.assign(new Error('cancelled'), { cancelled: true });
      const msg = Buffer.from(args[args.indexOf('--message') + 1], 'base64url');
      return { signature: sign.b64u(crypto.sign('sha256', msg, { key: privateKey, dsaEncoding: 'der' })), public_key_spki: spki };
    }
    throw new Error('bad command');
  };
  return { run, calls, spki, setCancel: (v) => { cancel = v; } };
}

const clearKeys = () => {
  fs.rmSync(store.appKeyFile(), { force: true });
  fs.rmSync(store.pinnedAppKeyFile(), { force: true });
};

test('the app and the verifier use the same native prefix', () => {
  assert.equal(signer.NATIVE_PREFIX, sign.NATIVE_PREFIX);
  assert.deepEqual(signer.nativeMessage('abc'), sign.nativeMessage('abc'));
});

test('picks are checked before anything is signed', () => {
  const good = { id: 'q-20261117-abcdef', choice: 1, item_hash: 'a'.repeat(64), notes: '' };
  assert.ok(signer.validPicks([good]));
  const bads = [[], null, 'x', [{ ...good, id: '../x' }], [{ ...good, choice: 5 }], [{ ...good, choice: '1' }], [{ ...good, item_hash: 'nope' }], [{ ...good, notes: 3 }], [{ ...good, edited_text: 7 }], Array(51).fill(good)];
  for (const bad of bads) assert.equal(signer.validPicks(bad), false, JSON.stringify(bad).slice(0, 50));
});

test('the Touch ID prompt names what is being signed', () => {
  assert.equal(signer.touchIdReason([{}], ['Ship it?']), 'sign 1 answer in Decision Queue: Ship it?');
  assert.equal(signer.touchIdReason([{}, {}, {}], ['A', 'B', 'C']), 'sign 3 answers in Decision Queue: A and 2 more');
  assert.ok(signer.touchIdReason([{}], ['x'.repeat(400)]).length <= 180);
});

test('in the app: set up, refused until pinned, cancel saves nothing, then VERIFIED', async () => {
  const server = await createServer({ port: 0 });
  try {
    clearKeys();
    const origin = `http://localhost:${server.address().port}`;
    const h = fakeHelper();
    const s = signer.createSigner({ runHelper: h.run, api: signer.client(origin), blob: '/tmp/never-written.blob' });
    const main = fakeIpcMain();
    ipc.register(main, ipc.createHandlers({ openExternal: async () => {}, kickstart: async () => {}, signer: s, origin }), { origin });
    const page = from(origin + '/');

    const before = await main.handlers['dq:native-status'](page);
    assert.deepEqual([before.available, before.set_up], [true, false]);

    const setup = await main.handlers['dq:native-setup'](page);
    assert.equal(setup.ok, true);
    assert.ok(setup.pin_command.includes(h.spki));
    const st = await main.handlers['dq:native-status'](page);
    assert.deepEqual([st.set_up, st.pinned, st.mismatch], [true, false, false]);
    assert.ok(st.pin_command.includes(h.spki));
    assert.equal((await main.handlers['dq:native-test'](page)).ok, true);

    const item = store.createItem(ask({ title: 'Signed from the app' }));
    const picks = [{ id: item.id, choice: 2, item_hash: sign.itemHash(item), notes: 'app' }];
    const refused = await main.handlers['dq:sign-native'](page, picks);
    assert.equal(refused.ok, false);
    assert.match(refused.error, /app key is not pinned/);
    assert.equal(store.check(item.id).state, 'OPEN');

    // The owner pins it. A temp folder stands in for the root-owned one.
    fs.mkdirSync(policy.PINNED_DIR(), { recursive: true });
    fs.writeFileSync(store.pinnedAppKeyFile(), JSON.stringify(store.appKeyRecord(h.spki)));
    assert.equal((await main.handlers['dq:native-status'](page)).pinned, true);

    h.setCancel(true);
    const cancelled = await main.handlers['dq:sign-native'](page, picks);
    assert.deepEqual([cancelled.ok, cancelled.cancelled], [false, true]);
    assert.equal(store.check(item.id).state, 'OPEN');
    h.setCancel(false);

    const ok = await main.handlers['dq:sign-native'](page, picks);
    assert.deepEqual(ok, { ok: true, saved: [item.id], skipped: [] });
    assert.equal(store.check(item.id).state, 'VERIFIED');
    const last = h.calls.filter((c) => c[0] === 'sign').pop();
    assert.equal(last[last.indexOf('--reason') + 1], 'sign 1 answer in Decision Queue: Signed from the app');
    assert.equal((await main.handlers['dq:sign-native'](from('https://evil.example/'), picks)).ok, false);
  } finally {
    clearKeys();
    server.close();
  }
});

test('a candidate key that differs from the Mac key is flagged and gets no pin command', async () => {
  const server = await createServer({ port: 0 });
  try {
    clearKeys();
    const origin = `http://localhost:${server.address().port}`;
    const h = fakeHelper();
    await h.run(['create']);
    // An agent saves its own key as the candidate.
    const other = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }).publicKey.export({ format: 'der', type: 'spki' });
    store.saveAppKey({ public_key_spki: sign.b64u(other) });
    const st = await signer.createSigner({ runHelper: h.run, api: signer.client(origin), blob: '/tmp/x' }).status();
    assert.equal(st.mismatch, true);
    assert.equal(st.pin_command, null);
  } finally {
    clearKeys();
    server.close();
  }
});

test('without the helper, the app falls back to the browser', async () => {
  const h = ipc.createHandlers({ openExternal: async () => {}, kickstart: async () => {} });
  assert.deepEqual(await h['dq:native-status'](), { ok: true, available: false, set_up: false, pinned: false });
  assert.equal((await h['dq:sign-native'](null, [])).ok, false);
});

test('one signature at a time', async () => {
  let release;
  const run = (args) => (args[0] === 'sign' ? new Promise((r) => { release = r; }) : Promise.resolve({}));
  const api = { post: async (p) => (p === '/api/test/options' ? { challenge: 'c' } : { ok: true }), get: async () => ({}) };
  const s = signer.createSigner({ runHelper: run, api, blob: '/tmp/x' });
  const first = s.testKey();
  await new Promise((r) => setImmediate(r));
  assert.match((await s.testKey()).error, /already waiting/);
  release({ signature: 'x' });
  assert.equal((await first).ok, true);
});

test('the helper wrapper reads the JSON line and reports a cancel', async () => {
  const fake = (stdout, err) => (_bin, _args, _opts, cb) => cb(err || null, stdout);
  assert.deepEqual(await signer.helper('x', fake('{"signature":"abc"}\n'))(['sign']), { signature: 'abc' });
  await assert.rejects(signer.helper('x', fake('{"error":"cancelled"}', new Error('exit 2')))(['sign']), (e) => e.cancelled === true);
  await assert.rejects(signer.helper('x', fake('', new Error('ENOENT')))(['status']), /ENOENT/);
});
