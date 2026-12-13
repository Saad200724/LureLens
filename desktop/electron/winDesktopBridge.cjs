const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let DatabaseSync = null;
try {
  ({ DatabaseSync } = require('node:sqlite'));
} catch {
  DatabaseSync = null;
}

const APP_PATTERN = /viber|whatsapp|telegram|messenger|facebook|instagram|discord|wechat|tencent|signal/i;

function decodeXmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'");
}

function normalizeAppHost(primaryId) {
  const s = (primaryId || '').toLowerCase();
  if (s.includes('viber')) return 'Viber';
  if (s.includes('whatsapp')) return 'WhatsApp';
  if (s.includes('telegram')) return 'Telegram';
  if (s.includes('messenger') || s.includes('facebook')) return 'Messenger';
  if (s.includes('instagram')) return 'Instagram';
  if (s.includes('discord')) return 'Discord';
  if (s.includes('wechat') || s.includes('tencent')) return 'WeChat';
  if (s.includes('signal')) return 'Signal';
  return 'Desktop Toast';
}

function parseToastXmlPayload(payloadBuf) {
  if (!payloadBuf) return null;
  const xml = Buffer.isBuffer(payloadBuf) ? payloadBuf.toString('utf8') : String(payloadBuf);
  const matches = [...xml.matchAll(/<text[^>]*>([\s\S]*?)<\/text>/gi)];
  const parts = matches
    .map((m) => decodeXmlEntities(m[1]).replace(/<[^>]+>/g, '').trim())
    .filter(Boolean);

  if (parts.length < 2) return null;
  const contact = parts[0];
  const body = parts.slice(1).join(' — ');
  if (/^\d+\s+new messages?$/i.test(body)) return null;
  return { contact, text: body };
}

function winFileTimeToEpochMs(fileTimeVal) {
  const n = Number(fileTimeVal);
  if (!Number.isFinite(n) || n <= 0) return Date.now();
  // Windows FILETIME: 100ns ticks since 1601-01-01
  if (n > 1e16) {
    return Math.round(n / 10000 - 11644473600000);
  }
  return n;
}

function startWindowsToastWatcher(onToastThreads) {
  if (process.platform !== 'win32' || !DatabaseSync) {
    return () => {};
  }

  const wpnPath = path.join(
    process.env.LOCALAPPDATA || '',
    'Microsoft',
    'Windows',
    'Notifications',
    'wpndatabase.db'
  );
  if (!wpnPath || !fs.existsSync(wpnPath)) {
    return () => {};
  }

  let lastMtimeMs = 0;
  const seenNotificationIds = new Set();

  const poll = () => {
    try {
      const stat = fs.statSync(wpnPath);
      const walPath = `${wpnPath}-wal`;
      const walMtime = fs.existsSync(walPath) ? fs.statSync(walPath).mtimeMs : 0;
      const combinedMtime = Math.max(stat.mtimeMs, walMtime);
      if (combinedMtime <= lastMtimeMs) return;
      lastMtimeMs = combinedMtime;

      const tmpBase = path.join(os.tmpdir(), `lurelens-wpn-${process.pid}.db`);
      try {
        fs.copyFileSync(wpnPath, tmpBase);
        if (fs.existsSync(walPath)) fs.copyFileSync(walPath, `${tmpBase}-wal`);
        if (fs.existsSync(`${wpnPath}-shm`)) fs.copyFileSync(`${wpnPath}-shm`, `${tmpBase}-shm`);

        const db = new DatabaseSync(tmpBase, { readOnly: true });
        try {
          const rows = db
            .prepare(
              `SELECT n.Id, n.Payload, n.ArrivalTime, h.PrimaryId
               FROM Notification n
               JOIN NotificationHandler h ON n.HandlerId = h.RecordId
               WHERE n.Type = 'toast'
               ORDER BY n.ArrivalTime DESC
               LIMIT 40`
            )
            .all();

          const grouped = new Map();
          for (const row of rows.reverse()) {
            const primaryId = String(row.PrimaryId || '');
            if (!APP_PATTERN.test(primaryId)) continue;
            if (seenNotificationIds.has(row.Id)) continue;
            seenNotificationIds.add(row.Id);

            const parsed = parseToastXmlPayload(row.Payload);
            if (!parsed) continue;

            const host = normalizeAppHost(primaryId);
            const key = `${host}::${parsed.contact}`;
            const ts = winFileTimeToEpochMs(row.ArrivalTime);

            if (!grouped.has(key)) {
              grouped.set(key, {
                key,
                host,
                contact: parsed.contact,
                updatedAt: ts,
                messages: [],
              });
            }
            const bucket = grouped.get(key);
            bucket.updatedAt = Math.max(bucket.updatedAt, ts);
            bucket.messages.push({
              id: `win-toast-${row.Id}`,
              sender: 'other',
              text: parsed.text,
              timestamp: ts,
            });
          }

          if (grouped.size > 0) {
            onToastThreads(Array.from(grouped.values()));
          }
        } finally {
          db.close();
        }
      } finally {
        for (const ext of ['', '-wal', '-shm']) {
          const p = `${tmpBase}${ext}`;
          if (fs.existsSync(p)) {
            try {
              fs.unlinkSync(p);
            } catch {
              // Ignore temp cleanup race
            }
          }
        }
      }
    } catch {
      // Non-fatal: wpndatabase.db may be locked transiently
    }
  };

  poll();
  const timer = setInterval(poll, 4000);
  return () => clearInterval(timer);
}

module.exports = { startWindowsToastWatcher };
