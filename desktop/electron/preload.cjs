const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('lurelensRuntime', {
  version: '1.0.0',
  localOnly: true,
  platform: process.platform,
});

contextBridge.exposeInMainWorld('lurelensAdb', {
  status: () => ipcRenderer.invoke('adb:status'),
  pullNotifications: (serial) => ipcRenderer.invoke('adb:pullNotifications', serial),
  listMedia: (serial) => ipcRenderer.invoke('adb:listMedia', serial),
  pullFile: (serial, remotePath) => ipcRenderer.invoke('adb:pullFile', serial, remotePath),
});
