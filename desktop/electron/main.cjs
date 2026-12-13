const { app, BrowserWindow, session, ipcMain } = require('electron');
const http = require('node:http');
const path = require('node:path');
const { registerAdbHandlers } = require('./adbBridge.cjs');

const syncedExtThreads = new Map();
let mainWin = null;

function startExtensionLoopbackServer() {
  const server = http.createServer((req, res) => {
    if (req.method === 'POST' && req.url === '/ingest') {
      let body = '';
      req.on('data', (chunk) => {
        if (body.length < 1024 * 1024) body += chunk;
      });
      req.on('end', () => {
        try {
          const thread = JSON.parse(body);
          if (thread && thread.key && Array.isArray(thread.messages)) {
            syncedExtThreads.set(thread.key, thread);
            if (mainWin && !mainWin.isDestroyed()) {
              mainWin.webContents.send('ext:threadsUpdated', Array.from(syncedExtThreads.values()));
            }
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
