'use strict';
const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const { execFileSync } = require('child_process');
const path = require('path');
const { tempHome, fakePasskey, ask } = require('./helpers');

tempHome();
const store = require('../lib/store');
const sign = require('../lib/sign');
const { createServer } = require('../server');

let server, port, origin, owner;

function call(method, p, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: p, method, headers: { Host: `localhost:${port}`, Origin: origin, 'Content-Type': 'application/json', ...headers } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString();
        let json = null; try { json = JSON.parse(text); } catch (_) { /* not json */ }
        resolve({ status: res.statusCode, json, text, headers: res.headers });
      });
    });
    req.on('error', reject);
    if (body !== undefined) req.write(JSON.stringify(body));
    req.end();
  });
}

test.before(async () => {
  server = await createServer({ port: 0 });
  port = server.address().port;
  origin = `http://localhost:${port}`;
  owner = fakePasskey(origin);
});
test.after(() => server.close());

test('listens on 127.0.0.1 only and rejects other hosts and origins', async () => {
  assert.equal(server.address().address, '127.0.0.1');
  assert.equal((await call('GET', '/api/state', undefined, { Host: 'evil.example' })).status, 403);
  assert.equal((await call('POST', '/api/prepare', { picks: [] }, { Origin: 'http://evil.example' })).status, 403);
  const page = await call('GET', '/');
  assert.equal(page.status, 200);
  assert.match(page.headers['content-security-policy'], /script-src 'self'/);
  assert.equal((await call('GET', '/../server.js')).status, 404);
});

test('nothing can be answered before a key is enrolled', async () => {
  const item = store.createItem(ask());
  const r = await call('POST', '/api/prepare', { picks: [{ id: item.id, choice: 1, item_hash: sign.itemHash(item) }] });
  assert.equal(r.status, 400);
  assert.match(r.json.error, /No passkey/);
  assert.equal((await call('GET', '/api/state')).json.trust.enrolled, false);
});

test('enroll once, then a second enroll is refused', async () => {
  const body = { credential_id: owner.trust.credential_id, public_key_spki: owner.trust.public_key_spki };
  assert.equal((await call('POST', '/api/enroll', body)).status, 200);
  const again = fakePasskey(origin);
  const r = await call('POST', '/api/enroll', { credential_id: again.trust.credential_id, public_key_spki: again.trust.public_key_spki });
  assert.equal(r.status, 400);
  const st = (await call('GET', '/api/state')).json;
  assert.equal(st.trust.enrolled, true);
  assert.equal(st.trust.pinned, false);
  assert.match(st.trust.pin_command, /^sudo mkdir -p/);
});

test('full flow: three items, one signature, dq get says VERIFIED', async () => {
  const a = store.createItem(ask({ title: 'A', urgency: 'week' }));
  const b = store.createItem(ask({ title: 'B', urgency: 'now', text: 'draft' }));
  const c = store.createItem(ask({ title: 'C', risk: 'outward', kind: 'chat-draft', options: [], text: 'All assigned out and ready to go.', target: '#team', link: 'https://chat.example.com/c/C1', cost: 'none', undo: 'delete the draft' }));
  const st = (await call('GET', '/api/state')).json;
  const titles = st.open.map((i) => i.title);
  assert.ok(titles.indexOf('B') < titles.indexOf('C') && titles.indexOf('C') < titles.indexOf('A'));
  const hash = (id) => st.open.find((i) => i.id === id).item_hash;
  const p = (await call('POST', '/api/prepare', { picks: [
    { id: a.id, choice: 2, item_hash: hash(a.id), notes: 'beta please' },
    { id: b.id, choice: 1, item_hash: hash(b.id), edited_text: 'draft, shorter' },
    { id: c.id, choice: 1, item_hash: hash(c.id) },
  ] })).json;
  assert.equal(p.records.length, 3);

  const bad = await call('POST', '/api/commit', { records: p.records, assertion: fakePasskey(origin).assert(p.challenge) });
  assert.equal(bad.status, 400);
  const swapped = p.records.map((r) => ({ ...r, choice: 1, choice_label: 'Alpha' }));
  assert.equal((await call('POST', '/api/commit', { records: swapped, assertion: owner.assert(p.challenge) })).status, 400);
  assert.equal(store.check(a.id).state, 'OPEN');

  const ok = await call('POST', '/api/commit', { records: p.records, assertion: owner.assert(p.challenge) });
  assert.equal(ok.status, 200);
  assert.equal(ok.json.saved.length, 3);

  const dq = (id) => { try { return execFileSync(process.execPath, [path.join(__dirname, '..', 'bin', 'dq'), 'get', id], { encoding: 'utf8' }); } catch (e) { return e.stdout; } };
  assert.match(dq(a.id), /^VERIFIED choice=2 label="Beta" key=UNPINNED\nnotes: beta please/);
  assert.match(dq(b.id), /edited by the human, use this exact text\):\ndraft, shorter/);
  assert.match(dq(c.id), /^VERIFIED choice=1 label="I sent it"/);

  const after = (await call('GET', '/api/state')).json;
  assert.equal(after.log.length, 3);
  assert.ok(after.log.every((r) => r.verified));
  assert.equal(after.stats.at(-1).answers, 3);
  assert.equal(after.stats.at(-1).corrections, 2);
});

test('key test endpoint passes for the enrolled key and fails for another', async () => {
  const o = (await call('POST', '/api/test/options', {})).json;
  assert.equal((await call('POST', '/api/test', { challenge: o.challenge, assertion: owner.assert(o.challenge) })).json.ok, true);
  assert.equal((await call('POST', '/api/test', { challenge: o.challenge, assertion: fakePasskey(origin).assert(o.challenge) })).json.ok, false);
});

test('images are served only when an item lists them', async () => {
  const fs = require('fs');
  const png = path.join(process.env.DQ_HOME, 'shot.png');
  fs.writeFileSync(png, Buffer.from('89504e470d0a1a0a', 'hex'));
  const item = store.createItem(ask({ evidence: { images: [png, '/etc/passwd'] } }));
  assert.equal((await call('GET', `/api/image?id=${item.id}&n=0`)).status, 200);
  assert.equal((await call('GET', `/api/image?id=${item.id}&n=1`)).status, 404);
  assert.equal((await call('GET', `/api/image?id=${item.id}&n=7`)).status, 404);
  assert.equal((await call('GET', '/api/image?id=../x&n=0')).status, 404);
});
