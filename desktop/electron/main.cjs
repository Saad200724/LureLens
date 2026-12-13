const { app, BrowserWindow, session, ipcMain } = require('electron');
const http = require('node:http');
const path = require('node:path');
const { registerAdbHandlers } = require('./adbBridge.cjs');

const syncedExtThreads = new Map();
const deletedTimestamps = new Map();
let clearedAllAt = 0;
let mainWin = null;

function startExtensionLoopbackServer() {
  const server = http.createServer((req, res) => {
    if (req.method === 'POST' && req.url === '/ingest') {
      let body = '';
      req.on('data', (chunk) => {
        if (body.length < 2 * 1024 * 1024) body += chunk;
      });
      req.on('end', () => {
        try {
          const parsed = JSON.parse(body);
          const incoming = Array.isArray(parsed?.threads)
            ? parsed.threads
            : parsed?.key && Array.isArray(parsed.messages)
            ? [parsed]
            : [];

          let changed = false;
          for (const t of incoming) {
            if (!t || !t.key || !Array.isArray(t.messages)) continue;
            const ts = Number(t.updatedAt) || Date.now();
            if (ts <= clearedAllAt) continue;
            const deletedAt = deletedTimestamps.get(t.key) || 0;
            if (ts <= deletedAt) continue;

            const prev = syncedExtThreads.get(t.key);
            if (!prev || ts > (Number(prev.updatedAt) || 0)) {
              syncedExtThreads.set(t.key, { ...t, updatedAt: ts });
              changed = true;
            }
          }

          if (changed && mainWin && !mainWin.isDestroyed()) {
            mainWin.webContents.send('ext:threadsUpdated', Array.from(syncedExtThreads.values()));
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end('{"ok":true}');
        } catch {
          res.writeHead(400);
          res.end('{"ok":false}');
        }
      });
      return;
    }

    if (req.method === 'GET' && req.url === '/threads') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(Array.from(syncedExtThreads.values())));
      return;
    }

    res.writeHead(404);
    res.end();
  });

  server.listen(47291, '127.0.0.1', () => {
    // Strictly loopback only
  });
  server.on('error', () => {
    // Ignore if another instance already bound 47291
  });
}

function createWindow() {
  mainWin = new BrowserWindow({
    width: 1380,
    height: 860,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: '#09090B',
    title: 'LureLens v1.0 // Local Forensics Workbench',
    icon: path.join(__dirname, '../public/logo.jpg'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // Enforce zero external network requests at the session level
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    const url = details.url || '';
    const allowed =
      url.startsWith('file://') ||
      url.startsWith('data:') ||
      url.startsWith('blob:') ||
      url.startsWith('http://localhost:') ||
      url.startsWith('http://127.0.0.1:');
    callback({ cancel: !allowed });
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    mainWin.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    mainWin.loadFile(path.join(__dirname, '../dist/index.html'));
  }
}

app.whenReady().then(() => {
  registerAdbHandlers();
  ipcMain.handle('ext:getThreads', () => Array.from(syncedExtThreads.values()));
  ipcMain.handle('ext:clearThreads', () => {
    clearedAllAt = Date.now();
    syncedExtThreads.clear();
    return true;
  });
  ipcMain.handle('ext:removeThread', (_event, contactOrKey) => {
    const now = Date.now();
    for (const [k, v] of syncedExtThreads.entries()) {
      if (k === contactOrKey || v.contact === contactOrKey) {
        deletedTimestamps.set(k, now);
        syncedExtThreads.delete(k);
      }
    }
    return true;
  });
  startExtensionLoopbackServer();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
