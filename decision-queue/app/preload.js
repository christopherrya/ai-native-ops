'use strict';
// The only bridge between the queue page and the app. The page gets
// window.dqApp with these calls and nothing else (no Node, no ipcRenderer).
const { contextBridge, ipcRenderer } = require('electron');

function on(channel, cb) {
  const fn = (_e, arg) => cb(arg);
  ipcRenderer.on(channel, fn);
  return () => ipcRenderer.removeListener(channel, fn);
}

contextBridge.exposeInMainWorld('dqApp', {
  isApp: true,
  signInBrowser: (hash) => ipcRenderer.invoke('dq:sign-in-browser', hash),
  openExternal: (url) => ipcRenderer.invoke('dq:open-external', url),
  restartServer: () => ipcRenderer.invoke('dq:restart-server'),
  nativeStatus: () => ipcRenderer.invoke('dq:native-status'),
  nativeSetup: () => ipcRenderer.invoke('dq:native-setup'),
  nativeTest: () => ipcRenderer.invoke('dq:native-test'),
  signNative: (picks) => ipcRenderer.invoke('dq:sign-native', picks),
  onFocusItem: (cb) => on('dq:focus-item', cb),
  onSigned: (cb) => on('dq:signed', cb),
});
