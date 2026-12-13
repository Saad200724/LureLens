document.addEventListener('DOMContentLoaded', async () => {
  const statusEl = document.getElementById('desktop-status');
  const countEl = document.getElementById('thread-count');
  const listEl = document.getElementById('thread-list');

  let desktopOnline = false;
  try {
    const res = await fetch('http://127.0.0.1:47291/threads');
    desktopOnline = res.ok;
  } catch {
    desktopOnline = false;
  }

  chrome.storage.local.get(
    ['lurelens_threads', 'lurelens_desktop_connected'],
    (data) => {
      const connected = desktopOnline || Boolean(data.lurelens_desktop_connected);
      statusEl.textContent = connected
        ? 'Desktop .exe: LIVE SYNC (127.0.0.1)'
        : 'Desktop .exe: Offline (Local Storage)';
      statusEl.style.color = connected ? '#10B981' : '#A1A1AA';

      const threads = Object.values(data.lurelens_threads || {}).sort(
        (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)
      );
      countEl.textContent = `${threads.length} Thread${threads.length === 1 ? '' : 's'}`;

      if (threads.length === 0) return;
      listEl.innerHTML = '';

      for (const t of threads) {
        const a = t.analysis || {};
        const card = document.createElement('div');
        card.className = 'card';
        card.innerHTML = `
          <div class="card-top">
            <span class="name">${t.contact || t.host}</span>
            <span class="risk-${a.riskLevel || 'LOW'}">${a.riskLevel || 'LOW'} (${a.activeDimensions || 0}/4)</span>
          </div>
          <div class="meta">${t.host} · ${t.messages?.length || 0} msgs · Asym ${Number(a.metrics?.asymmetryRatio || 0).toFixed(2)}x</div>
        `;
        listEl.appendChild(card);
      }
    }
  );
});
