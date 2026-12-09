'use strict';
// Decision Queue for the Mac (optional). A window onto the queue server that
// launchd runs at http://localhost:4747, plus a Dock badge, a menu-bar count,
// notifications for urgent items and launch at login. The server, the dq CLI
// and the data folder ($DQ_HOME, default ~/.decision-queue) are unchanged.
const { app, BrowserWindow, Tray, Menu, Notification, shell, ipcMain, nativeImage, nativeTheme, globalShortcut } = require('electron');
const path = require('path');
const fs = require('fs');
const { execFile } = require('child_process');
const { pathToFileURL } = require('url');
const ipc = require('./ipc');
const watch = require('./watch');
const signer = require('./signer');
const quick = require('./quick');

const ORIGIN = process.env.DQ_APP_ORIGIN || ipc.ORIGIN;
const OFFLINE = pathToFileURL(path.join(__dirname, 'offline.html')).href;
// The launchd label from launchd/com.decisionqueue.server.plist.
const LABEL = process.env.DQ_LAUNCHD_LABEL || 'com.decisionqueue.server';

let win = null;
let tray = null;
let quitting = false;
let lastCount = 0;
let lastState = null;
let nativeSigner = null;
let canSignHere = false;
let serverDown = false;

if (!app.requestSingleInstanceLock()) app.exit(0);
app.setName('Decision Queue');

function kickstart() {
  return new Promise((resolve, reject) => {
    execFile('/bin/launchctl', ['kickstart', '-k', `gui/${process.getuid()}/${LABEL}`], (err, _out, stderr) => {
      if (err) reject(new Error((stderr || err.message).trim())); else resolve();
    });
  });
}

function createWindow() {
  win = new BrowserWindow({
    width: 1320,
    height: 900,
    minWidth: 900,
    minHeight: 500,
    title: 'Decision Queue',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 18, y: 19 },
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#121114' : '#FFFFFF',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: true,
    },
  });
  win.once('ready-to-show', () => win.show());
  // Stay on the queue page. Anything else opens in the browser.
  win.webContents.on('will-navigate', (e, url) => {
    if (url.startsWith(ORIGIN + '/') || url === ORIGIN || url === OFFLINE) return;
    e.preventDefault();
    if (ipc.validExternal(url)) shell.openExternal(url);
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (ipc.validExternal(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('did-fail-load', (_e, code, _desc, url) => {
    if (code !== -3 && url.startsWith(ORIGIN)) win.loadURL(OFFLINE);
  });
  // Closing the window hides it; the app keeps its menu-bar count.
  win.on('close', (e) => {
    if (!quitting) { e.preventDefault(); win.hide(); }
  });
  win.loadURL(ORIGIN + '/');
}

function show(focusId) {
  if (!win) createWindow();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  if (focusId) win.webContents.send('dq:focus-item', focusId);
}

function loginItemOn() {
  return app.getLoginItemSettings().openAtLogin;
}

// Sign one answer from the menu bar or a notification: same app key, same
// fresh Touch ID, same server check as the window. Shows the result.
async function quickAnswer(item, choice) {
  if (!nativeSigner || !canSignHere) { show(item.id); return; }
  const r = await nativeSigner.signPicks([quick.pickFor(item, choice)]);
  const label = (item.options[choice - 1] || {}).label || '';
  if (Notification.isSupported()) {
    new Notification({ title: r.ok ? 'Answered' : r.cancelled ? 'Not signed' : 'Could not sign', body: r.ok ? `${item.title}: ${label}` : r.error, silent: true }).show();
  }
  if (!r.ok && !r.cancelled) show(item.id);
  if (win) win.webContents.send('dq:signed', 'signed');
}

function trayMenu() {
  const top = canSignHere ? quick.trayItems(lastState, 3) : [];
  const answers = top.map((t) => {
    const item = lastState.open.find((i) => i.id === t.id);
    return {
      label: t.label,
      submenu: [
        ...t.options.map((o) => ({ label: o.label, click: () => quickAnswer(item, o.choice) })),
        { type: 'separator' },
        { label: 'Open this decision', click: () => show(t.id) },
      ],
    };
  });
  return Menu.buildFromTemplate([
    { label: serverDown ? 'Server not reachable' : lastCount === 1 ? '1 open decision' : `${lastCount} open decisions`, enabled: false },
    ...(answers.length ? [{ type: 'separator' }, { label: 'Answer with Touch ID', enabled: false }, ...answers] : []),
    { type: 'separator' },
    { label: 'Open Decision Queue', accelerator: quick.GLOBAL_SHORTCUT, click: () => show() },
    { label: 'Open in browser', click: () => shell.openExternal(ORIGIN + '/') },
    { label: 'Restart server', click: () => kickstart().catch(() => {}) },
    { type: 'separator' },
    { label: 'Open at login', type: 'checkbox', checked: loginItemOn(), click: (m) => app.setLoginItemSettings({ openAtLogin: m.checked }) },
    { type: 'separator' },
    { label: 'Quit Decision Queue', role: 'quit' },
  ]);
}

function updateCount(count, state) {
  lastCount = count;
  lastState = state || lastState;
  serverDown = false;
  if (app.dock) app.dock.setBadge(watch.dockBadge(count));
  if (tray) { tray.setTitle(watch.trayTitle(count, false)); tray.setContextMenu(trayMenu()); }
}

function markDown() {
  serverDown = true;
  if (tray) { tray.setTitle(watch.trayTitle(lastCount, true)); tray.setContextMenu(trayMenu()); }
}

function notify(n) {
  if (!Notification.isSupported()) return;
  // Urgent items carry their options as buttons when the app can sign here.
  const item = lastState && lastState.open.find((i) => i.id === n.id);
  const actions = canSignHere && item ? quick.notificationActions(item) : [];
  const note = new Notification({ title: n.title, subtitle: n.subtitle, body: n.body, actions });
  note.on('click', () => show(n.id));
  note.on('action', (_e, index) => { if (item) quickAnswer(item, index + 1); });
  note.show();
}

function notifyDay(n) {
  if (!Notification.isSupported()) return;
  const note = new Notification({ title: n.title, body: n.body, silent: true });
  note.on('click', () => show());
  note.show();
}

function handleProtocol(url) {
  const what = ipc.parseProtocolUrl(url);
  if (!what) return;
  show();
  if (win) win.webContents.send('dq:signed', what);
}

// First run turns on launch at login; after that the menu-bar checkbox decides.
function firstRun() {
  const flag = path.join(app.getPath('userData'), 'first-run-done');
  if (fs.existsSync(flag)) return;
  if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: true });
  fs.mkdirSync(path.dirname(flag), { recursive: true });
  fs.writeFileSync(flag, new Date().toISOString() + '\n');
}

function appMenu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { role: 'appMenu' },
    { role: 'editMenu' },
    { label: 'View', submenu: [{ label: 'Sample view', accelerator: 'CmdOrCtrl+Shift+D', click: () => { if (win && !win.isDestroyed()) win.webContents.executeJavaScript("window.dispatchEvent(new Event('dq-sample'))").catch(() => {}); } }, { type: 'separator' }, { role: 'reload' }, { role: 'toggleDevTools' }, { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }] },
    { role: 'windowMenu' },
  ]));
}

app.on('open-url', (e, url) => { e.preventDefault(); handleProtocol(url); });
app.on('second-instance', (_e, argv) => {
  const url = argv.find((a) => a.startsWith(ipc.PROTOCOL + '://'));
  if (url) handleProtocol(url); else show();
});
app.on('activate', () => show());
app.on('before-quit', () => { quitting = true; });
app.on('will-quit', () => globalShortcut.unregisterAll());

app.whenReady().then(() => {
  // Dev runs (npm run app) leave the Mac's settings alone.
  if (app.isPackaged && !app.isDefaultProtocolClient(ipc.PROTOCOL)) app.setAsDefaultProtocolClient(ipc.PROTOCOL);
  // dq-signer ships inside the app (Contents/Resources); in dev it's built by
  // npm run signer. Its key blob is only usable by this Mac's Secure Enclave.
  const signerBin = app.isPackaged ? path.join(process.resourcesPath, 'dq-signer') : path.join(__dirname, 'native', 'build', 'dq-signer');
  const native = nativeSigner = fs.existsSync(signerBin) ? signer.createSigner({
    runHelper: signer.helper(signerBin),
    api: signer.client(ORIGIN),
    blob: path.join(app.getPath('userData'), 'app-key.blob'),
  }) : null;
  ipc.register(ipcMain, ipc.createHandlers({ openExternal: (u) => shell.openExternal(u), kickstart, signer: native, origin: ORIGIN }), { origin: ORIGIN, offlinePage: OFFLINE });
  appMenu();
  firstRun();
  const icon = nativeImage.createFromPath(path.join(__dirname, 'icons', 'trayTemplate.png'));
  icon.setTemplateImage(true);
  tray = new Tray(icon);
  tray.setToolTip('Decision Queue');
  tray.setContextMenu(trayMenu());
  createWindow();
  // Anywhere on the Mac: Control+Option+D brings the queue forward, or hides it.
  globalShortcut.register(quick.GLOBAL_SHORTCUT, () => {
    if (win && win.isVisible() && win.isFocused()) win.hide(); else show();
  });
  // Quick answers need the pinned app key. Checked now and every minute.
  const checkSigner = async () => {
    if (!nativeSigner) return;
    try { const st = await nativeSigner.status(); canSignHere = !!(st.available && st.pinned && !st.mismatch); } catch (_) { canSignHere = false; }
  };
  checkSigner();
  setInterval(checkSigner, 60000);
  watch.createWatcher({
    fetchState: watch.httpFetchState(ORIGIN),
    onUpdate: updateCount,
    onUrgent: notify,
    onDayRise: notifyDay,
    onDown: markDown,
  }).start();
  // Dev only: DQ_APP_SHOT=file.png saves a screenshot of the window and quits.
  if (!app.isPackaged && process.env.DQ_APP_SHOT) {
    win.webContents.once('did-finish-load', () => setTimeout(async () => {
      fs.writeFileSync(process.env.DQ_APP_SHOT, (await win.webContents.capturePage()).toPNG());
      quitting = true;
      app.quit();
    }, 2500));
  }
});
