'use strict';
// Local web app for the decision queue. Binds to 127.0.0.1 only and holds no
// secret: answers are signed in the browser by the owner's passkey.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const store = require('./lib/store');
const sign = require('./lib/sign');
const policy = require('./lib/policy');
const answers = require('./lib/answers');
const workers = require('./lib/workers');
const progress = require('./lib/progress');

const PUBLIC = path.join(__dirname, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };
const IMAGES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp' };

function send(res, code, body, type = 'application/json; charset=utf-8') {
  res.writeHead(code, {
    'Content-Type': type,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'self'; img-src 'self'; style-src 'self'; script-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > 2 << 20) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch (e) { reject(new Error('bad JSON')); } });
    req.on('error', reject);
  });
}

let blockedCache = { at: 0, list: [] };
async function blocked(open) {
  if (process.env.DQ_NO_AGENTS) return [];
  if (Date.now() - blockedCache.at > 30000) {
    blockedCache = { at: Date.now(), list: blockedCache.list };
    workers.blockedWithoutItem(open).then((list) => { blockedCache = { at: Date.now(), list }; }).catch(() => {});
  }
  const jobs = new Set(open.map((i) => i.worker.job));
  return blockedCache.list.filter((w) => !jobs.has(w.job));
}

function currentBuild() {
  try { return (fs.readFileSync(path.join(__dirname, 'public', 'index.html'), 'utf8').match(/app-[\w-]+\.js/) || [null])[0]; } catch (_) { return null; }
}

async function state() {
  const now = Date.now();
  const pol = policy.loadPolicy();
  const trust = store.loadTrust();
  const appKey = store.loadAppKey();
  const items = store.listItems();
  const ranked = store.rankItems(items.filter((i) => store.status(i, now) === 'open'), now);
  const prog = progress.view(ranked, { now });
  // Items that block the most progress bars come first; ties keep the queue rank.
  const open = ranked.map((i, n) => [i, n]).sort((x, y) => (prog.blocks[y[0].id] - prog.blocks[x[0].id]) || (x[1] - y[1])).map(([i]) => i);
  // Signed answers, for "you picked this before" hints.
  const answered = items.filter((i) => i.answer);
  const verifiedIds = new Set(answered.filter((i) => sign.verifyAnswer(i, trust, appKey).ok).map((i) => i.id));
  const view = (i) => ({
    ...sign.pick(i, sign.ASK_FIELDS), rank: i.rank, item_hash: sign.itemHash(i), mode: policy.modeFor(i, pol),
    goal: i.goal, objective: i.objective, blocks: prog.blocks[i.id] || 0,
    history: store.answerHistory(i, answered, (x) => verifiedIds.has(x.id)),
    evidence: { ...i.evidence, images: (i.evidence.images || []).map((_, n) => `/api/image?id=${i.id}&n=${n}`) },
  });
  const log = items.filter((i) => i.answer).sort((a, b) => (a.answer.answered_at < b.answer.answered_at ? 1 : -1)).slice(0, 100).map((i) => {
    const v = sign.verifyAnswer(i, trust, appKey);
    return {
      id: i.id, title: i.title, area: i.area, worker: i.worker, risk: i.risk, kind: i.kind,
      choice: i.answer.choice, choice_label: i.answer.choice_label, notes: i.answer.notes,
      edited: i.answer.edited_text !== null && i.answer.edited_text !== undefined,
      signed_with: i.answer.proof && i.answer.proof.type === sign.NATIVE_TYPE ? 'app' : 'passkey',
      created: i.created, picked_up_at: store.pickedUpAt(i.id),
      correction: store.correctionKinds(i, i.answer), answered_at: i.answer.answered_at, verified: v.ok, reason: v.reason, used: i.used,
    };
  });
  return {
    now: new Date(now).toISOString(),
    open: open.map(view),
    log,
    stats: store.weeklyStats(items).slice(-8),
    week: store.isoWeek(new Date(now)),
    blocked: await blocked(open),
    progress: { ...prog, blocks: undefined },
    trust: trust ? { enrolled: true, pinned: trust.pinned, fingerprint: sign.fingerprint(trust), credential_id: trust.credential_id, pin_command: trust.pinned ? null : store.passkeyPinCommand(trust) } : { enrolled: false },
    // The optional Mac app's Touch ID key.
    app_key: appKey ? { set_up: true, pinned: appKey.pinned, fingerprint: sign.fingerprint(appKey), created_at: appKey.created_at, public_key_spki: appKey.public_key_spki, pin_command: appKey.pinned ? null : store.appKeyPinCommand(appKey) } : { set_up: false },
    approval_window_hours: pol.approval_window_hours,
    // The page script the server serves now; an open page on an older one reloads.
    build: currentBuild(),
  };
}

function createServer({ port = 4747 } = {}) {
  const server = http.createServer(async (req, res) => {
    try {
      const actual = server.address().port;
      const hosts = [`localhost:${actual}`, `127.0.0.1:${actual}`];
      if (!hosts.includes(req.headers.host)) return send(res, 403, { error: 'local only' });
      const origin = `http://localhost:${actual}`;
      const url = new URL(req.url, origin);

      if (req.method === 'GET') {
        // Passkeys need the name "localhost", so send 127.0.0.1 visitors there.
        if (req.headers.host !== hosts[0] && !url.pathname.startsWith('/api/')) {
          res.writeHead(302, { Location: origin + url.pathname }); return res.end();
        }
        if (url.pathname === '/api/state') return send(res, 200, await state());
        if (url.pathname === '/api/image') {
          const item = store.validId(url.searchParams.get('id')) && store.readItem(url.searchParams.get('id'));
          const file = item && (item.evidence.images || [])[Number(url.searchParams.get('n'))];
          const type = file && IMAGES[path.extname(file).toLowerCase()];
          if (!type || !fs.existsSync(file) || fs.statSync(file).size > 15 << 20) return send(res, 404, { error: 'no image' });
          return send(res, 200, fs.readFileSync(file), type);
        }
        const name = url.pathname === '/' ? 'index.html' : path.basename(url.pathname);
        const file = path.join(PUBLIC, name);
        if (TYPES[path.extname(name)] && fs.existsSync(file)) return send(res, 200, fs.readFileSync(file), TYPES[path.extname(name)]);
        return send(res, 404, { error: 'not found' });
      }

      if (req.method !== 'POST') return send(res, 405, { error: 'method' });
      if (req.headers.origin !== origin) return send(res, 403, { error: 'wrong origin' });
      const body = await readBody(req);

      if (url.pathname === '/api/enroll/options') {
        return send(res, 200, { challenge: sign.b64u(crypto.randomBytes(32)), user_id: sign.b64u(crypto.randomBytes(16)), rp_id: 'localhost' });
      }
      if (url.pathname === '/api/enroll') {
        if (!body.credential_id || !body.public_key_spki) return send(res, 400, { error: 'missing key' });
        const key = crypto.createPublicKey({ key: sign.unb64u(body.public_key_spki), format: 'der', type: 'spki' });
        if (key.asymmetricKeyType !== 'ec') return send(res, 400, { error: 'key must be ES256' });
        store.saveTrust({ v: 1, credential_id: body.credential_id, public_key_spki: body.public_key_spki, origin, rp_id: 'localhost', enrolled_at: new Date().toISOString() });
        return send(res, 200, { ok: true });
      }
      if (url.pathname === '/api/test/options') {
        const trust = store.loadTrust();
        if (!trust && body.app) return send(res, 200, { challenge: sign.b64u(crypto.randomBytes(32)) });
        if (!trust) return send(res, 400, { error: 'No passkey enrolled yet.' });
        return send(res, 200, { challenge: sign.b64u(crypto.randomBytes(32)), credential_id: trust.credential_id });
      }
      if (url.pathname === '/api/app-key') {
        // Saves a candidate only. It signs nothing that counts until the owner pins it.
        store.saveAppKey({ public_key_spki: body.public_key_spki });
        const k = store.loadAppKey();
        return send(res, 200, { ok: true, fingerprint: sign.fingerprint(k), pin_command: k.pinned ? null : store.appKeyPinCommand(k) });
      }
      if (url.pathname === '/api/test' && body.assertion && body.assertion.type === sign.NATIVE_TYPE) {
        const k = store.loadAppKey();
        const v = sign.verifyNativeSignature(k && k.public_key_spki, body.challenge, body.assertion);
        return send(res, 200, { ok: v.ok, reason: v.reason, pinned: !!(k && k.pinned), fingerprint: k ? sign.fingerprint(k) : null });
      }
      if (url.pathname === '/api/test') {
        const trust = store.loadTrust();
        const v = sign.verifyAssertion(trust, body.challenge, body.assertion);
        return send(res, 200, { ok: v.ok, reason: v.reason, pinned: !!(trust && trust.pinned), fingerprint: trust ? sign.fingerprint(trust) : null });
      }
      if (url.pathname === '/api/prepare') return send(res, 200, answers.prepare(body.picks));
      if (url.pathname === '/api/commit') return send(res, 200, answers.commit(body.records, body.assertion));
      return send(res, 404, { error: 'not found' });
    } catch (e) {
      send(res, 400, { error: e.message });
    }
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

module.exports = { createServer, state };

if (require.main === module) {
  const port = Number(process.env.DQ_PORT) || 4747;
  store.ensure();
  createServer({ port }).then((s) => {
    console.log(`Decision queue: http://localhost:${s.address().port}  (files in ${store.home()})`);
  }).catch((e) => { console.error('Could not start: ' + e.message); process.exit(1); });
}
