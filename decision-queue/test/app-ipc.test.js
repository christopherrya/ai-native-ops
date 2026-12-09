'use strict';
// The Mac app's IPC and watcher, run under plain Node with a fake ipcMain.
// The real Electron wiring is in app/main.js and app/preload.js.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { tempHome, fakePasskey, ask } = require('./helpers');

tempHome();
const ipc = require('../app/ipc');
const watch = require('../app/watch');
const store = require('../lib/store');
const sign = require('../lib/sign');
const answers = require('../lib/answers');

const ORIGIN = 'http://localhost:4747';
const OFFLINE = 'file:///Applications/Decision%20Queue.app/Contents/Resources/app.asar/offline.html';
const from = (url) => ({ senderFrame: { url } });
const jobHash = (job) => '#job=' + Buffer.from(JSON.stringify(job)).toString('base64url');

function fakeIpcMain() {
  const handlers = {};
  return { handlers, handle: (ch, fn) => { handlers[ch] = fn; } };
}
function setup() {
  const opened = [];
  let kicks = 0;
  const h = ipc.createHandlers({ openExternal: async (u) => { opened.push(u); }, kickstart: async () => { kicks += 1; } });
  const main = fakeIpcMain();
  ipc.register(main, h, { origin: ORIGIN, offlinePage: OFFLINE });
  return { main, opened, kicks: () => kicks };
}

test('sign-in-browser opens the signing page in the browser at the pinned origin', async () => {
  const { main, opened } = setup();
  const hash = jobHash({ v: 1, action: 'sign', picks: [{ id: 'q-1', choice: 1, item_hash: 'x', notes: '' }], back: 'app' });
  assert.deepEqual(await main.handlers['dq:sign-in-browser'](from(ORIGIN + '/'), hash), { ok: true });
  assert.deepEqual(opened, [ORIGIN + '/sign.html' + hash]);
});

test('sign-in-browser refuses anything that is not a job fragment', async () => {
  const { main, opened } = setup();
  for (const bad of ['', '#job=', '#job=a b', 'https://evil.example/#job=abc', '#job=abc&x=1', '#job=' + 'a'.repeat(ipc.MAX_JOB), 42, null]) {
    const r = await main.handlers['dq:sign-in-browser'](from(ORIGIN + '/'), bad);
    assert.equal(r.ok, false, String(bad).slice(0, 40));
  }
  assert.equal(opened.length, 0);
});

test('calls from any other page are refused', async () => {
  const { main, opened, kicks } = setup();
  const hash = jobHash({ v: 1, action: 'test', back: 'app' });
  for (const url of ['https://evil.example/', 'http://localhost:4748/', 'http://localhost:47470/', 'http://127.0.0.1:4747/', 'file:///tmp/x.html', undefined]) {
    assert.equal((await main.handlers['dq:sign-in-browser'](from(url), hash)).ok, false, String(url));
    assert.equal((await main.handlers['dq:open-external'](from(url), 'https://tracker.example.com')).ok, false, String(url));
    assert.equal((await main.handlers['dq:restart-server'](from(url))).ok, false, String(url));
  }
  assert.equal((await main.handlers['dq:sign-in-browser']({}, hash)).ok, false);
  assert.equal(opened.length, 0);
  assert.equal(kicks(), 0);
});

test('the offline page may restart the server and nothing else', async () => {
  const { main, opened, kicks } = setup();
  assert.deepEqual(await main.handlers['dq:restart-server'](from(OFFLINE)), { ok: true });
  assert.equal(kicks(), 1);
  assert.equal((await main.handlers['dq:sign-in-browser'](from(OFFLINE), jobHash({ v: 1, action: 'test', back: 'app' }))).ok, false);
  assert.equal((await main.handlers['dq:open-external'](from(OFFLINE), 'https://tracker.example.com')).ok, false);
  assert.equal(opened.length, 0);
});

test('open-external takes only web and Slack links', async () => {
  const { main, opened } = setup();
  for (const ok of ['https://tracker.example.com/issue/ABC-123', 'http://localhost:4747/', 'slack://channel?id=C1']) {
    assert.deepEqual(await main.handlers['dq:open-external'](from(ORIGIN + '/'), ok), { ok: true }, ok);
  }
  for (const bad of ['file:///etc/passwd', 'javascript:alert(1)', '/Applications/Calculator.app', 'vscode://x', 'not a url', 7]) {
    assert.equal((await main.handlers['dq:open-external'](from(ORIGIN + '/'), bad)).ok, false, String(bad));
  }
  assert.equal(opened.length, 3);
});

test('a failing restart comes back as an error, not a throw', async () => {
  const h = ipc.createHandlers({ openExternal: async () => {}, kickstart: async () => { throw new Error('no such service'); } });
  assert.deepEqual(await h['dq:restart-server'](), { ok: false, error: 'no such service' });
  const main = fakeIpcMain();
  ipc.register(main, ipc.createHandlers({ openExternal: async () => { throw new Error('no browser'); }, kickstart: async () => {} }));
  assert.deepEqual(await main.handlers['dq:open-external'](from(ORIGIN + '/'), 'https://x.example'), { ok: false, error: 'no browser' });
});

test('decision-queue:// links from the signing page are read strictly', () => {
  assert.equal(ipc.parseProtocolUrl('decision-queue://signed'), 'signed');
  assert.equal(ipc.parseProtocolUrl('decision-queue://cancelled/'), 'cancelled');
  assert.equal(ipc.parseProtocolUrl('decision-queue://enrolled'), 'enrolled');
  assert.equal(ipc.parseProtocolUrl('decision-queue://tested'), 'tested');
  for (const bad of ['decision-queue://signed?x=1', 'decision-queue://approve', 'https://signed', '', null]) assert.equal(ipc.parseProtocolUrl(bad), null, String(bad));
  // The signing page sends exactly these.
  const signJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'sign.js'), 'utf8');
  assert.match(signJs, /'decision-queue:\/\/' \+ result/);
  for (const r of ["goBack('signed')", "goBack('enrolled')", "goBack('tested')", 'decision-queue://cancelled']) assert.ok(signJs.includes(r), r);
});

test('the preload exposes only the bridge the page uses', () => {
  const pre = fs.readFileSync(path.join(__dirname, '..', 'app', 'preload.js'), 'utf8');
  const exposed = [...pre.matchAll(/^\s{2}(\w+):/gm)].map((m) => m[1]).sort();
  assert.deepEqual(exposed, ['isApp', 'nativeSetup', 'nativeStatus', 'nativeTest', 'onFocusItem', 'onSigned', 'openExternal', 'restartServer', 'signInBrowser', 'signNative']);
  const channels = [...pre.matchAll(/'(dq:[a-z-]+)'/g)].map((m) => m[1]).sort();
  assert.deepEqual(channels, ['dq:focus-item', 'dq:native-setup', 'dq:native-status', 'dq:native-test', 'dq:open-external', 'dq:restart-server', 'dq:sign-in-browser', 'dq:sign-native', 'dq:signed']);
  for (const ch of ['dq:open-external', 'dq:restart-server', 'dq:sign-in-browser', 'dq:native-status', 'dq:native-setup', 'dq:native-test', 'dq:sign-native']) {
    assert.ok(Object.keys(ipc.createHandlers({ openExternal() {}, kickstart() {} })).includes(ch), ch);
  }
  const main = fs.readFileSync(path.join(__dirname, '..', 'app', 'main.js'), 'utf8');
  for (const part of ['contextIsolation: true', 'sandbox: true', 'nodeIntegration: false', "action: 'deny'", 'will-navigate']) assert.ok(main.includes(part), part);
  // The app never touches the signing code or the policy.
  for (const f of ['main.js', 'ipc.js', 'watch.js', 'preload.js', 'signer.js']) {
    assert.doesNotMatch(fs.readFileSync(path.join(__dirname, '..', 'app', f), 'utf8'), /lib\/(sign|policy|answers|store)|navigator\.credentials/, f);
  }
});

test('a job handed to the browser signs through the unchanged API, and dq reads VERIFIED', () => {
  const owner = fakePasskey(ORIGIN);
  store.saveTrust(owner.trust);
  const item = store.createItem(ask({ title: 'Ship the Mac app?', options: ['Yes', 'No'] }));
  // What the app sends (web/src/lib/queue.ts signHash) ...
  const hash = jobHash({ v: 1, action: 'sign', picks: [{ id: item.id, choice: 1, item_hash: sign.itemHash(item), notes: 'from the app' }], back: 'app' });
  assert.ok(ipc.validJobHash(hash));
  // ... is what public/sign.js reads back and posts to /api/prepare.
  const job = JSON.parse(Buffer.from(/^#job=([A-Za-z0-9_-]+)$/.exec(hash)[1], 'base64url').toString('utf8'));
  const p = answers.prepare(job.picks);
  const r = answers.commit(p.records, owner.assert(p.challenge));
  assert.deepEqual(r.saved, [item.id]);
  assert.equal(store.check(item.id).state, 'VERIFIED');
});

test('the watcher counts open items and notifies only for new urgent ones', async () => {
  const polls = [
    { open: [{ id: 'a', urgency: 'now', title: 'Old urgent', area: 'Support' }, { id: 'b', urgency: 'today', title: 'B', area: 'Setup' }] },
    { open: [{ id: 'a', urgency: 'now' }, { id: 'b', urgency: 'today' }, { id: 'c', urgency: 'now', title: 'New urgent', area: 'Engineering' }, { id: 'd', urgency: 'week', title: 'D' }] },
    new Error('connection refused'),
    { open: [{ id: 'e', urgency: 'week', rank: { urgency: 'now' }, title: 'Raised to now', area: 'Setup' }] },
  ];
  const counts = [], urgent = [], down = [];
  const w = watch.createWatcher({
    fetchState: async () => { const p = polls.shift(); if (p instanceof Error) throw p; return p; },
    onUpdate: (n) => counts.push(n),
    onUrgent: (n) => urgent.push(n),
    onDown: (e) => down.push(e.message),
    timers: { setInterval: () => 1, clearInterval: () => {} },
  });
  for (let k = 0; k < 4; k++) await w.tick();
  assert.deepEqual(counts, [2, 4, 1]);
  assert.deepEqual(urgent, [
    { title: 'Decision needed now', subtitle: 'Engineering', body: 'New urgent', id: 'c' },
    { title: 'Decision needed now', subtitle: 'Setup', body: 'Raised to now', id: 'e' },
  ]);
  assert.deepEqual(down, ['connection refused']);
  assert.equal(watch.trayTitle(0), '');
  assert.equal(watch.trayTitle(3), '3');
  assert.equal(watch.trayTitle(3, true), '!');
  assert.equal(watch.dockBadge(0), '');
  assert.equal(watch.dockBadge(12), '12');
});

test('the watcher reads /api/state from the queue server', async () => {
  const { createServer } = require('../server');
  const server = await createServer({ port: 0 });
  try {
    const origin = `http://localhost:${server.address().port}`;
    const st = await watch.httpFetchState(origin)();
    assert.ok(Array.isArray(st.open));
    assert.ok(st.open.length >= 0);
    await assert.rejects(watch.httpFetchState(origin, async () => ({ ok: false, status: 500 }))(), /HTTP 500/);
  } finally {
    server.close();
  }
});
