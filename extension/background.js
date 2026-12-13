const BASE_URL = 'http://127.0.0.1:47291';

async function pushToDesktop(threads) {
  try {
    const res = await fetch(`${BASE_URL}/ingest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ threads }),
    });
    if (!res.ok) return { desktopSynced: false, clearedAllAt: 0, deletedKeys: {} };
    const json = await res.json().catch(() => ({}));
    return {
      desktopSynced: true,
      clearedAllAt: Number(json?.clearedAllAt) || 0,
      deletedKeys: json?.deletedKeys && typeof json.deletedKeys === 'object' ? json.deletedKeys : {},
    };
  } catch {
    return { desktopSynced: false, clearedAllAt: 0, deletedKeys: {} };
  }
}

async function notifyDesktopClear() {
  try {
    await fetch(`${BASE_URL}/clear`, { method: 'POST' });
  } catch {
    // Desktop offline
  }
}

async function notifyDesktopRemove(contact, key) {
  try {
    await fetch(`${BASE_URL}/remove`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contact, key }),
    });
  } catch {
    // Desktop offline
  }
}

function cleanContact(raw, host) {
  return (raw || host || '').replace(/^Conversation with\s+/i, '').trim();
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg) return;

  if (msg.type === 'LURELENS_CLEAR_ALL') {
    chrome.storage.local.set(
      {
        lurelens_threads: {},
        lurelens_last_sync: Date.now(),
      },
      async () => {
        await notifyDesktopClear();
        sendResponse({ ok: true });
      }
    );
    return true;
  }

  if (msg.type === 'LURELENS_REMOVE_THREAD') {
    chrome.storage.local.get(['lurelens_threads'], async (data) => {
      const threads = { ...(data.lurelens_threads || {}) };
      for (const [k, v] of Object.entries(threads)) {
        if (
          (msg.key && k === msg.key) ||
          (msg.contact && v?.contact && v.contact === msg.contact)
        ) {
          delete threads[k];
        }
      }
      chrome.storage.local.set({ lurelens_threads: threads, lurelens_last_sync: Date.now() });
      await notifyDesktopRemove(msg.contact, msg.key);
      sendResponse({ ok: true });
    });
    return true;
  }

  if (msg.type !== 'LURELENS_THREAD_UPDATE' || !msg.thread) return;

  const incoming = msg.thread;
  const contact = cleanContact(incoming.contact, incoming.host);
  if (!contact || contact === incoming.host) {
    sendResponse({ ok: false, skipped: 'placeholder_contact' });
    return;
  }

  const normalizedThread = {
    ...incoming,
    contact,
    key: `${incoming.host}::${contact}`,
    updatedAt: Number(incoming.updatedAt) || Date.now(),
  };

  chrome.storage.local.get(['lurelens_threads'], async (data) => {
    const rawThreads = data.lurelens_threads || {};
    const cleanedThreads = {};

    for (const [k, v] of Object.entries(rawThreads)) {
      if (!v || !v.host) continue;
      if (/Conversation with /i.test(k) || k.endsWith('::www.messenger.com') || k.endsWith('::www.instagram.com')) {
        continue;
      }
      const c = cleanContact(v.contact, v.host);
      if (!c || c === v.host) continue;
      const cleanKey = `${v.host}::${c}`;
      cleanedThreads[cleanKey] = { ...v, contact: c, key: cleanKey };
    }

    cleanedThreads[normalizedThread.key] = normalizedThread;

    const syncRes = await pushToDesktop(Object.values(cleanedThreads));
    if (syncRes.desktopSynced) {
      for (const [k, t] of Object.entries(cleanedThreads)) {
        const ts = Number(t.updatedAt) || 0;
        const delTs = Number(syncRes.deletedKeys[k]) || 0;
        if (ts <= syncRes.clearedAllAt || (delTs > 0 && ts <= delTs)) {
          delete cleanedThreads[k];
        }
      }
    }

    chrome.storage.local.set({
      lurelens_threads: cleanedThreads,
      lurelens_desktop_connected: syncRes.desktopSynced,
      lurelens_last_sync: Date.now(),
    });
    sendResponse({ ok: true, desktopSynced: syncRes.desktopSynced });
  });

  return true;
});
