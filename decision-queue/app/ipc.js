'use strict';
// What the page inside the app may ask the main process to do. Kept free of
// Electron imports so test/app-ipc.test.js can run it under plain Node.
//
// Signing: by default the app signs with its own Touch ID key through
// app/signer.js (Secure Enclave, pinned by the owner). If that key isn't set
// up or pinned, the page hands signing to the default browser at the origin
// the passkey was made on (see docs/spikes/touchid-electron.md).

const ORIGIN = 'http://localhost:4747';
const PROTOCOL = 'decision-queue';
const MAX_JOB = 512 * 1024;

// The job is base64url JSON built by web/src/lib/queue.ts (signHash).
function validJobHash(hash) {
  return typeof hash === 'string' && hash.length <= MAX_JOB && /^#job=[A-Za-z0-9_-]+$/.test(hash);
}

// Links in evidence open outside the app. Only web and Slack links.
function validExternal(url) {
  if (typeof url !== 'string' || url.length > 4096) return false;
  try {
    const u = new URL(url);
    return ['http:', 'https:', 'slack:'].includes(u.protocol);
  } catch (_) {
    return false;
  }
}

// Only the queue page (and the app's own offline page, for restarting the
// server) may call in.
function senderAllowed(event, { origin = ORIGIN, offlinePage = null } = {}) {
  const url = event && event.senderFrame && event.senderFrame.url;
  if (typeof url !== 'string') return false;
  if (url === origin || url.startsWith(origin + '/')) return true;
  return !!offlinePage && url === offlinePage;
}

// decision-queue://signed and friends, sent back by public/sign.js.
function parseProtocolUrl(url) {
  const m = /^decision-queue:\/\/([a-z]+)\/?$/.exec(String(url || ''));
  return m && ['signed', 'cancelled', 'enrolled', 'tested'].includes(m[1]) ? m[1] : null;
}

function createHandlers({ openExternal, kickstart, signer = null, origin = ORIGIN }) {
  const noSigner = async () => ({ ok: false, error: 'Touch ID signing in the app is not available.' });
  return {
    'dq:native-status': async () => (signer ? signer.status() : { ok: true, available: false, set_up: false, pinned: false }),
    'dq:native-setup': async () => (signer ? signer.setup() : noSigner()),
    'dq:native-test': async () => (signer ? signer.testKey() : noSigner()),
    'dq:sign-native': async (_event, picks) => (signer ? signer.signPicks(picks) : noSigner()),
    'dq:sign-in-browser': async (_event, hash) => {
      if (!validJobHash(hash)) return { ok: false, error: 'Bad signing request.' };
      await openExternal(origin + '/sign.html' + hash);
      return { ok: true };
    },
    'dq:open-external': async (_event, url) => {
      if (!validExternal(url)) return { ok: false, error: 'Only web and Slack links open from here.' };
      await openExternal(url);
      return { ok: true };
    },
    'dq:restart-server': async () => {
      try {
        await kickstart();
        return { ok: true };
      } catch (e) {
        return { ok: false, error: e.message };
      }
    },
  };
}

// Register handlers on ipcMain, refusing calls from any other page.
// restart-server is the one call the offline page may make.
function register(ipcMain, handlers, { origin = ORIGIN, offlinePage = null } = {}) {
  for (const [channel, fn] of Object.entries(handlers)) {
    const allowOffline = channel === 'dq:restart-server' ? offlinePage : null;
    ipcMain.handle(channel, async (event, ...args) => {
      if (!senderAllowed(event, { origin, offlinePage: allowOffline })) return { ok: false, error: 'Not allowed from this page.' };
      try {
        return await fn(event, ...args);
      } catch (e) {
        return { ok: false, error: e.message };
      }
    });
  }
}

module.exports = { ORIGIN, PROTOCOL, MAX_JOB, validJobHash, validExternal, senderAllowed, parseProtocolUrl, createHandlers, register };
