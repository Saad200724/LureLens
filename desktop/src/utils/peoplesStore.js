import { analyzeConversation } from '@core/engine.js';

const PEOPLES_KEY = 'lurelens_peoples_v1';
const MAX_PEOPLES = 100;

export function normalizePlatform(raw = '') {
  const s = raw.toLowerCase();
  if (s.includes('whatsapp') || s.includes('w4b')) return 'WhatsApp';
  if (s.includes('messenger') || s.includes('facebook') || s.includes('orca') || s.includes('mlite')) return 'Messenger';
  if (s.includes('instagram')) return 'Instagram';
  if (s.includes('telegram') || s.includes('thunderdog')) return 'Telegram';
  if (s.includes('viber')) return 'Viber';
  if (s.includes('tencent') || s.includes('wechat')) return 'WeChat';
  if (s.includes('discord')) return 'Discord';
  if (s.includes('signal') || s.includes('securesms')) return 'Signal';
  if (s.includes('snapchat')) return 'Snapchat';
  return raw || 'Local';
}

export function loadPeoples() {
  try {
    const raw = localStorage.getItem(PEOPLES_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function savePeoples(list) {
  try {
    localStorage.setItem(PEOPLES_KEY, JSON.stringify(list.slice(0, MAX_PEOPLES)));
  } catch {
    // Ignore storage quota errors
  }
}

const RISK_RANK = { HIGH: 3, MEDIUM: 2, LOW: 1 };

export function upsertPerson({ contact, platform, messages }) {
  const cleanContact = (contact || 'Unknown').replace(/^Conversation with\s+/i, '').trim();
  const cleanPlatform = normalizePlatform(platform);
  const key = `${cleanPlatform}::${cleanContact}`;
  const trimmedMsgs = (messages || []).slice(-50);
  const analysis = analyzeConversation(trimmedMsgs);

  const entry = {
    key,
    contact: cleanContact,
    platform: cleanPlatform,
    updatedAt: Date.now(),
    messages: trimmedMsgs,
    analysis,
  };

  const existing = loadPeoples().filter((p) => p.key !== key);
  const next = [entry, ...existing]
    .sort((a, b) => {
      const rDiff = (RISK_RANK[b.analysis?.riskLevel] || 0) - (RISK_RANK[a.analysis?.riskLevel] || 0);
      if (rDiff !== 0) return rDiff;
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    })
    .slice(0, MAX_PEOPLES);

  savePeoples(next);
  return { list: next, entry };
}

export function removePerson(key) {
  const next = loadPeoples().filter((p) => p.key !== key);
  savePeoples(next);
  return next;
}

export function clearAllPeoples() {
  savePeoples([]);
  return [];
}

export function playForensicAlertChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [880, 660, 880];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const start = ctx.currentTime + idx * 0.16;
      gain.gain.setValueAtTime(0.14, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.15);
    });
  } catch {
    // Ignore audio context autoplay restrictions
  }
}
