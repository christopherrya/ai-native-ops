'use strict';
// Queue files: one JSON file per item under <home>/items. Node built-ins only.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const sign = require('./sign');
const policy = require('./policy');

// The data folder. DQ_HOME overrides it; server, dq, the app and tests all use this.
const home = () => process.env.DQ_HOME || path.join(os.homedir(), '.decision-queue');
const itemsDir = () => path.join(home(), 'items');
const trustFile = () => path.join(home(), 'trust', 'passkey.json');
const pinnedTrustFile = () => path.join(policy.PINNED_DIR(), policy.PINNED_KEYS.passkey);
const appKeyFile = () => path.join(home(), 'trust', policy.PINNED_KEYS.app);
const pinnedAppKeyFile = () => path.join(policy.PINNED_DIR(), policy.PINNED_KEYS.app);
const correctionsFile = () => path.join(home(), 'corrections.jsonl');
// When a worker first read a VERIFIED answer. Kept apart from
// the item so the signed item and answer never change.
const receiptsDir = () => path.join(home(), 'receipts');

const ID_RE = /^q-\d{8}-[0-9a-f]{6}$/;
const validId = (id) => typeof id === 'string' && ID_RE.test(id);

function ensure() {
  fs.mkdirSync(itemsDir(), { recursive: true });
  fs.mkdirSync(path.dirname(trustFile()), { recursive: true });
}

function writeAtomic(file, text) {
  const tmp = file + '.' + process.pid + '.' + crypto.randomBytes(4).toString('hex') + '.tmp';
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, file);
}

function newId(now = new Date()) {
  const d = now.toISOString().slice(0, 10).replace(/-/g, '');
  return 'q-' + d + '-' + crypto.randomBytes(3).toString('hex');
}

function itemPath(id) {
  if (!validId(id)) throw new Error('bad item id: ' + id);
  return path.join(itemsDir(), id + '.json');
}

function readItem(id) {
  try { return JSON.parse(fs.readFileSync(itemPath(id), 'utf8')); } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw e;
  }
}

function writeItem(item) {
  ensure();
  writeAtomic(itemPath(item.id), JSON.stringify(item, null, 2) + '\n');
  return item;
}

function listItems() {
  ensure();
  const out = [];
  for (const f of fs.readdirSync(itemsDir())) {
    if (!f.endsWith('.json') || !validId(f.slice(0, -5))) continue;
    try { out.push(JSON.parse(fs.readFileSync(path.join(itemsDir(), f), 'utf8'))); } catch (_) { /* skip unreadable */ }
  }
  return out;
}

function status(item, now = Date.now()) {
  if (item.status === 'withdrawn' || item.status === 'merged') return item.status;
  if (item.answer) return 'answered';
  if (item.expires && Date.parse(item.expires) < now) return 'expired';
  return 'open';
}

const str = (v) => (v === undefined || v === null ? '' : String(v).trim());

// Build and check the ask part of an item. Throws with a plain message.
function normalizeAsk(input, pol = policy.loadPolicy()) {
  const a = {};
  a.worker = { name: str(input.worker && input.worker.name) || 'unknown', job: str(input.worker && input.worker.job) };
  a.area = str(input.area) || policy.DEFAULT_AREA;
  a.title = str(input.title);
  a.question = str(input.question);
  a.risk = str(input.risk) || 'read-only';
  a.urgency = str(input.urgency) || 'today';
  if (!a.title) throw new Error('title is required');
  if (!a.question) throw new Error('question is required');
  if (!policy.RISKS.includes(a.risk)) throw new Error('risk must be one of: ' + policy.RISKS.join(', '));
  if (!policy.URGENCIES.includes(a.urgency)) throw new Error('urgency must be one of: ' + policy.URGENCIES.join(', '));
  for (const f of ['due', 'expires']) {
    if (str(input[f])) {
      const t = Date.parse(input[f]);
      if (Number.isNaN(t)) throw new Error(f + ' is not a date: ' + input[f]);
      a[f] = new Date(t).toISOString();
    }
  }
  for (const f of ['kind', 'text', 'target', 'link', 'cost', 'undo', 'key']) if (str(input[f])) a[f] = f === 'text' ? String(input[f]) : str(input[f]);
  if (a.link && !/^https?:\/\//i.test(a.link) && !/^slack:\/\//i.test(a.link)) throw new Error('link must start with http(s):// or slack://');
  // Optional: which progress bar this item blocks. Shown on the page only; not
  // part of the signed item hash.
  if (str(input.goal)) {
    a.goal = str(input.goal).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    if (!a.goal) throw new Error('goal must have letters or digits');
  }
  if (str(input.objective)) {
    const m = str(input.objective).match(/^(?:objective\s*|obj-?)?(\d{1,2})$/i);
    if (!m) throw new Error('objective must be a number, for example --objective 2');
    a.objective = Number(m[1]);
  }

  const ev = input.evidence || {};
  a.evidence = {
    text: str(ev.text),
    files: (ev.files || []).map(str).filter(Boolean),
    links: (ev.links || []).map(str).filter((l) => /^https?:\/\//i.test(l)),
    images: (ev.images || []).map(str).filter(Boolean),
  };

  let options = (input.options || []).map((o) => (typeof o === 'string' ? { label: str(o) } : { label: str(o.label), detail: str(o.detail) || undefined })).filter((o) => o.label);
  let recommended = Number(input.recommended) || 0;

  if (a.risk === 'outward') {
    if (!a.kind) throw new Error('outward items need --kind (' + Object.keys(pol.outward).join(', ') + ')');
    const mode = policy.modeFor(a, pol);
    if (mode === 'never') {
      throw new Error('Agents never send chat messages or email as the owner. Save a draft, then ask with --kind ' + (a.kind.startsWith('email') ? 'email-draft' : 'chat-draft') + ' and a --link to where the owner sends it.');
    }
    const missing = policy.sealedMissing(a);
    if (missing.length) throw new Error('outward items must show exactly what will happen. Missing: ' + missing.map((m) => '--' + m).join(', '));
    if (policy.DRAFT_KINDS.includes(a.kind) && options.length === 0) {
      options = [{ label: 'I sent it' }, { label: 'Dropped' }];
      recommended = 1;
    }
  }
  if (options.length < 2 || options.length > 4) throw new Error('give 2 to 4 options');
  if (recommended < 0 || recommended > options.length || !Number.isInteger(recommended)) throw new Error('recommend must be an option number');
  a.options = options;
  a.recommended = recommended;
  return a;
}

// Add an item. A repeat ask with the same worker and key replaces the open one.
function createItem(input, { now = new Date(), pol } = {}) {
  const ask = normalizeAsk(input, pol);
  if (ask.key) {
    const who = ask.worker.job || ask.worker.name;
    const dup = listItems().find((i) => status(i, now.getTime()) === 'open' && i.key === ask.key && ((i.worker.job || i.worker.name) === who));
    if (dup) {
      const kept = { id: dup.id, created: dup.created, ...ask, status: 'open', updated: now.toISOString() };
      if (dup.rank) kept.rank = dup.rank;
      return writeItem(kept);
    }
  }
  let id = newId(now);
  while (readItem(id)) id = newId(now);
  return writeItem({ id, created: now.toISOString(), ...ask, status: 'open' });
}

const URG = { now: 0, today: 1, week: 2, whenever: 3 };
const RISK = { outward: 0, reversible: 1, 'read-only': 2 };

// Overdue first, then urgency, then risk (outward first), then due date, then age.
function rankItems(items, now = Date.now()) {
  const k = (i) => {
    const due = i.due ? Date.parse(i.due) : Infinity;
    const urgency = (i.rank && i.rank.urgency) || i.urgency;
    return [due < now ? 0 : 1, URG[urgency] ?? 1, RISK[i.risk] ?? 2, due, Date.parse(i.created) || 0];
  };
  return [...items].sort((x, y) => {
    const a = k(x), b = k(y);
    for (let n = 0; n < a.length; n++) if (a[n] !== b[n]) return a[n] < b[n] ? -1 : 1;
    return 0;
  });
}

function setRank(id, urgency, note) {
  const item = readItem(id);
  if (!item) throw new Error('no such item: ' + id);
  if (!policy.URGENCIES.includes(urgency)) throw new Error('urgency must be one of: ' + policy.URGENCIES.join(', '));
  item.rank = { urgency, note: str(note) || undefined, at: new Date().toISOString() };
  return writeItem(item);
}

function withdraw(id, reason) {
  const item = readItem(id);
  if (!item) throw new Error('no such item: ' + id);
  if (item.answer) throw new Error('already answered');
  item.status = 'withdrawn';
  item.withdrawn = { at: new Date().toISOString(), reason: str(reason) || undefined };
  return writeItem(item);
}

// Fold duplicates into one item. Outward items are never merged: an approval
// covers one exact payload.
function merge(keepId, dupIds) {
  const keep = readItem(keepId);
  if (!keep) throw new Error('no such item: ' + keepId);
  const all = [keep, ...dupIds.map((d) => { const i = readItem(d); if (!i) throw new Error('no such item: ' + d); return i; })];
  if (all.some((i) => i.risk === 'outward')) throw new Error('outward items cannot be merged');
  for (const d of all.slice(1)) {
    if (status(d) !== 'open') throw new Error(d.id + ' is not open');
    d.status = 'merged';
    d.merged_into = keepId;
    writeItem(d);
  }
  return keep;
}

function markUsed(id) {
  const item = readItem(id);
  if (!item) throw new Error('no such item: ' + id);
  if (!item.answer) throw new Error('not answered');
  if (!item.used) { item.used = new Date().toISOString(); writeItem(item); }
  return item;
}

function loadTrust() {
  for (const [file, pinned] of [[pinnedTrustFile(), true], [trustFile(), false]]) {
    try {
      const t = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (t && t.public_key_spki) return { ...t, pinned, file };
    } catch (_) { /* try next */ }
  }
  return null;
}

// The Mac app's Secure Enclave key. The copy in the queue folder is only a
// candidate: answers signed with it count once the owner copies it to the
// root-owned pinned folder with sudo.
function loadAppKey() {
  for (const [file, pinned] of [[pinnedAppKeyFile(), true], [appKeyFile(), false]]) {
    try {
      const k = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (k && k.public_key_spki) return { ...k, pinned, file };
    } catch (_) { /* try next */ }
  }
  return null;
}

// The app key as it is saved and pinned. Only a P-256 public key is accepted.
function appKeyRecord(publicKeySpki, createdAt = new Date().toISOString()) {
  if (!/^[A-Za-z0-9_-]+$/.test(String(publicKeySpki || ''))) throw new Error('bad public key');
  const key = crypto.createPublicKey({ key: sign.unb64u(publicKeySpki), format: 'der', type: 'spki' });
  if (key.asymmetricKeyType !== 'ec' || key.asymmetricKeyDetails.namedCurve !== 'prime256v1') throw new Error('app key must be P-256');
  if (!/^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(createdAt)) throw new Error('bad date');
  return { v: 1, type: sign.NATIVE_TYPE, public_key_spki: publicKeySpki, access: 'secure-enclave, biometryCurrentSet', created_at: createdAt };
}

// The command the owner runs to pin the app key. Agents never run it.
// The key is written into the command instead of copied from the queue
// folder, so a key swapped into that folder after setup can't get pinned.
function appKeyPinCommand(record) {
  return policy.pinCommand(policy.PINNED_KEYS.app, appKeyRecord(record.public_key_spki, record.created_at));
}

// The same for the passkey: only the fields the check needs, from the
// enrolled copy, embedded in the command.
function passkeyPinCommand(trust) {
  const { v, credential_id, public_key_spki, origin, rp_id, enrolled_at } = trust;
  return policy.pinCommand(policy.PINNED_KEYS.passkey, { v, credential_id, public_key_spki, origin, rp_id, enrolled_at });
}

function saveAppKey(key) {
  key = appKeyRecord(key.public_key_spki, key.created_at);
  ensure();
  if (fs.existsSync(appKeyFile()) || fs.existsSync(pinnedAppKeyFile())) throw new Error('an app key is already set up');
  writeAtomic(appKeyFile(), JSON.stringify(key, null, 2) + '\n');
}

function saveTrust(trust) {
  ensure();
  if (fs.existsSync(trustFile()) || fs.existsSync(pinnedTrustFile())) throw new Error('a key is already enrolled');
  writeAtomic(trustFile(), JSON.stringify(trust, null, 2) + '\n');
}

function isoWeek(date) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const y = d.getUTCFullYear();
  const w = Math.ceil(((d - Date.UTC(y, 0, 1)) / 86400000 + 1) / 7);
  return y + '-W' + String(w).padStart(2, '0');
}

// A correction is a pick other than the recommendation, or edited text.
function correctionKinds(item, answer) {
  const kinds = [];
  if (item.recommended && answer.choice !== item.recommended) kinds.push('choice');
  if (answer.edited_text !== null && answer.edited_text !== undefined) kinds.push('edit');
  return kinds;
}

function logCorrection(item, answer) {
  const kinds = correctionKinds(item, answer);
  if (!kinds.length) return null;
  const line = {
    at: answer.answered_at, week: isoWeek(new Date(answer.answered_at)), kinds,
    item_id: item.id, area: item.area, worker: item.worker.name, risk: item.risk, kind: item.kind,
    title: item.title, question: item.question,
    recommended: item.recommended, recommended_label: item.recommended ? item.options[item.recommended - 1].label : null,
    chosen: answer.choice, chosen_label: answer.choice_label, notes: answer.notes,
    original_text: kinds.includes('edit') ? item.text : undefined, edited_text: kinds.includes('edit') ? answer.edited_text : undefined,
  };
  ensure();
  fs.appendFileSync(correctionsFile(), JSON.stringify(line) + '\n');
  return line;
}

// Answers and corrections per week, counted from the item files.
function weeklyStats(items = listItems()) {
  const weeks = {};
  for (const i of items) {
    if (!i.answer) continue;
    const w = isoWeek(new Date(i.answer.answered_at));
    weeks[w] = weeks[w] || { week: w, answers: 0, corrections: 0 };
    weeks[w].answers++;
    if (correctionKinds(i, i.answer).length) weeks[w].corrections++;
  }
  return Object.values(weeks).sort((a, b) => (a.week < b.week ? -1 : 1));
}

// Full check used by the CLI: is this a real answer the worker may act on?
function check(id, now = Date.now()) {
  let item = readItem(id);
  if (!item) return { state: 'MISSING', id };
  const out = { id };
  if (item.status === 'merged' && item.merged_into) {
    out.merged_into = item.merged_into;
    const target = readItem(item.merged_into);
    if (!target) return { ...out, state: 'MISSING' };
    item = target;
  }
  const st = status(item, now);
  out.item = item;
  if (st !== 'answered') return { ...out, state: st.toUpperCase() };
  const trust = loadTrust();
  const appKey = loadAppKey();
  const v = sign.verifyAnswer(item, trust, appKey);
  if (!v.ok) return { ...out, state: 'UNVERIFIED', reason: v.reason };
  const pol = policy.loadPolicy();
  const mode = policy.modeFor(item, pol);
  const a = item.answer;
  const edited = a.edited_text !== null && a.edited_text !== undefined;
  Object.assign(out, {
    pinned: item.answer.proof.type === sign.NATIVE_TYPE ? !!appKey.pinned : !!trust.pinned,
    signed_with: item.answer.proof.type === sign.NATIVE_TYPE ? 'app' : 'passkey', choice: a.choice, choice_label: a.choice_label, notes: a.notes,
    text: edited ? a.edited_text : item.text, text_edited: edited, answered_at: a.answered_at,
  });
  if (mode === 'attach' || mode === 'never') return { ...out, state: 'NOT-APPROVABLE', reason: 'this kind of action is approved in the worker session, not the queue' };
  if (mode === 'touchid' && out.signed_with !== 'app') return { ...out, state: 'NOT-APPROVABLE', reason: 'this kind of action counts only when signed with Touch ID in the Mac app' };
  if (item.risk === 'outward') {
    if (item.used) return { ...out, state: 'USED', reason: 'approval was already used at ' + item.used };
    if (now > Date.parse(a.answered_at) + pol.approval_window_hours * 3600000) return { ...out, state: 'EXPIRED', reason: 'approval is older than ' + pol.approval_window_hours + ' hours' };
  }
  return { ...out, state: 'VERIFIED' };
}

// The first time dq get or dq wait hands a worker a VERIFIED answer.
function markPickedUp(id, now = new Date()) {
  if (!validId(id)) return null;
  const file = path.join(receiptsDir(), id + '.json');
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8')).picked_up_at;
  fs.mkdirSync(receiptsDir(), { recursive: true });
  const at = now.toISOString();
  try { fs.writeFileSync(file, JSON.stringify({ id, picked_up_at: at }) + '\n', { flag: 'wx' }); } catch (_) { /* another reader got there first */ }
  return at;
}

function pickedUpAt(id) {
  try { return JSON.parse(fs.readFileSync(path.join(receiptsDir(), id + '.json'), 'utf8')).picked_up_at; } catch (_) { return null; }
}

// How the owner answered this same question before (same --key), newest first.
// Only signed answers count. Returns the run of identical picks at the top,
// mapped onto the options the item has now.
function answerHistory(item, answered, verify) {
  if (!item.key) return null;
  const past = answered
    .filter((i) => i.id !== item.id && i.key === item.key && i.answer && verify(i))
    .sort((a, b) => (a.answer.answered_at < b.answer.answered_at ? 1 : -1));
  if (!past.length) return null;
  const label = past[0].answer.choice_label;
  let times = 0;
  while (times < past.length && past[times].answer.choice_label === label) times += 1;
  const n = (item.options || []).findIndex((o) => (o.label || o) === label);
  return { label, times, of: past.length, choice: n === -1 ? null : n + 1 };
}

module.exports = {
  receiptsDir, markPickedUp, pickedUpAt, answerHistory,
  home, itemsDir, trustFile, pinnedTrustFile, correctionsFile, validId, ensure, writeAtomic, newId,
  readItem, writeItem, listItems, status, normalizeAsk, createItem, rankItems, setRank, withdraw, merge,
  markUsed, loadTrust, saveTrust, passkeyPinCommand, appKeyFile, pinnedAppKeyFile, loadAppKey, saveAppKey, appKeyRecord, appKeyPinCommand, isoWeek, correctionKinds, logCorrection, weeklyStats, check,
};
