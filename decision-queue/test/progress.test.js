'use strict';
// Progress panel: the JSON reader, the bars, matching open items to bars, the
// dq commands and what the page gets from /api/state.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { execFileSync } = require('child_process');
const { tempHome, ask } = require('./helpers');

tempHome();
const store = require('../lib/store');
const sign = require('../lib/sign');
const progress = require('../lib/progress');
const { createServer } = require('../server');
const PUBLIC = path.join(__dirname, '..', 'public');
const DQ = path.join(__dirname, '..', 'bin', 'dq');

const sample = (over = {}) => ({
  updated_at: new Date().toISOString(),
  day: { pct: 75, headline: 'The release waits on one review' },
  goals: [
    { id: 'release', title: 'Release 2.4 ready', pct: 65, note: 'Dry run running', areas: ['Engineering'] },
    { title: 'Merge the open PRs', pct: 100, note: '#12 to #17 merged' },
  ],
  objectives: [
    { n: 2, name: 'Objective 2 · Cut support tickets by a third', pct: 19.44, areas: ['Engineering'] },
    { n: 0, name: 'Launch the self-serve plan', pct: 4.55 },
  ],
  ...over,
});

let server, port;
function get(p) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: p, headers: { Host: `localhost:${port}` } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, json: JSON.parse(Buffer.concat(chunks).toString() || 'null') }));
    }).on('error', reject);
  });
}
const dq = (...args) => {
  try { return { code: 0, out: execFileSync(process.execPath, [DQ, ...args], { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }) }; } catch (e) { return { code: e.status, out: e.stdout + e.stderr }; }
};

test.before(async () => { server = await createServer({ port: 0 }); port = server.address().port; });
test.after(() => server.close());

test('bars are 20 blocks, one per 5%', () => {
  assert.equal(progress.bar(0), '░'.repeat(20));
  assert.equal(progress.bar(100), '█'.repeat(20));
  assert.equal(progress.bar(75), '█'.repeat(15) + '░'.repeat(5));
  assert.equal(progress.bar(4.55), '█' + '░'.repeat(19));
  assert.equal(progress.bar(250), '█'.repeat(20));
  assert.equal(progress.bar('junk'), '░'.repeat(20));
  for (const p of [0, 3, 37, 62.5, 99, 100]) assert.equal([...progress.bar(p)].length, 20);
});

test('reader: missing file, bad JSON and bad shape never throw', () => {
  fs.rmSync(progress.file(), { force: true });
  assert.equal(progress.read().state, 'missing');
  fs.mkdirSync(path.dirname(progress.file()), { recursive: true });
  fs.writeFileSync(progress.file(), '{not json');
  assert.equal(progress.read().state, 'error');
  fs.writeFileSync(progress.file(), JSON.stringify({ goals: [] }));
  assert.match(progress.read().error, /day\.pct is required/);
  fs.writeFileSync(progress.file(), JSON.stringify(sample({ objectives: [{ n: 1, pct: 5 }, { n: 1, pct: 6 }] })));
  assert.match(progress.read().error, /listed twice/);
});

test('reader cleans what was written', () => {
  const d = progress.normalize(sample({ day: { pct: 140 }, goals: [{ title: 'Same', pct: -5 }, { title: 'Same', pct: '40' }] }));
  assert.equal(d.day.pct, 100);
  assert.deepEqual(d.goals.map((g) => [g.id, g.pct]), [['same', 0], ['same-2', 40]]);
  assert.deepEqual(d.objectives.map((o) => o.n), [0, 2], 'sorted by number');
  assert.equal(d.objectives[1].name, 'Cut support tickets by a third', 'prefix dropped');
  assert.deepEqual(d.objectives[1].areas, ['Engineering'], 'areas come from the file');
  assert.deepEqual(d.objectives[0].areas, [], 'no built-in area mapping');
  assert.throws(() => progress.normalize(sample({ goals: [{ pct: 5 }] })), /needs a title/);
  assert.throws(() => progress.normalize([]), /JSON object/);
});

test('tagged items match only their tag; untagged ones match by area', () => {
  const d = progress.normalize(sample());
  const [goal] = d.goals, obj2 = d.objectives.find((o) => o.n === 2), obj0 = d.objectives.find((o) => o.n === 0);
  const byArea = { area: 'Engineering' };
  assert.ok(progress.matches(byArea, goal, 'goal'));
  assert.ok(progress.matches(byArea, obj2, 'objective'));
  const tagged = { area: 'Engineering', objective: 0 };
  assert.ok(progress.matches(tagged, obj0, 'objective'));
  assert.ok(!progress.matches(tagged, obj2, 'objective'), 'tag wins over area');
  assert.ok(!progress.matches(tagged, goal, 'goal'));
  assert.ok(progress.matches({ area: 'Setup', goal: 'Release' }, goal, 'goal'), 'goal tag is matched as a slug');
  assert.ok(!progress.matches({ area: 'Engineering' }, obj0, 'objective'), 'an objective without areas matches only tagged items');
});

test('dq ask takes --goal and --objective; the tag stays outside the signed hash', () => {
  const a = store.createItem(ask({ goal: 'Release 2.4', objective: 'Objective 2' }));
  assert.equal(a.goal, 'release-2-4');
  assert.equal(a.objective, 2);
  assert.equal(sign.itemHash(a), sign.itemHash({ ...a, goal: undefined, objective: undefined }));
  assert.throws(() => store.createItem(ask({ objective: 'soon' })), /objective must be a number/);
  const id = dq('ask', '--worker', 'w', '--area', 'Docs', '--title', 'T', '--question', 'Q?', '--option', 'A', '--option', 'B', '--objective', '0').out.trim();
  assert.equal(store.readItem(id).objective, 0);
  store.withdraw(a.id); store.withdraw(id);
});

test('dq progress set saves the file; dq progress prints the bars', () => {
  const src = path.join(process.env.DQ_HOME, 'in.json');
  fs.writeFileSync(src, JSON.stringify(sample()));
  const r = dq('progress', 'set', src);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /day 75%\s+2 goals\s+2 objectives/);
  assert.equal(progress.read().state, 'ok');
  const out = dq('progress').out;
  assert.match(out, /^Day ███████████████░░░░░ 75%/);
  assert.match(out, /Objective 0 · Launch the self-serve plan\s+█░{19} 4\.6%/);
  fs.writeFileSync(src, '{"goals": []}');
  assert.notEqual(dq('progress', 'set', src).code, 0);
  assert.equal(progress.read().state, 'ok', 'a bad write leaves the old file');
});

test('/api/state carries the panel, and items that block the most come first', async () => {
  progress.write(sample());
  const week = store.createItem(ask({ title: 'Setup thing', area: 'Setup', urgency: 'now' }));
  const pt = store.createItem(ask({ title: 'Release split', area: 'Engineering', urgency: 'week' }));
  const ai = store.createItem(ask({ title: 'Plan limits', area: 'Setup', objective: 0, urgency: 'today' }));
  const st = (await get('/api/state')).json;
  assert.equal(st.progress.state, 'ok');
  assert.equal(st.progress.day.bar, '█'.repeat(15) + '░'.repeat(5));
  assert.equal(st.progress.stale, false);
  assert.equal(st.progress.blocks, undefined);
  const goal = st.progress.goals.find((g) => g.id === 'release');
  assert.deepEqual(goal.items, [pt.id]);
  assert.deepEqual(st.progress.objectives.find((o) => o.n === 0).items, [ai.id]);
  assert.deepEqual(st.open.map((i) => i.title), ['Release split', 'Plan limits', 'Setup thing'], 'blocks 2, then 1, then 0');
  assert.deepEqual(st.open.map((i) => i.blocks), [2, 1, 0]);
  assert.equal(st.open[1].objective, 0);
  for (const i of [week, pt, ai]) store.withdraw(i.id);
});

test('an old progress file is marked stale; a missing one still loads the page', async () => {
  progress.write(sample({ updated_at: new Date(Date.now() - 13 * 3600000).toISOString() }));
  assert.equal((await get('/api/state')).json.progress.stale, true);
  fs.rmSync(progress.file());
  const st = (await get('/api/state')).json;
  assert.equal(st.progress.state, 'missing');
});

test('the page has the panel between the decisions and the answered log', () => {
  // The page is React; the order lives in web/src/App.tsx.
  const web = path.join(__dirname, '..', 'web', 'src');
  const app = fs.readFileSync(path.join(web, 'App.tsx'), 'utf8');
  const cards = app.indexOf('id="h-queue"'), prog = app.indexOf('id="h-progress"'), log = app.indexOf('id="h-log"');
  assert.ok(cards > 0 && cards < prog && prog < log, 'decisions, then progress, then answered');
  const panel = fs.readFileSync(path.join(web, 'components', 'ProgressPanel.tsx'), 'utf8');
  for (const part of ['ProgressPanel', 'Cells', 'onJump', "Today's goals", 'Objectives']) assert.ok(panel.includes(part), part);
  assert.ok(app.includes('jumpTo') && app.includes('S.progress'), 'the panel gets the state and can jump to a card');
  assert.ok(fs.readFileSync(path.join(web, 'components', 'DecisionCard.tsx'), 'utf8').includes('Blocks '), 'blocks chip');
  assert.ok(fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8').includes('<div id="root">'));
});
