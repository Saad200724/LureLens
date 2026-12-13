(function () {
  'use strict';

  function broadcastThreads() {
    try {
      chrome.storage.local.get(['lurelens_threads'], (data) => {
        const list = Object.values(data?.lurelens_threads || {});
        window.postMessage(
          {
            source: 'LURELENS_WORKBENCH_SYNC',
            threads: list,
          },
          window.location.origin
        );
      });
    } catch {
      // Ignore extension context invalidated
    }
  }

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === 'local' && changes.lurelens_threads) {
      const next = Object.values(changes.lurelens_threads.newValue || {});
      window.postMessage(
        {
          source: 'LURELENS_WORKBENCH_SYNC',
          threads: next,
        },
        window.location.origin
      );
    }
  });

  window.addEventListener('message', (event) => {
    if (event.source !== window || !event.data || typeof event.data !== 'object') return;
    const { source } = event.data;
    if (source === 'LURELENS_WORKBENCH_PING') {
      broadcastThreads();
    } else if (source === 'LURELENS_WORKBENCH_CLEAR') {
      chrome.runtime.sendMessage({ type: 'LURELENS_CLEAR_ALL' }, () => {
        broadcastThreads();
      });
    } else if (source === 'LURELENS_WORKBENCH_REMOVE') {
      chrome.runtime.sendMessage(
        {
          type: 'LURELENS_REMOVE_THREAD',
          contact: event.data.contact,
          key: event.data.key,
        },
        () => {
          broadcastThreads();
        }
      );
    }
  });

  broadcastThreads();
})();
