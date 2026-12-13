const LOOPBACK_URL = 'http://127.0.0.1:47291/ingest';

async function pushToDesktop(thread) {
  try {
    const res = await fetch(LOOPBACK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(thread),
    });
    return res.ok;
  } catch {
    return false;
  }
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || msg.type !== 'LURELENS_THREAD_UPDATE' || !msg.thread) return;

  const thread = msg.thread;
  chrome.storage.local.get(['lurelens_threads'], async (data) => {
    const threads = data.lurelens_threads || {};
    threads[thread.key] = thread;

    const desktopSynced = await pushToDesktop(thread);
    chrome.storage.local.set({
      lurelens_threads: threads,
      lurelens_desktop_connected: desktopSynced,
      lurelens_last_sync: Date.now(),
    });
    sendResponse({ ok: true, desktopSynced });
  });

  return true;
});
