'use strict';
// Answering from the menu bar and from notifications, and the system-wide
// shortcut. The Electron calls live in app/main.js; the choices
// they make are here, run under plain Node.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const quick = require('../app/quick');
const signer = require('../app/signer');

const item = (over = {}) => ({
  id: 'q-20261117-aaaaaa', title: 'Pick a sender', area: 'Engineering', item_hash: 'a'.repeat(64), mode: 'queue', risk: 'reversible',
  options: [{ label: 'Team address' }, { label: 'Founder address' }], recommended: 1, ...over,
});
const state = (open) => ({ open });

test('the menu bar lists the top 3 decisions you can answer, in queue order', () => {
  const open = [
    item({ id: 'q-20261117-000001', title: 'One' }),
    item({ id: 'q-20261117-000002', title: 'Spend', mode: 'attach', risk: 'outward' }),
    item({ id: 'q-20261117-000003', title: 'Sealed ticket comment', mode: 'sealed', risk: 'outward' }),
    item({ id: 'q-20261117-000004', title: 'Two' }),
    item({ id: 'q-20261117-000005', title: 'Three' }),
    item({ id: 'q-20261117-000006', title: 'Four' }),
  ];
  assert.deepEqual(quick.topAnswerable(state(open)).map((i) => i.title), ['One', 'Two', 'Three'], 'attach-only and sealed items need the window');
  const menu = quick.trayItems(state(open));
  assert.equal(menu.length, 3);
  assert.deepEqual(menu[0].options, [{ choice: 1, label: '1. Team address  (recommended)' }, { choice: 2, label: '2. Founder address' }]);
  assert.deepEqual(quick.trayItems(null), []);
  assert.ok(quick.trayItems(state([item({ title: 'x'.repeat(200) })]))[0].label.length <= 60);
});

test('a quick pick is exactly what the window would send, so it passes the same checks', () => {
  const p = quick.pickFor(item(), 2);
  assert.deepEqual(p, { id: 'q-20261117-aaaaaa', choice: 2, item_hash: 'a'.repeat(64), notes: '' });
  assert.ok(signer.validPicks([p]));
});

test('urgent notifications carry up to four options as buttons, only for plain decisions', () => {
  assert.deepEqual(quick.notificationActions(item()), [{ type: 'button', text: 'Team address' }, { type: 'button', text: 'Founder address' }]);
  const many = item({ options: ['A', 'B', 'C', 'D', 'E'].map((label) => ({ label })) });
  assert.equal(quick.notificationActions(many).length, 4);
  assert.deepEqual(quick.notificationActions(item({ mode: 'attach' })), []);
  assert.deepEqual(quick.notificationActions(item({ mode: 'sealed' })), []);
  assert.ok(quick.notificationActions(item({ options: [{ label: 'y'.repeat(80) }] }))[0].text.length <= 30);
});

test('main.js wires the menu bar, notification buttons and the shortcut to the signer, never around it', () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'app', 'main.js'), 'utf8');
  assert.match(main, /globalShortcut\.register\(quick\.GLOBAL_SHORTCUT/);
  assert.equal(quick.GLOBAL_SHORTCUT, 'Control+Alt+D');
  assert.match(main, /globalShortcut\.unregisterAll\(\)/);
  assert.match(main, /note\.on\('action', \(_e, index\) => \{ if \(item\) quickAnswer\(item, index \+ 1\); \}\)/);
  // Quick answers go through the same signer (Touch ID, server check) or open the window.
  const qa = main.slice(main.indexOf('async function quickAnswer'), main.indexOf('function trayMenu'));
  assert.match(qa, /if \(!nativeSigner \|\| !canSignHere\) \{ show\(item\.id\); return; \}/);
  assert.match(qa, /nativeSigner\.signPicks\(\[quick\.pickFor\(item, choice\)\]\)/);
  assert.doesNotMatch(qa, /api\/commit|writeItem|status = 'answered'/);
  // Only offered once the app key is pinned.
  assert.match(main, /canSignHere = !!\(st\.available && st\.pinned && !st\.mismatch\)/);
  assert.match(main, /const top = canSignHere \? quick\.trayItems\(lastState, 3\) : \[\];/);
  assert.match(main, /const actions = canSignHere && item \? quick\.notificationActions\(item\) : \[\];/);
});
