const { execFile } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { ipcMain } = require('electron');

const MONITORED_PACKAGES = new Set([
  'com.whatsapp',
  'com.whatsapp.w4b',
  'com.facebook.orca',
  'com.facebook.mlite',
  'com.viber.voip',
  'org.telegram.messenger',
  'org.thunderdog.challegram',
  'com.instagram.android',
  'org.thoughtcrime.securesms',
  'com.discord',
  'com.snapchat.android',
  'com.tencent.mm',
  'com.google.android.apps.messaging',
]);

function resolveAdbBinary() {
  if (process.platform === 'win32') {
    const localSdkAdb = path.join(
      process.env.LOCALAPPDATA || '',
      'Android',
      'Sdk',
      'platform-tools',
      'adb.exe'
    );
    if (localSdkAdb && fs.existsSync(localSdkAdb)) {
      return localSdkAdb;
    }
  }
  return 'adb';
}

function runAdb(args, timeoutMs = 10000) {
  const adbBin = resolveAdbBinary();
  return new Promise((resolve, reject) => {
    execFile(
      adbBin,
      args,
      { timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024, windowsHide: true },
      (error, stdout, stderr) => {
        if (error) {
          reject(new Error(stderr?.trim() || error.message));
          return;
        }
        resolve({ stdout: stdout || '', stderr: stderr || '', adbBin });
      }
    );
  });
}

function parseDevicesOutput(stdout) {
  const lines = stdout.split(/\r?\n/).slice(1);
  const devices = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const parts = line.split(/\s+/);
    const serial = parts[0];
    const state = parts[1] || 'unknown';
    let model = 'Android Device';
    let product = '';
    for (const token of parts.slice(2)) {
      if (token.startsWith('model:')) model = token.slice(6).replace(/_/g, ' ');
      if (token.startsWith('product:')) product = token.slice(8);
    }
    devices.push({ serial, model, state, product });
  }
  return devices;
}

function parseNotificationsDump(dumpText) {
  const results = [];
  const blocks = dumpText.split(/NotificationRecord\(/);
  const now = Date.now();
  const seen = new Set();

  const pushUnique = (contact, text, pkg, timestamp) => {
    const cleanContact = (contact || '').trim();
    const cleanText = (text || '').trim();
    if (!cleanContact || !cleanText || cleanText === 'null' || cleanContact === 'null') return;
    if (/^\d+\s+new messages?$/i.test(cleanText) || /checking for new messages/i.test(cleanText)) return;
    const key = `${pkg}|${cleanContact}|${cleanText}`;
    if (seen.has(key)) return;
    seen.add(key);
    results.push({
      id: `adb-notif-${results.length + 1}`,
      contact: cleanContact,
      text: cleanText,
      packageName: pkg,
      timestamp,
    });
  };

  for (const block of blocks.slice(1)) {
    const pkgMatch = block.match(/pkg=([a-zA-Z0-9_.]+)/);
    const pkg = pkgMatch ? pkgMatch[1] : '';
    if (!MONITORED_PACKAGES.has(pkg)) continue;

    const titleMatch = block.match(/android\.(?:conversationTitle|title)=(?:String\s*\(([^)]+)\)|([^\r\n]+))/);
    const fallbackContact = (titleMatch?.[1] || titleMatch?.[2] || '').trim();
    const whenMatch = block.match(/when=(\d{10,13})/);
    const baseTs = whenMatch ? Number(whenMatch[1]) : now - results.length * 1000;

    let extractedMulti = false;

    // 1. Parse MessagingStyle android.messages=[Bundle[{...}], ...]
    const msgsSection = block.match(/android\.messages=\[([\s\S]*?)\]\s*(?:\r?\n|$)/);
    if (msgsSection) {
      const bundleTexts = [...msgsSection[1].matchAll(/text=([^,}\r\n]+)(?:,\s*time=(\d{10,13}))?/g)];
      for (let i = 0; i < bundleTexts.length; i++) {
        const msgText = bundleTexts[i][1]?.trim();
        const msgTs = bundleTexts[i][2] ? Number(bundleTexts[i][2]) : baseTs + i * 100;
        if (msgText) {
          pushUnique(fallbackContact, msgText, pkg, msgTs);
          extractedMulti = true;
        }
      }
    }

    // 2. Parse InboxStyle android.textLines=[...]
    if (!extractedMulti) {
      const linesSection = block.match(/android\.textLines=\[([\s\S]*?)\]/);
      if (linesSection) {
        const lines = linesSection[1].split(/,\s*(?=[A-Za-z0-9"'@])/);
        for (let i = 0; i < lines.length; i++) {
          const cleaned = lines[i].replace(/^["']|["']$/g, '').trim();
          if (cleaned) {
            pushUnique(fallbackContact, cleaned, pkg, baseTs + i * 100);
            extractedMulti = true;
          }
        }
      }
    }

    // 3. Fallback to android.bigText / android.text
    if (!extractedMulti) {
      const bigTextMatch = block.match(/android\.bigText=(?:String\s*\(([^)]+)\)|([^\r\n]+))/);
      const textMatch = block.match(/android\.text=(?:String\s*\(([^)]+)\)|([^\r\n]+))/);
      const text = (bigTextMatch?.[1] || bigTextMatch?.[2] || textMatch?.[1] || textMatch?.[2] || '').trim();
      pushUnique(fallbackContact, text, pkg, baseTs);
    }
  }

  return results;
}

function parseLsOutput(stdout, folderPath) {
  const files = [];
  const lines = stdout.split(/\r?\n/);
  const imageOrExportRe = /\.(jpe?g|png|webp|txt|json)$/i;

  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('total ') || line.startsWith('ls:')) continue;
    // Typical `ls -l`: -rw-rw---- 1 u0_a123 media_rw 123456 2026-12-13 12:00 photo.jpg
    const parts = line.split(/\s+/);
    if (parts.length < 6) continue;
    const name = parts.slice(7).join(' ') || parts[parts.length - 1];
    if (!imageOrExportRe.test(name)) continue;
    const size = Number(parts[4]) || 0;
    files.push({
      name,
      folder: folderPath,
      path: `${folderPath.replace(/\/$/, '')}/${name}`,
      size,
    });
  }
  return files;
}

function getMimeType(fileName) {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.json')) return 'application/json';
  if (lower.endsWith('.txt')) return 'text/plain';
  return 'image/jpeg';
}

function registerAdbHandlers() {
  ipcMain.handle('adb:status', async () => {
    try {
      const { stdout, adbBin } = await runAdb(['devices', '-l'], 6000);
      return {
        adbInstalled: true,
        adbPath: adbBin,
        devices: parseDevicesOutput(stdout),
      };
    } catch (err) {
      return {
        adbInstalled: false,
        adbPath: null,
        devices: [],
        error: err.message,
      };
    }
  });

  ipcMain.handle('adb:pullNotifications', async (_event, serial) => {
    if (!serial || typeof serial !== 'string') {
      return { ok: false, notifications: [], error: 'Missing device serial' };
    }
    try {
      let stdout = '';
      try {
        const res = await runAdb(['-s', serial, 'shell', 'dumpsys', 'notification', '--noredact'], 12000);
        stdout = res.stdout;
      } catch {
        const res = await runAdb(['-s', serial, 'shell', 'dumpsys', 'notification'], 12000);
        stdout = res.stdout;
      }
      const notifications = parseNotificationsDump(stdout);
      return { ok: true, notifications };
    } catch (err) {
      return { ok: false, notifications: [], error: err.message };
    }
  });

  ipcMain.handle('adb:listMedia', async (_event, serial) => {
    if (!serial || typeof serial !== 'string') {
      return { ok: false, files: [], error: 'Missing device serial' };
    }
    const targetFolders = [
      '/sdcard/Download',
      '/sdcard/Android/media/com.whatsapp/WhatsApp/Media/WhatsApp Images',
    ];
    const allFiles = [];
    const notes = [];

    for (const folder of targetFolders) {
      try {
        const { stdout } = await runAdb(['-s', serial, 'shell', 'ls', '-l', folder], 8000);
        allFiles.push(...parseLsOutput(stdout, folder));
      } catch (err) {
        notes.push(`${folder}: ${err.message}`);
      }
    }

    return {
      ok: true,
      files: allFiles.slice(0, 40),
      note: notes.length > 0 ? notes.join(' | ') : null,
    };
  });

  ipcMain.handle('adb:pullFile', async (_event, serial, remotePath) => {
    if (!serial || typeof serial !== 'string') {
      return { ok: false, error: 'Missing device serial' };
    }
    if (!remotePath || typeof remotePath !== 'string' || !remotePath.startsWith('/sdcard/')) {
      return { ok: false, error: 'Invalid remote path (must reside under /sdcard/)' };
    }

    const fileName = path.basename(remotePath);
    const tempLocalPath = path.join(os.tmpdir(), `lurelens-adb-${Date.now()}-${fileName}`);

    try {
      await runAdb(['-s', serial, 'pull', remotePath, tempLocalPath], 20000);
      const buffer = fs.readFileSync(tempLocalPath);
      return {
        ok: true,
        fileName,
        mimeType: getMimeType(fileName),
        base64: buffer.toString('base64'),
        byteLength: buffer.length,
      };
    } catch (err) {
      return { ok: false, error: err.message };
    } finally {
      try {
        if (fs.existsSync(tempLocalPath)) fs.unlinkSync(tempLocalPath);
      } catch {
        // Ignore cleanup errors
      }
    }
  });
}

module.exports = { registerAdbHandlers };
