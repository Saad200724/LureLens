function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderPopup(desktopOnline) {
  const statusEl = document.getElementById('desktop-status');
  const countEl = document.getElementById('thread-count');
  const listEl = document.getElementById('thread-list');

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

      if (threads.length === 0) {
        listEl.innerHTML =
          '<div class="empty">Open WhatsApp Web, Messenger, Instagram, Telegram, or Discord to monitor threads locally.</div>';
        return;
      }

      listEl.innerHTML = '';
      for (const t of threads) {
        const a = t.analysis || {};
        const score = Number(a.compositeScore || 0);
        const card = document.createElement('div');
        card.className = 'card';
        card.innerHTML = `
          <div class="card-top">
            <span class="name">${escapeHtml(t.contact || t.host)}</span>
            <span class="risk-${escapeHtml(a.riskLevel || 'LOW')}">${escapeHtml(a.riskLevel || 'LOW')} (${a.activeDimensions || 0}/4 · ${score}%)</span>
          </div>
          <div class="meta">${escapeHtml(t.host)} · ${t.messages?.length || 0} msgs · Asym ${Number(a.metrics?.asymmetryRatio || 0).toFixed(2)}x</div>
        `;
        listEl.appendChild(card);
      }
    }
  );
}

document.addEventListener('DOMContentLoaded', async () => {
  let desktopOnline = false;
  try {
    const res = await fetch('http://127.0.0.1:47291/threads');
    desktopOnline = res.ok;
  } catch {
    desktopOnline = false;
  }

  renderPopup(desktopOnline);

  const clearBtn = document.getElementById('clear-btn');
  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: 'LURELENS_CLEAR_ALL' }, () => {
        renderPopup(desktopOnline);
      });
    });
  }
});
