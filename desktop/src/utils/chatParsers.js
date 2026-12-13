/**
 * Universal local-first chat parser for LureLens.
 * Supports:
 * 1. Meta Facebook Messenger / Instagram JSON (with Mojibake UTF-8 decoding)
 * 2. Telegram / LureLens Extension JSON
 * 3. Rakuten Viber CSV exports
 * 4. WhatsApp .txt exports
 * 5. Copied raw transcripts (Viber, Messenger, WeChat, Discord, SMS)
 */

function decodeMetaString(str) {
  if (typeof str !== 'string' || !str) return '';
  if (!/[\u00c2-\u00f4][\u0080-\u00bf]/.test(str)) return str;
  for (let i = 0; i < str.length; i++) {
    if (str.charCodeAt(i) > 0xff) return str;
  }
  try {
    const bytes = Uint8Array.from(str, (c) => c.charCodeAt(0));
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return str;
  }
}

function parseWhatsAppDate(dateStr, timeStr) {
  const parts = dateStr.split(/[\/.-]/).map((n) => parseInt(n, 10));
  if (parts.length !== 3) return Date.now();

  let [d, m, y] = parts;
  if (y < 100) y += 2000;
  if (m > 12 && d <= 12) {
    [d, m] = [m, d];
  }

  const timeMatch = (timeStr || '').trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i);
  if (!timeMatch) return new Date(y, m - 1, d).getTime();

  let hours = parseInt(timeMatch[1], 10);
  const mins = parseInt(timeMatch[2], 10);
  const secs = timeMatch[3] ? parseInt(timeMatch[3], 10) : 0;
  const ampm = timeMatch[4]?.toUpperCase();

  if (ampm === 'PM' && hours < 12) hours += 12;
  if (ampm === 'AM' && hours === 12) hours = 0;

  return new Date(y, m - 1, d, hours, mins, secs).getTime();
}

function parseWhatsAppTxt(content) {
  const lines = content.split(/\r?\n/);
  const parsed = [];

  const bracketRegex =
    /^\[(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}),\s*(\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AP]M)?)\]\s*([^:]+):\s*(.*)$/i;
  const dashRegex =
    /^(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}),\s*(\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AP]M)?)\s*-\s*([^:]+):\s*(.*)$/i;

  for (const rawLine of lines) {
    const line = rawLine.replace(/[\u200e\u200f\ufeff]/g, '');
    const m1 = line.match(bracketRegex);
    const m2 = !m1 ? line.match(dashRegex) : null;
    const match = m1 || m2;

    if (match) {
      const [, dateStr, timeStr, senderName, text] = match;
      parsed.push({
        id: `wa-${parsed.length + 1}`,
        rawSender: senderName.trim(),
        text: text.trim(),
        timestamp: parseWhatsAppDate(dateStr, timeStr),
      });
    } else if (parsed.length > 0 && line.trim() !== '') {
      parsed[parsed.length - 1].text += `\n${line.trim()}`;
    }
  }

  return parsed;
}

function flattenTelegramText(textField) {
  if (typeof textField === 'string') return textField;
  if (Array.isArray(textField)) {
    return textField
      .map((item) => (typeof item === 'string' ? item : item?.text || ''))
      .join('');
  }
  return '';
}

function parseJsonChat(content) {
  const data = JSON.parse(content);
  const rawList = Array.isArray(data) ? data : Array.isArray(data?.messages) ? data.messages : [];
  if (rawList.length === 0) {
    return { formatLabel: 'JSON Chat Export', messages: [] };
  }

  // Detect Meta Messenger / Instagram JSON format
  const isMeta = rawList.some(
    (item) => item && typeof item.sender_name === 'string' && ('timestamp_ms' in item || 'content' in item)
  );

  if (isMeta) {
    const metaMsgs = [];
    for (let i = 0; i < rawList.length; i++) {
      const item = rawList[i];
      if (!item || typeof item.sender_name !== 'string') continue;
      const text = decodeMetaString(item.content || '').trim();
      if (!text) continue;
      metaMsgs.push({
        id: `meta-${i + 1}`,
        rawSender: decodeMetaString(item.sender_name).trim() || 'Unknown',
        text,
        timestamp: Number(item.timestamp_ms) || Date.now() - i * 1000,
      });
    }
    metaMsgs.sort((a, b) => a.timestamp - b.timestamp);
    return {
      formatLabel: 'Meta Messenger / Instagram JSON',
      messages: metaMsgs,
    };
  }

  // Telegram Desktop or LureLens Extension JSON
  const parsed = [];
  for (const item of rawList) {
    if (!item || (item.type && item.type !== 'message')) continue;
    const text = flattenTelegramText(item.text).trim();
    if (!text) continue;

    const rawSender = (item.from || item.actor || item.from_id || 'Unknown').toString().trim();
    let timestamp = Date.now();
    if (item.date_unixtime) {
      timestamp = Number(item.date_unixtime) * 1000;
    } else if (item.date) {
      const ts = Date.parse(item.date);
      if (Number.isFinite(ts)) timestamp = ts;
    }

    parsed.push({
      id: `tg-${item.id || parsed.length + 1}`,
      rawSender,
      text,
      timestamp,
    });
  }

  const formatLabel = content.includes('LureLens-Extension')
    ? 'Chrome Extension JSON'
    : 'Telegram JSON';

  return { formatLabel, messages: parsed };
}

function splitCsvLine(line) {
  const fields = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      fields.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

function parseViberCsv(content) {
  const lines = content.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const parsed = [];

  for (let i = 0; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    if (cols.length < 3) continue;

    // Header row skip
    if (
      i === 0 &&
      /^(date|timestamp|time)/i.test(cols[0]) &&
      cols.some((c) => /^(sender|from|author|name)$/i.test(c))
    ) {
      continue;
    }

    let ts = Date.now() - (lines.length - i) * 30000;
    let rawSender = 'Unknown';
    let text = '';

    if (cols.length >= 4 && /\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}/.test(cols[0])) {
      ts = parseWhatsAppDate(cols[0], cols[1]);
      rawSender = cols[2] || 'Unknown';
      text = cols.slice(3).join(', ').trim();
    } else {
      rawSender = cols[1] || cols[0] || 'Unknown';
      text = cols.slice(2).join(', ').trim();
    }

    if (!text) continue;
    parsed.push({
      id: `viber-${parsed.length + 1}`,
      rawSender,
      text,
      timestamp: ts,
    });
  }

  return parsed;
}

function parseGenericTranscript(content, fallbackOtherName = 'Contact') {
  const lines = content.split(/\r?\n/);
  const parsed = [];

  const bracketTsRe =
    /^\[(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4})\s+(\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AP]M)?)\]\s*([^:]{1,40}):\s*(.+)$/i;
  const inlineTimeRe = /^([^:\[\]]{1,40})\s*\[(\d{1,2}:\d{2}(?:\s*[AP]M)?)\]\s*:\s*(.+)$/i;
  const senderPrefixRe = /^([A-Za-z0-9_@.\-\s]{1,40}):\s*(.+)$/;

  const baseTs = Date.now() - lines.length * 15000;
  let labeledCount = 0;

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i].trim();
    if (!raw) continue;

    const mBracket = raw.match(bracketTsRe);
    if (mBracket) {
      labeledCount += 1;
      parsed.push({
        id: `tr-${parsed.length + 1}`,
        rawSender: mBracket[3].trim(),
        text: mBracket[4].trim(),
        timestamp: parseWhatsAppDate(mBracket[1], mBracket[2]),
      });
      continue;
    }

    const mInline = raw.match(inlineTimeRe);
    if (mInline) {
      labeledCount += 1;
      parsed.push({
        id: `tr-${parsed.length + 1}`,
        rawSender: mInline[1].trim(),
        text: mInline[3].trim(),
        timestamp: baseTs + i * 15000,
      });
      continue;
    }

    const mPrefix = raw.match(senderPrefixRe);
    if (mPrefix && !/^https?$/i.test(mPrefix[1].trim())) {
      labeledCount += 1;
      parsed.push({
        id: `tr-${parsed.length + 1}`,
        rawSender: mPrefix[1].trim(),
        text: mPrefix[2].trim(),
        timestamp: baseTs + i * 15000,
      });
      continue;
    }

    // Raw single-line fallback when user pastes messages straight from Viber/Messenger
    parsed.push({
      id: `raw-${parsed.length + 1}`,
      rawSender: fallbackOtherName,
      text: raw,
      timestamp: baseTs + i * 15000,
    });
  }

  // If only 1 line had `:` (e.g. a normal sentence with a colon) and no explicit timestamped headers, keep raw
  if (labeledCount === 1 && parsed.length > 2) {
    return parsed.map((m, idx) => ({
      ...m,
      rawSender: idx === 0 ? fallbackOtherName : fallbackOtherName,
    }));
  }

  return parsed;
}

/**
 * Parse any exported or pasted chat text/JSON/CSV deterministically.
 */
export function parseChatInput(content, fileName = '', fallbackOtherName = 'Contact') {
  const trimmed = (content || '').trim();
  if (!trimmed) {
    return { formatLabel: 'Empty', messages: [], participants: [] };
  }

  const lowerName = (fileName || '').toLowerCase();

  if (lowerName.endsWith('.json') || trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const { formatLabel, messages } = parseJsonChat(trimmed);
    return {
      formatLabel,
      messages,
      participants: Array.from(new Set(messages.map((m) => m.rawSender))),
    };
  }

  if (lowerName.endsWith('.csv') || /^"?date"?\s*,\s*"?(?:time|sender)/im.test(trimmed)) {
    const messages = parseViberCsv(trimmed);
    if (messages.length > 0) {
      return {
        formatLabel: 'Viber CSV Export',
        messages,
        participants: Array.from(new Set(messages.map((m) => m.rawSender))),
      };
    }
  }

  const waMessages = parseWhatsAppTxt(trimmed);
  if (waMessages.length > 0) {
    return {
      formatLabel: 'WhatsApp TXT',
      messages: waMessages,
      participants: Array.from(new Set(waMessages.map((m) => m.rawSender))),
    };
  }

  const transcriptMessages = parseGenericTranscript(trimmed, fallbackOtherName);
  return {
    formatLabel: 'Copied Chat Transcript',
    messages: transcriptMessages,
    participants: Array.from(new Set(transcriptMessages.map((m) => m.rawSender))),
  };
}
