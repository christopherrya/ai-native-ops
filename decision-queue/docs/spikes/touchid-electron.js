// Touch ID spike: can Electron's BrowserWindow run the passkey ceremony for
// rp id "localhost" with the pinned credential? macOS only.
const { app, BrowserWindow } = require('electron');
setTimeout(() => { console.log('GLOBAL TIMEOUT'); process.exit(2); }, 110000);
const fs = require('fs');
const path = require('path');
const policy = require('../../lib/policy');
const pinned = JSON.parse(fs.readFileSync(path.join(policy.PINNED_DIR(), 'passkey.json'), 'utf8'));
const out = new Proxy({}, { set(t,k,v){ t[k]=v; console.log('STEP '+k+' = '+JSON.stringify(v)); return true; } });
const info = { electron: process.versions.electron, chrome: process.versions.chrome, platform: process.platform };
app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 600, height: 400, show: true });
  await win.loadURL('http://localhost:4747/');
  out.origin = await win.webContents.executeJavaScript('location.origin');
  out.hasPKC = await win.webContents.executeJavaScript('typeof PublicKeyCredential');
  out.uvpaa = await win.webContents.executeJavaScript('PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().then(String, e => "error " + e.name)');
  out.conditional = await win.webContents.executeJavaScript('(PublicKeyCredential.isConditionalMediationAvailable ? PublicKeyCredential.isConditionalMediationAvailable() : Promise.resolve("n/a")).then(String, e => "error " + e.name)');
  out.caps = await win.webContents.executeJavaScript('(PublicKeyCredential.getClientCapabilities ? PublicKeyCredential.getClientCapabilities() : Promise.resolve("n/a")).then(JSON.stringify, e => "error " + e.name)');
  const getJs = `(async () => {
    const unb = (s) => Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')), c => c.charCodeAt(0));
    const t0 = performance.now();
    const race = (p) => Promise.race([p, new Promise((_, r) => setTimeout(() => r(Object.assign(new Error('no answer after 30s'), { name: 'Hang' })), 30000))]);
    try {
      const a = await race(navigator.credentials.get({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)), rpId: 'localhost', userVerification: 'required', timeout: 20000,
        allowCredentials: [{ type: 'public-key', id: unb(${JSON.stringify(pinned.credential_id)}) }] } }));
      return { ok: true, ms: Math.round(performance.now() - t0) };
    } catch (e) { return { ok: false, name: e.name, message: e.message, ms: Math.round(performance.now() - t0) }; }
  })()`;
  if (process.env.SKIP_GET) out.get_pinned = "skipped"; else out.get_pinned = await win.webContents.executeJavaScript(getJs);
  const createJs = `(async () => {
    const t0 = performance.now();
    const race = (p) => Promise.race([p, new Promise((_, r) => setTimeout(() => r(Object.assign(new Error('no answer after 30s'), { name: 'Hang' })), 30000))]);
    try {
      await race(navigator.credentials.create({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)), rp: { name: 'spike', id: 'localhost' },
        user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'spike', displayName: 'spike' }, pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' }, timeout: 15000 } }));
      return { ok: true };
    } catch (e) { return { ok: false, name: e.name, message: e.message, ms: Math.round(performance.now() - t0) }; }
  })()`;
  out.create_platform = await win.webContents.executeJavaScript(createJs);
  
  console.log('DONE'); app.quit();
});
