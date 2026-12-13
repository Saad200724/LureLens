const LOOPBACK_URL = 'http://127.0.0.1:47291/ingest';

async function pushToDesktop(threads) {
  try {
    const res = await fetch(LOOPBACK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ threads }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

function cleanContact(raw, host) {
  return (raw || host || '').replace(/^Conversation with\s+/i, '').trim();
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || msg.type !== 'LURELENS_THREAD_UPDATE' || !msg.thread) return;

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
  };

  chrome.storage.local.get(['lurelens_threads'], async (data) => {
    const rawThreads = data.lurelens_threads || {};
    const cleanedThreads = {};

    // Prune legacy placeholder keys or "Conversation with " prefixes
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
    const allThreads = Object.values(cleanedThreads);

    const desktopSynced = await pushToDesktop(allThreads);
    chrome.storage.local.set({
      lurelens_threads: cleanedThreads,
      lurelens_desktop_connected: desktopSynced,
      lurelens_last_sync: Date.now(),
    });
    sendResponse({ ok: true, desktopSynced });
  });

  return true;
});
