const { app, BrowserWindow, session, ipcMain } = require('electron');
const http = require('node:http');
const path = require('node:path');
const { registerAdbHandlers } = require('./adbBridge.cjs');
const { startWindowsToastWatcher } = require('./winDesktopBridge.cjs');

const syncedExtThreads = new Map();
const deletedTimestamps = new Map();
let clearedAllAt = 0;
let mainWin = null;
let stopToastWatcher = null;

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWin) {
      if (mainWin.isMinimized()) mainWin.restore();
      mainWin.focus();
    }
  });
}

function sendCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

function notifyRendererThreads() {
  if (mainWin && !mainWin.isDestroyed()) {
    mainWin.webContents.send('ext:threadsUpdated', Array.from(syncedExtThreads.values()));
  }
}

function ingestThreadBatch(incoming = []) {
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
  if (changed) notifyRendererThreads();
  return changed;
}

function clearAllExtThreads() {
  clearedAllAt = Date.now();
  syncedExtThreads.clear();
  notifyRendererThreads();
}

function removeExtThread(contactOrKey) {
  const now = Date.now();
  let removed = false;
  for (const [k, v] of syncedExtThreads.entries()) {
    if (k === contactOrKey || v.contact === contactOrKey) {
      deletedTimestamps.set(k, now);
      syncedExtThreads.delete(k);
      removed = true;
    }
  }
  if (!removed && typeof contactOrKey === 'string' && contactOrKey.includes('::')) {
    deletedTimestamps.set(contactOrKey, now);
  }
  notifyRendererThreads();
}

function readJsonBody(req, callback) {
  let body = '';
  req.on('data', (chunk) => {
    if (body.length < 2 * 1024 * 1024) body += chunk;
  });
  req.on('end', () => {
    try {
      callback(null, body ? JSON.parse(body) : {});
    } catch (err) {
      callback(err);
    }
  });
}

function startExtensionLoopbackServer() {
  const server = http.createServer((req, res) => {
    sendCorsHeaders(res);

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    if (req.method === 'POST' && req.url === '/ingest') {
      readJsonBody(req, (err, parsed) => {
        if (err) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end('{"ok":false}');
          return;
        }
        const incoming = Array.isArray(parsed?.threads)
          ? parsed.threads
          : parsed?.key && Array.isArray(parsed.messages)
          ? [parsed]
          : [];
        ingestThreadBatch(incoming);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: true,
            clearedAllAt,
            deletedKeys: Object.fromEntries(deletedTimestamps),
          })
        );
      });
      return;
    }

    if (req.method === 'POST' && req.url === '/clear') {
      clearAllExtThreads();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, clearedAllAt }));
      return;
    }

    if (req.method === 'POST' && req.url === '/remove') {
      readJsonBody(req, (err, parsed) => {
        if (!err && parsed) {
          if (parsed.key) removeExtThread(parsed.key);
          if (parsed.contact) removeExtThread(parsed.contact);
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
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
  if (!gotSingleInstanceLock) return;
  registerAdbHandlers();
  ipcMain.handle('ext:getThreads', () => Array.from(syncedExtThreads.values()));
  ipcMain.handle('ext:clearThreads', () => {
    clearAllExtThreads();
    return true;
  });
  ipcMain.handle('ext:removeThread', (_event, contactOrKey) => {
    removeExtThread(contactOrKey);
    return true;
  });
  startExtensionLoopbackServer();
  stopToastWatcher = startWindowsToastWatcher((toastThreads) => {
    // Merge new toast messages with existing toast buffers per contact
    const merged = toastThreads.map((t) => {
      const prev = syncedExtThreads.get(t.key);
      if (!prev) return t;
      const seenTexts = new Set((prev.messages || []).map((m) => `${m.timestamp}|${m.text}`));
      const combined = [...(prev.messages || [])];
      for (const m of t.messages) {
        if (!seenTexts.has(`${m.timestamp}|${m.text}`)) {
          combined.push(m);
        }
      }
      return {
        ...t,
        messages: combined.slice(-50),
      };
    });
    ingestThreadBatch(merged);
  });
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  stopToastWatcher?.();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
