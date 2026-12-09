'use strict';
// The signing page. This is the only page that calls the passkey API. It is
// plain DOM with no npm code, so nothing from a package runs where answers
// are signed. The Mac app and the main page send you here with the job in
// the URL fragment (#job=...); the server builds the records it signs.
// Any passkey with user verification works: Touch ID, Windows Hello, a phone
// or a security key with a PIN.
(function () {
  const $ = (id) => document.getElementById(id);
  const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const text = (s) => new TextDecoder().decode(unb64u(s));

  function el(tag, cls, ...kids) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    for (const k of kids) if (k !== null && k !== undefined) e.append(k);
    return e;
  }

  async function api(path, body) {
    const res = await fetch(path, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Request failed');
    return data;
  }

  function say(msg, bad) {
    $('msg').textContent = msg;
    $('msg').className = bad ? 'err' : '';
  }

  function readJob() {
    const m = /^#job=([A-Za-z0-9_-]+)$/.exec(location.hash);
    if (!m) return null;
    try {
      const job = JSON.parse(text(m[1]));
      if (job.v !== 1 || !['sign', 'enroll', 'test'].includes(job.action)) return null;
      if (job.action === 'sign' && !Array.isArray(job.picks)) return null;
      return job;
    } catch (_) { return null; }
  }

  const job = readJob();
  // Clear the fragment so a reload can't replay the job.
  history.replaceState(null, '', location.pathname);

  // Back to where you came from. The Mac app registers decision-queue:// and
  // comes to the front when the browser opens it.
  function goBack(result) {
    if (job && job.back === 'app') {
      $('back').href = 'decision-queue://' + result;
      $('back').textContent = 'Back to Decision Queue';
      $('back').hidden = false;
      location.href = 'decision-queue://' + result;
    } else {
      $('back').href = '/';
      $('back').hidden = false;
      if (result === 'signed') setTimeout(() => location.assign('/'), 1200);
    }
  }

  async function signChallenge(challenge, credentialId) {
    const a = await navigator.credentials.get({ publicKey: {
      challenge: unb64u(challenge), rpId: 'localhost', userVerification: 'required', timeout: 120000,
      allowCredentials: [{ type: 'public-key', id: unb64u(credentialId) }],
    } });
    return { credential_id: b64u(a.rawId), authenticatorData: b64u(a.response.authenticatorData), clientDataJSON: b64u(a.response.clientDataJSON), signature: b64u(a.response.signature) };
  }

  // Sign: the server rebuilds the records from the item files and checks each
  // item hash, so this page shows what is actually being signed.
  let prepared = null;
  async function prepare() {
    const [state, p] = await Promise.all([api('/api/state'), api('/api/prepare', { picks: job.picks })]);
    prepared = p;
    $('title').textContent = 'Sign ' + (p.records.length === 1 ? '1 answer' : p.records.length + ' answers');
    $('lead').textContent = 'Check them, then confirm with your passkey.';
    const list = $('list');
    list.replaceChildren();
    for (const r of p.records) {
      const i = state.open.find((x) => x.id === r.item_id) || { title: r.item_id };
      const li = el('li', null, el('strong', null, i.title), el('div', null, r.choice + '. ' + r.choice_label));
      if (r.notes) li.append(el('div', 'sub', 'Notes: ' + r.notes));
      if (i.risk === 'outward') li.append(el('div', 'sub', 'Outward · ' + (i.target || '') + ' · cost ' + (i.cost || '')), el('pre', null, r.edited_text !== null ? r.edited_text : (i.text || '')));
      else if (r.edited_text !== null) li.append(el('pre', null, r.edited_text));
      list.append(li);
    }
  }

  async function signNow() {
    $('go').disabled = true;
    say('Waiting for your passkey.');
    try {
      const assertion = await signChallenge(prepared.challenge, prepared.credential_id);
      const r = await api('/api/commit', { records: prepared.records, assertion });
      $('go').hidden = true;
      const left = r.skipped.length ? ' ' + r.skipped.length + ' changed before signing and stayed open.' : '';
      say('Signed and saved ' + (r.saved.length === 1 ? '1 answer.' : r.saved.length + ' answers.') + left);
      goBack('signed');
    } catch (e) {
      $('go').disabled = false;
      $('go').hidden = false;
      say('Not signed: ' + e.message, true);
      $('back').hidden = false;
      if (job.back === 'app') $('back').href = 'decision-queue://cancelled';
    }
  }

  async function enroll() {
    say('Waiting for your passkey.');
    try {
      const o = await api('/api/enroll/options', {});
      const cred = await navigator.credentials.create({ publicKey: {
        challenge: unb64u(o.challenge), rp: { name: 'Decision queue', id: o.rp_id },
        user: { id: unb64u(o.user_id), name: 'decision-queue', displayName: 'Decision queue' },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
        authenticatorSelection: { userVerification: 'required', residentKey: 'preferred' },
        attestation: 'none', timeout: 120000,
      } });
      const spki = cred.response.getPublicKey();
      if (!spki || cred.response.getPublicKeyAlgorithm() !== -7) throw new Error('this passkey type is not supported');
      await api('/api/enroll', { credential_id: b64u(cred.rawId), public_key_spki: b64u(spki) });
      say('Passkey saved. Press Test key next, then pin it.');
      goBack('enrolled');
    } catch (e) { say('Setup did not finish: ' + e.message, true); $('go').hidden = false; }
  }

  async function testKey() {
    say('Waiting for your passkey.');
    try {
      const o = await api('/api/test/options', {});
      const r = await api('/api/test', { challenge: o.challenge, assertion: await signChallenge(o.challenge, o.credential_id) });
      if (r.ok) { say('Test passed. This is your key (' + r.fingerprint + ').'); goBack('tested'); }
      else { say('Test failed: ' + r.reason + '. Do not pin this key.', true); $('go').hidden = false; }
    } catch (e) { say('Test did not finish: ' + e.message, true); $('go').hidden = false; }
  }

  async function start() {
    if (!window.PublicKeyCredential) { say('This browser has no passkey support. Open ' + location.origin + ' in a current Chrome, Edge, Safari or Firefox.', true); return; }
    if (!job) {
      $('lead').textContent = 'Nothing to sign. Pick answers in Decision Queue first.';
      $('back').hidden = false;
      return;
    }
    if (job.action === 'enroll') {
      $('title').textContent = 'Set up a passkey';
      $('lead').textContent = 'This makes the passkey that signs your answers.';
      $('go').textContent = 'Set up a passkey';
      $('go').onclick = enroll;
      $('go').hidden = false;
      return;
    }
    if (job.action === 'test') {
      $('title').textContent = 'Test your key';
      $('lead').textContent = 'Your passkey signs a test message and the server checks it against your key.';
      $('go').textContent = 'Test key';
      $('go').onclick = testKey;
      $('go').hidden = false;
      testKey();
      return;
    }
    try { await prepare(); } catch (e) { say(e.message, true); $('back').hidden = false; return; }
    $('go').onclick = signNow;
    $('go').hidden = false;
    // Ask right away; browsers allow it because this tab just opened in front.
    // If it refuses, the button is there.
    signNow();
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !$('go').hidden && !$('go').disabled) { e.preventDefault(); $('go').click(); }
  });
  start();
})();
