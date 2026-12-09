'use strict';
// Turning the owner's staged picks into signed answers. The server calls prepare()
// to build the records and the challenge, the browser signs the challenge with
// the passkey, and commit() checks the signature before anything is written.
const store = require('./store');
const sign = require('./sign');
const policy = require('./policy');

function prepare(picks, now = new Date()) {
  const trust = store.loadTrust();
  const appKey = store.loadAppKey();
  if (!trust && !(appKey && appKey.pinned)) throw new Error(appKey ? 'Signature check failed: app key is not pinned' : 'No passkey enrolled yet.');
  if (!Array.isArray(picks) || picks.length === 0) throw new Error('Nothing staged.');
  const pol = policy.loadPolicy();
  const seen = new Set();
  const records = picks.map((p) => {
    const item = store.readItem(p.id);
    if (!item) throw new Error('No such item: ' + p.id);
    if (seen.has(item.id)) throw new Error('Item staged twice: ' + item.id);
    seen.add(item.id);
    if (store.status(item, now.getTime()) !== 'open') throw new Error('"' + item.title + '" is no longer open.');
    const hash = sign.itemHash(item);
    if (p.item_hash !== hash) throw new Error('"' + item.title + '" changed since you looked at it. Reload and pick again.');
    const mode = policy.modeFor(item, pol);
    if (mode !== 'queue' && mode !== 'sealed' && mode !== 'touchid') throw new Error('"' + item.title + '" has to be approved in the agent\'s own session.');
    const choice = Number(p.choice);
    if (!Number.isInteger(choice) || choice < 1 || choice > item.options.length) throw new Error('Bad choice for "' + item.title + '".');
    let edited = null;
    if (typeof p.edited_text === 'string' && item.text !== undefined && p.edited_text !== item.text) edited = p.edited_text;
    return {
      v: 1, item_id: item.id, item_hash: hash, choice, choice_label: item.options[choice - 1].label,
      notes: String(p.notes || '').trim(), edited_text: edited, answered_at: now.toISOString(),
    };
  });
  const digests = records.map(sign.answerDigest);
  return { records, challenge: sign.batchChallenge(digests), credential_id: trust ? trust.credential_id : null };
}

// assertion is a passkey assertion from the browser or a native signature
// from the Mac app ({ type: 'se-p256', signature }).
function commit(records, assertion, now = new Date()) {
  const trust = store.loadTrust();
  const appKey = store.loadAppKey();
  if (!trust && !appKey) throw new Error('No passkey enrolled yet.');
  if (!Array.isArray(records) || records.length === 0) throw new Error('Nothing to save.');
  const clean = records.map(sign.answerRecord);
  const digests = clean.map(sign.answerDigest);
  const v = sign.verifyProof(trust, sign.batchChallenge(digests), assertion, appKey);
  if (!v.ok) throw new Error('Signature check failed: ' + v.reason);
  const proof = assertion.type === sign.NATIVE_TYPE ? {
    batch: digests, type: sign.NATIVE_TYPE, key_fingerprint: sign.fingerprint(appKey), signature: assertion.signature,
  } : {
    batch: digests, credential_id: assertion.credential_id || trust.credential_id,
    authenticatorData: assertion.authenticatorData, clientDataJSON: assertion.clientDataJSON, signature: assertion.signature,
  };
  const pol = policy.loadPolicy();
  const saved = [], skipped = [];
  for (const rec of clean) {
    const item = store.readItem(rec.item_id);
    if (!item || store.status(item, now.getTime()) !== 'open' || sign.itemHash(item) !== rec.item_hash) {
      skipped.push({ id: rec.item_id, reason: 'changed or closed before the signature arrived' });
      continue;
    }
    if (proof.type !== sign.NATIVE_TYPE && policy.modeFor(item, pol) === 'touchid') {
      skipped.push({ id: rec.item_id, reason: 'needs Touch ID in the Mac app' });
      continue;
    }
    item.answer = { ...rec, proof };
    item.status = 'answered';
    store.writeItem(item);
    store.logCorrection(item, rec);
    saved.push(item.id);
  }
  return { saved, skipped };
}

module.exports = { prepare, commit };
