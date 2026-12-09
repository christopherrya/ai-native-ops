'use strict';
// A software stand-in for the owner's passkey, for tests only. It builds the same
// WebAuthn assertion a browser returns after Touch ID.
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const sign = require('../lib/sign');

function tempHome() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dq-test-'));
  process.env.DQ_HOME = path.join(dir, 'home');
  process.env.DQ_PINNED_DIR = path.join(dir, 'pinned');
  process.env.DQ_NO_AGENTS = '1';
  return dir;
}

function fakePasskey(origin = 'http://localhost:4747') {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const trust = {
    v: 1, credential_id: sign.b64u(crypto.randomBytes(16)), origin, rp_id: 'localhost',
    public_key_spki: sign.b64u(publicKey.export({ format: 'der', type: 'spki' })), enrolled_at: new Date().toISOString(),
  };
  function assert(challenge, { flags = 0x05, type = 'webauthn.get', from = origin, rp = 'localhost' } = {}) {
    const clientDataJSON = Buffer.from(JSON.stringify({ type, challenge, origin: from, crossOrigin: false }));
    const authenticatorData = Buffer.concat([sign.sha256(rp), Buffer.from([flags]), Buffer.from([0, 0, 0, 1])]);
    const signature = crypto.sign('sha256', Buffer.concat([authenticatorData, sign.sha256(clientDataJSON)]), privateKey);
    return { credential_id: trust.credential_id, authenticatorData: sign.b64u(authenticatorData), clientDataJSON: sign.b64u(clientDataJSON), signature: sign.b64u(signature) };
  }
  return { trust, assert };
}

const ask = (over = {}) => ({
  worker: { name: 'test-worker', job: 'abc12345' }, area: 'Setup', title: 'Pick a name', question: 'Which name?',
  options: ['Alpha', 'Beta'], recommended: 1, risk: 'read-only', urgency: 'today', ...over,
});

module.exports = { tempHome, fakePasskey, ask };
