'use strict';
// Stand-in for app/preload.js in the layout check: the page sees the Mac app
// bridge with a pinned app key, so it draws the app's header.
const { contextBridge } = require('electron');
const ok = async () => ({ ok: true });
contextBridge.exposeInMainWorld('dqApp', {
  isApp: true,
  signInBrowser: ok,
  openExternal: ok,
  restartServer: ok,
  nativeStatus: async () => ({ ok: true, available: true, set_up: true, pinned: true, mismatch: false, fingerprint: 'ecf9-b8fb-3bba-d176' }),
  nativeSetup: ok,
  nativeTest: ok,
  signNative: ok,
  onFocusItem: () => () => {},
  onSigned: () => () => {},
});
