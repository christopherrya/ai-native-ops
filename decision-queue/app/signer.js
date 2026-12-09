'use strict';
// Signing in the app with Touch ID. The main process asks the
// server for the records to sign (/api/prepare), has dq-signer sign them with
// the Secure Enclave key (one fresh Touch ID per batch) and sends the
// signature to /api/commit. The server checks it against the pinned app key,
// exactly as dq get does. No Electron imports, so tests run it under Node.
const http = require('http');
const { execFile } = require('child_process');

// Must match NATIVE_PREFIX in the verifier, sign.js (test/app-signer.test.js checks it).
const NATIVE_PREFIX = 'decision-queue/native-answer/v1\n';
const nativeMessage = (challenge) => Buffer.from(NATIVE_PREFIX + challenge, 'utf8');
const b64u = (b) => Buffer.from(b).toString('base64url');

const ID_RE = /^q-\d{8}-[0-9a-f]{6}$/;
const HASH_RE = /^[0-9a-f]{64}$/;
const MAX_PICKS = 50;

// Picks come from the page; check their shape before they go anywhere.
function validPicks(picks) {
  if (!Array.isArray(picks) || picks.length === 0 || picks.length > MAX_PICKS) return false;
  return picks.every((p) => p && typeof p === 'object'
    && ID_RE.test(p.id) && Number.isInteger(p.choice) && p.choice >= 1 && p.choice <= 4
    && HASH_RE.test(p.item_hash) && typeof p.notes === 'string' && p.notes.length <= 4000
    && (p.edited_text === undefined || (typeof p.edited_text === 'string' && p.edited_text.length <= 100000)));
}

// The Touch ID prompt says what is being signed.
function touchIdReason(records, titles) {
  const n = records.length;
  const first = titles[0] ? ': ' + titles[0] : '';
  const more = n > 1 ? ` and ${n - 1} more` : '';
  const text = `sign ${n === 1 ? '1 answer' : n + ' answers'} in Decision Queue${first}${more}`;
  return text.length > 180 ? text.slice(0, 177) + '...' : text;
}

// POST to the local server with the Origin it requires.
function client(origin = 'http://localhost:4747') {
  const u = new URL(origin);
  function request(method, path, body) {
    return new Promise((resolve, reject) => {
      const data = body === undefined ? null : JSON.stringify(body);
      const req = http.request({
        host: '127.0.0.1', port: u.port, path, method,
        headers: { Host: u.host, Origin: origin, 'Content-Type': 'application/json', ...(data ? { 'Content-Length': Buffer.byteLength(data) } : {}) },
      }, (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          let json = null;
          try { json = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (_) { /* not json */ }
          if (res.statusCode >= 400) reject(new Error((json && json.error) || 'HTTP ' + res.statusCode));
          else resolve(json);
        });
      });
      req.on('error', reject);
      req.setTimeout(15000, () => req.destroy(new Error('server did not answer')));
      if (data) req.write(data);
      req.end();
    });
  }
  return { get: (p) => request('GET', p), post: (p, b) => request('POST', p, b || {}) };
}

// Run dq-signer and read its one line of JSON.
function helper(bin, run = execFile) {
  return (args) => new Promise((resolve, reject) => {
    run(bin, args, { timeout: 120000 }, (err, stdout) => {
      let out = null;
      try { out = JSON.parse(String(stdout || '').trim()); } catch (_) { /* below */ }
      if (out && out.error) return reject(Object.assign(new Error(out.error), { cancelled: out.error === 'cancelled' }));
      if (err || !out) return reject(new Error(err ? err.message : 'no output from dq-signer'));
      resolve(out);
    });
  });
}

function createSigner({ runHelper, api, blob }) {
  let busy = false;
  async function once(fn) {
    if (busy) return { ok: false, error: 'A signature is already waiting for Touch ID.' };
    busy = true;
    try { return await fn(); } catch (e) {
      return { ok: false, error: e.cancelled ? 'Touch ID was cancelled. Nothing was signed.' : e.message, cancelled: !!e.cancelled };
    } finally { busy = false; }
  }

  async function status() {
    let helperState;
    try { helperState = await runHelper(['status', '--blob', blob]); } catch (e) { helperState = { error: e.message }; }
    let server = { set_up: false };
    try { server = (await api.get('/api/state')).app_key || server; } catch (_) { /* server down */ }
    // The key the server holds must be the one in this Mac's Secure Enclave.
    const mismatch = !!(server.set_up && helperState.public_key_spki && server.public_key_spki !== helperState.public_key_spki);
    return {
      ok: true,
      mismatch,
      pin_command: !mismatch && server.pin_command && helperState.public_key_spki && server.pin_command.includes(helperState.public_key_spki) ? server.pin_command : null,
      available: !!(helperState.secure_enclave && helperState.biometry),
      key_on_mac: !!helperState.key,
      set_up: !!server.set_up,
      pinned: !!server.pinned,
      fingerprint: server.fingerprint || null,
      error: helperState.error || helperState.biometry_error || null,
    };
  }

  // Make the key in the Secure Enclave and save its public half as a
  // candidate. It counts only after the owner pins it with sudo.
  const setup = () => once(async () => {
    const made = await runHelper(['create', '--blob', blob]);
    const saved = await api.post('/api/app-key', { public_key_spki: made.public_key_spki });
    return { ok: true, fingerprint: saved.fingerprint, pin_command: saved.pin_command };
  });

  const signPicks = (picks) => once(async () => {
    if (!validPicks(picks)) return { ok: false, error: 'Bad picks.' };
    const prepared = await api.post('/api/prepare', { picks });
    const state = await api.get('/api/state');
    const titles = prepared.records.map((r) => (state.open.find((i) => i.id === r.item_id) || {}).title).filter(Boolean);
    const signed = await runHelper(['sign', '--blob', blob, '--reason', touchIdReason(prepared.records, titles), '--message', b64u(nativeMessage(prepared.challenge))]);
    const r = await api.post('/api/commit', { records: prepared.records, assertion: { type: 'se-p256', signature: signed.signature } });
    return { ok: true, saved: r.saved, skipped: r.skipped };
  });

  const testKey = () => once(async () => {
    const o = await api.post('/api/test/options', { app: true });
    const signed = await runHelper(['sign', '--blob', blob, '--reason', 'test your Decision Queue key', '--message', b64u(nativeMessage(o.challenge))]);
    const r = await api.post('/api/test', { challenge: o.challenge, assertion: { type: 'se-p256', signature: signed.signature } });
    return { ok: r.ok, error: r.ok ? undefined : r.reason, pinned: r.pinned, fingerprint: r.fingerprint };
  });

  return { status, setup, signPicks, testKey };
}

module.exports = { NATIVE_PREFIX, nativeMessage, validPicks, touchIdReason, client, helper, createSigner };
