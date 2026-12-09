'use strict';
// Layout checks for the optional Mac app: the window buttons must not cover
// the title, the right edge must not be cut off, the icons must exist, and a
// rise in the day bar is announced once.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const watch = require('../app/watch');
const icons = require('../app/make-icons');

const ROOT = path.join(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');

test('the window cannot get narrower than the layout supports', () => {
  const main = read('app', 'main.js');
  assert.match(main, /minWidth: 900,/);
  assert.match(main, /titleBarStyle: 'hiddenInset'/);
  assert.match(main, /trafficLightPosition: \{ x: 18, y: 19 \}/);
});

test('the header leaves room for the window buttons and is the drag area', () => {
  const app = read('web', 'src', 'App.tsx');
  assert.match(app, /isApp && 'app-drag pl-20'/, 'the 80px gap sits on the header itself, not inside the centered column');
  const css = read('web', 'src', 'index.css');
  assert.match(css, /\.app-drag \{ -webkit-app-region: drag; \}/);
  assert.match(css, /\.app-drag button, \.app-drag a, \.app-drag input \{ -webkit-app-region: no-drag; \}/);
});

test('nothing pushes the page sideways', () => {
  const app = read('web', 'src', 'App.tsx');
  assert.match(app, /min-h-screen min-w-0 overflow-x-clip/, 'the page never scrolls sideways');
  assert.match(app, /grid-cols-\[minmax\(0,1fr\)_380px\]/, 'the queue column can shrink');
  assert.match(app, /<section aria-labelledby="h-queue" className="min-w-0">/);
  assert.match(app, /min-w-0 truncate text-\[13px\]/, 'header counts truncate');
  assert.match(app, /Button variant="ghost" size="sm" className="shrink-0"/, 'Test key never shrinks off the edge');
  assert.match(read('web', 'src', 'index.css'), /overflow-wrap: anywhere;/, 'long paths and links wrap');
  const card = read('web', 'src', 'components', 'DecisionCard.tsx');
  assert.match(card, /grid-cols-\[auto_minmax\(0,1fr\)\]/);
  assert.match(card, /'min-w-0 scroll-mt-20/);
  // No fixed width wider than the smallest window.
  for (const f of ['App.tsx', 'components/DecisionCard.tsx', 'components/ProgressPanel.tsx', 'components/AnsweredLog.tsx']) {
    for (const m of read('web', 'src', f).matchAll(/(?<![\w-])(?:w|min-w)-\[(\d+)px\]/g)) assert.ok(Number(m[1]) <= 900, f + ': ' + m[0]);
  }
});

test('no logo in the header, and the icons are the three-bar queue mark', () => {
  assert.doesNotMatch(read('web', 'src', 'App.tsx'), /<img /);
  const bars = icons.markBars();
  assert.equal(bars.length, 3);
  assert.deepEqual(bars.map((b) => b.accent), [true, false, false], 'only the top bar is lit');
  for (const f of ['icon.icns', 'trayTemplate.png', 'trayTemplate@2x.png']) assert.ok(fs.statSync(path.join(ROOT, 'app', 'icons', f)).size > 0, f);
});

test('a rise in the day bar becomes one quiet notification', () => {
  const st = (pct, headline) => ({ open: [], progress: { state: 'ok', day: { pct, headline } } });
  assert.deepEqual(watch.dayRise(null, st(70)), { pct: 70, note: null }, 'first poll sets the baseline');
  assert.deepEqual(watch.dayRise(70, st(70)), { pct: 70, note: null });
  assert.deepEqual(watch.dayRise(70, st(65)), { pct: 65, note: null }, 'going down is quiet');
  assert.deepEqual(watch.dayRise(70, st(85, 'Lists are in.')), { pct: 85, note: { title: 'Day is at 85%', body: 'Up from 70%. Lists are in.' } });
  assert.deepEqual(watch.dayRise(70, { open: [], progress: { state: 'missing' } }), { pct: 70, note: null });
});

test('the watcher calls onDayRise once per rise', async () => {
  const polls = [70, 70, 80, 80, 75, 90].map((pct) => ({ open: [], progress: { state: 'ok', day: { pct } } }));
  const rises = [];
  const w = watch.createWatcher({
    fetchState: async () => polls.shift(), onUpdate() {}, onUrgent() {}, onDown() {}, onDayRise: (n) => rises.push(n.title),
    timers: { setInterval: () => 1, clearInterval() {} },
  });
  for (let k = 0; k < 6; k++) await w.tick();
  assert.deepEqual(rises, ['Day is at 80%', 'Day is at 90%']);
  assert.match(read('app', 'main.js'), /onDayRise: notifyDay/);
});
