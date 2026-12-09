'use strict';
// Measures the real page at 900, 1,280 and 1,700px wide, the way the Mac app
// shows it (inset title bar, app bridge present), and fails on sideways
// overflow or a title under the window buttons. Uses its own temp queue with
// long content, a hidden window and no Dock icon. Run: npm run check:layout
// Screenshots go to $LAYOUT_SHOTS if set.
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const WIDTHS = [900, 1280, 1700];
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dq-layout-'));
process.env.DQ_HOME = path.join(tmp, 'home');
process.env.DQ_PINNED_DIR = path.join(tmp, 'pinned');
process.env.DQ_NO_AGENTS = '1';
const store = require(path.join(ROOT, 'lib', 'store'));
const progress = require(path.join(ROOT, 'lib', 'progress'));
const { createServer } = require(path.join(ROOT, 'server'));

const long = 'https://tracker.example.com/issue/ABC-123/' + 'a-very-long-path-segment-without-spaces-'.repeat(6);
function seed() {
  store.ensure();
  store.createItem({ worker: { name: 'ABC-123 Onboarding guide rewrite and screenshot refresh with a long worker name', job: 'abc12345' }, area: 'Docs',
    title: 'Onboarding guide: approve the new first chapter and publish it (needs you in the docs session) ' + 'x'.repeat(80),
    question: 'Read this first: ' + long, options: ['Approve the chapter and publish it to the docs site tonight while traffic is low', 'Hold', 'Ask the team'],
    recommended: 1, risk: 'reversible', urgency: 'now', evidence: { text: long, files: [path.join(os.tmpdir(), 'a-very-long-folder-name', 'notes', 'previews', 'onboarding-chapter-one.md')], links: [long] } });
  store.createItem({ worker: { name: 'w', job: 'def67890' }, area: 'Support', title: 'Post the comment', question: 'Post it?', options: ['Yes', 'No'], recommended: 1,
    risk: 'outward', kind: 'ticket', text: long, target: long, cost: 'none', undo: 'delete the comment' });
  progress.write({ day: { pct: 80, headline: 'Today is about 80% done. ' + long }, goals: [{ id: 'g', title: 'Signup analytics: which channels bring in activated accounts', pct: 90, note: long, areas: ['Docs'] }], objectives: [{ n: 0, name: 'Docs', pct: 40, areas: ['Docs'] }], objectives_at: new Date().toISOString() });
}

async function measure(origin, width, shots) {
  const win = new BrowserWindow({
    width, height: 900, show: false, titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 18, y: 19 },
    webPreferences: { preload: path.join(__dirname, 'layout-preload.js'), contextIsolation: true, sandbox: false },
  });
  await win.loadURL(origin + '/');
  await new Promise((r) => setTimeout(r, 1500));
  const r = await win.webContents.executeJavaScript(`(() => {
    const de = document.documentElement;
    const vw = de.clientWidth;
    const h1 = document.querySelector('h1').getBoundingClientRect();
    const header = document.querySelector('[data-testid="header"]');
    // Text inside a box that clips it on purpose (truncate, scroll) doesn't count,
    // as long as that box itself fits. The page root's own clip doesn't excuse anything.
    const rootDiv = document.getElementById('root').firstElementChild;
    const clippedByOwnBox = (e) => {
      for (let p = e.parentElement; p && p !== rootDiv; p = p.parentElement) {
        if (getComputedStyle(p).overflowX !== 'visible' && p.getBoundingClientRect().right <= vw + 0.5) return true;
      }
      return false;
    };
    const past = (root) => [...root.querySelectorAll('*')].filter((e) => e.getClientRects().length && e.getBoundingClientRect().right > vw + 0.5 && !clippedByOwnBox(e));
    const cut = past(header).length;
    // The root clips sideways overflow, so also look for anything hidden by it.
    const hidden = past(document.body).map((e) => e.tagName.toLowerCase() + ' ' + (e.textContent || '').trim().slice(0, 40));
    return { vw, scrollWidth: de.scrollWidth, bodyScroll: document.body.scrollWidth, h1Left: h1.left, headerCut: cut, hidden };
  })()`);
  if (shots) fs.writeFileSync(path.join(shots, `layout-${width}.png`), (await win.webContents.capturePage()).toPNG());
  win.destroy();
  return r;
}

// Keep running between windows.
app.on('window-all-closed', () => {});

app.whenReady().then(async () => {
  if (app.dock) app.dock.hide();
  let failed = false;
  seed();
  const server = await createServer({ port: 0 });
  const origin = `http://localhost:${server.address().port}`;
  try {
    for (const w of WIDTHS) {
      const r = await measure(origin, w, process.env.LAYOUT_SHOTS);
      const problems = [];
      if (r.scrollWidth > r.vw) problems.push(`page is ${r.scrollWidth}px wide in a ${r.vw}px window`);
      if (r.headerCut) problems.push(`${r.headerCut} header element(s) past the right edge`);
      if (r.hidden.length) problems.push(`${r.hidden.length} element(s) cut off at the right edge, first: ${r.hidden[0]}`);
      if (r.h1Left < 80) problems.push(`header starts at ${Math.round(r.h1Left)}px, under the window buttons`);
      console.log(`${w}px: ${problems.length ? 'FAIL ' + problems.join('; ') : 'ok'} (scrollWidth ${r.scrollWidth}, title at ${Math.round(r.h1Left)}px)`);
      if (problems.length) failed = true;
    }
  } catch (e) {
    console.log('FAIL ' + e.message);
    failed = true;
  } finally {
    server.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  app.exit(failed ? 1 : 0);
});
