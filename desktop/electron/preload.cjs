const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('lurelensRuntime', {
  version: '1.0.0',
  localOnly: true,
  platform: process.platform,
});
