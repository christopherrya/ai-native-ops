'use strict';
// Hashing and passkey (WebAuthn) signature checks. Node built-ins only.
// Nothing here holds a secret: answers are signed by the owner's passkey in the
// browser and anyone can verify them with the public key.
const crypto = require('crypto');

// Fields a worker sets when it asks. The item hash covers exactly these, so a
// signed answer is bound to the text the owner saw.
const ASK_FIELDS = [
  'id', 'created', 'worker', 'area', 'title', 'question', 'options', 'recommended',
  'evidence', 'risk', 'kind', 'text', 'target', 'link', 'cost', 'undo',
  'urgency', 'due', 'expires', 'key',
];
const RECORD_FIELDS = [
  'v', 'item_id', 'item_hash', 'choice', 'choice_label', 'notes', 'edited_text', 'answered_at',
];

function canonical(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v === undefined ? null : v);
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  return '{' + Object.keys(v).sort().filter((k) => v[k] !== undefined)
    .map((k) => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
}

const sha256 = (b) => crypto.createHash('sha256').update(b).digest();
const b64u = (b) => Buffer.from(b).toString('base64url');
const unb64u = (s) => Buffer.from(String(s), 'base64url');

function pick(obj, fields) {
  const out = {};
  for (const f of fields) if (obj[f] !== undefined) out[f] = obj[f];
  return out;
}

const itemHash = (item) => sha256(canonical(pick(item, ASK_FIELDS))).toString('hex');
const answerRecord = (answer) => pick(answer, RECORD_FIELDS);
const answerDigest = (record) => sha256(canonical(answerRecord(record))).toString('hex');

// One passkey signature covers a whole batch: the challenge is a hash of the
// sorted answer digests.
function batchChallenge(digests) {
  return b64u(sha256(canonical({ v: 1, answers: [...digests].sort() })));
}

function fingerprint(trust) {
  const hex = sha256(unb64u(trust.public_key_spki)).toString('hex').slice(0, 16);
  return hex.match(/.{4}/g).join('-');
}

// Check one WebAuthn assertion against the trusted public key.
function verifyAssertion(trust, challenge, assertion) {
  const fail = (reason) => ({ ok: false, reason });
  try {
    if (!trust || !trust.public_key_spki) return fail('no trusted key');
    if (!assertion) return fail('no signature');
    const cdj = unb64u(assertion.clientDataJSON);
    const cd = JSON.parse(cdj.toString('utf8'));
    if (cd.type !== 'webauthn.get') return fail('wrong signature type');
    if (cd.challenge !== challenge) return fail('signature is for different answers');
    if (cd.origin !== trust.origin) return fail('signed on a different page: ' + cd.origin);
    const ad = unb64u(assertion.authenticatorData);
    if (ad.length < 37) return fail('bad authenticator data');
    if (!ad.subarray(0, 32).equals(sha256(trust.rp_id))) return fail('wrong site id');
    const flags = ad[32];
    if (!(flags & 0x01)) return fail('no user presence');
    if (!(flags & 0x04)) return fail('no user verification (Touch ID, Windows Hello, PIN or password)');
    const key = crypto.createPublicKey({ key: unb64u(trust.public_key_spki), format: 'der', type: 'spki' });
    const signed = Buffer.concat([ad, sha256(cdj)]);
    if (!crypto.verify('sha256', signed, key, unb64u(assertion.signature))) return fail('signature does not match the key');
    return { ok: true };
  } catch (e) {
    return fail('could not check signature: ' + e.message);
  }
}

// Native signatures. The optional Mac app signs with a Secure Enclave
// key that needs Touch ID for every use (app/native/dq-signer.swift). The key
// signs this fixed prefix plus the batch challenge, so a native signature can
// never be passed off as a passkey one or the other way round.
const NATIVE_TYPE = 'se-p256';
const NATIVE_PREFIX = 'decision-queue/native-answer/v1\n';
const nativeMessage = (challenge) => Buffer.from(NATIVE_PREFIX + challenge, 'utf8');

// Only checks the math. Used by the key test before pinning.
function verifyNativeSignature(publicKeySpki, challenge, proof) {
  const fail = (reason) => ({ ok: false, reason });
  try {
    if (!publicKeySpki) return fail('no app key');
    if (!proof || proof.type !== NATIVE_TYPE || !proof.signature) return fail('no signature');
    const key = crypto.createPublicKey({ key: unb64u(publicKeySpki), format: 'der', type: 'spki' });
    if (key.asymmetricKeyType !== 'ec' || key.asymmetricKeyDetails.namedCurve !== 'prime256v1') return fail('app key must be P-256');
    if (!crypto.verify('sha256', nativeMessage(challenge), { key, dsaEncoding: 'der' }, unb64u(proof.signature))) return fail('signature does not match the app key');
    return { ok: true };
  } catch (e) {
    return fail('could not check signature: ' + e.message);
  }
}

// Answers count only when the app key is pinned in the root-owned folder.
// An app key that sits only in the queue folder (which agents can write) is
// refused.
function verifyNative(native, challenge, proof) {
  if (!native || !native.public_key_spki) return { ok: false, reason: 'no app key' };
  if (!native.pinned) return { ok: false, reason: 'app key is not pinned' };
  return verifyNativeSignature(native.public_key_spki, challenge, proof);
}

// A proof is either a passkey assertion (WebAuthn) or a native signature.
function verifyProof(trust, challenge, proof, native) {
  if (proof && proof.type === NATIVE_TYPE) return verifyNative(native, challenge, proof);
  return verifyAssertion(trust, challenge, proof);
}

// Check the answer stored on an item. This is what `dq get` trusts. It never
// reads item.status. Passkey answers check against the passkey; app answers
// against the pinned app key. Both keys stay trusted, so old answers still
// verify.
function verifyAnswer(item, trust, native) {
  const fail = (reason) => ({ ok: false, reason });
  const a = item && item.answer;
  if (!a) return fail('no answer');
  if (!a.proof || !Array.isArray(a.proof.batch)) return fail('answer has no signature');
  if (a.item_id !== item.id) return fail('answer is for another item');
  if (a.item_hash !== itemHash(item)) return fail('item changed after it was answered');
  if (!a.proof.batch.includes(answerDigest(a))) return fail('answer was changed after signing');
  return verifyProof(trust, batchChallenge(a.proof.batch), a.proof, native);
}

module.exports = {
  ASK_FIELDS, RECORD_FIELDS, canonical, sha256, b64u, unb64u, pick,
  itemHash, answerRecord, answerDigest, batchChallenge, fingerprint,
  verifyAssertion, verifyAnswer,
  NATIVE_TYPE, NATIVE_PREFIX, nativeMessage, verifyNativeSignature, verifyNative, verifyProof,
};
