(function () {
  'use strict';

  const HOST_ID = 'lurelens-shadow-host';
  let isExpanded = false;
  let debounceTimer = null;
  let latestMessages = [];
  let lastSentFingerprint = '';
  let lastSentAt = 0;
  let threadUpdatedAt = 0;
  const alertedContacts = new Set();

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function cleanContactName(raw) {
    return (raw || '').replace(/^Conversation with\s+/i, '').trim();
  }

  function playLocalAlertChime() {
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
        const start = ctx.currentTime + idx * 0.15;
        gain.gain.setValueAtTime(0.12, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.13);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.14);
      });
    } catch {
      // Ignore AudioContext autoplay restrictions until user interacts
    }
  }

  function getComposerBounds() {
    const composers = document.querySelectorAll('[role="textbox"], [contenteditable="true"], textarea');
    for (const el of composers) {
      const r = el.getBoundingClientRect();
      if (r.width > 120 && r.height > 12 && r.bottom > window.innerHeight * 0.65) {
        return r;
      }
    }
    return null;
  }

  function getInstagramChatLeft() {
    const composerRect = getComposerBounds();
    if (composerRect && composerRect.left > 200) {
      return Math.max(240, composerRect.left - 64);
    }
    return window.innerWidth >= 1000 ? 360 : 280;
  }

  function extractContactTitle() {
    const host = window.location.hostname;
    if (host.includes('whatsapp.com')) {
      const el = document.querySelector('#main header [title], #main header span[dir="auto"]');
      if (el && el.textContent.trim()) return cleanContactName(el.textContent);
    } else if (host.includes('telegram.org')) {
      const el = document.querySelector('.TopBar .peer-title, .chat-info .peer-title, .top .title');
      if (el && el.textContent.trim()) return cleanContactName(el.textContent);
    } else if (host.includes('messenger.com') || host.includes('facebook.com')) {
      const mainEl = document.querySelector('[role="main"]');
      if (mainEl) {
        const mainRect = mainEl.getBoundingClientRect();
        const candidates = mainEl.querySelectorAll('h1, h2, h3, a[role="link"] span, span[dir="auto"]');
        for (const el of candidates) {
          const r = el.getBoundingClientRect();
          if (r.height === 0 || r.top < mainRect.top || r.top > mainRect.top + 76) continue;
          const txt = cleanContactName(el.textContent);
          if (
            txt.length >= 2 &&
            txt.length <= 48 &&
            !/^(messenger|chats|active|online|call|video|info|search|mute|profile|share)$/i.test(txt)
          ) {
            return txt;
          }
        }
      }
      if (document.title && document.title.includes('|')) {
        const part = cleanContactName(document.title.split('|')[0]);
        if (part && !/messenger|facebook/i.test(part)) return part;
      }
      const mMatch = window.location.pathname.match(/\/(?:e2ee\/)?t\/([a-zA-Z0-9_.-]+)/);
      if (mMatch) return `Messenger #${mMatch[1].slice(-4)}`;
    } else if (host.includes('instagram.com')) {
      const chatLeft = getInstagramChatLeft();
      const els = document.querySelectorAll(
        'header span[dir="auto"], header a span, header h1, header h2, [role="main"] span[dir="auto"], a[href*="/"] span, [role="button"] span, h1, h2'
      );
      for (const el of els) {
        const r = el.getBoundingClientRect();
        if (r.height === 0 || r.top < 0 || r.top > 96 || r.left < chatLeft - 24) continue;
        const txt = cleanContactName(el.textContent);
        if (
          txt.length >= 2 &&
          txt.length <= 48 &&
          !/^(active\b|online\b|instagram|messages|requests|typing|seen\b|audio call|video call|end-to-end|encrypted|details|info|\d+\s*[smhdw]\b)/i.test(
            txt
          )
        ) {
          return txt;
        }
      }
      const igMatch = window.location.pathname.match(/\/direct\/t\/([a-zA-Z0-9_-]+)/);
      if (igMatch) return `IG Direct #${igMatch[1].slice(-4)}`;
    } else if (host.includes('discord.com')) {
      const el = document.querySelector('h1[class*="title"], [class*="titleWrapper"] h1');
      if (el && el.textContent.trim()) return cleanContactName(el.textContent);
      const dcMatch = window.location.pathname.match(/\/channels\/@me\/(\d+)/);
      if (dcMatch) return `Discord DM #${dcMatch[1].slice(-4)}`;
    }
    return host;
  }

  function extractMessagesFromDOM() {
    const host = window.location.hostname;
    const messages = [];

    if (host.includes('whatsapp.com')) {
      const candidates = document.querySelectorAll('#main .message-in, #main .message-out, #main [data-id]');
      const visited = new Set();
      candidates.forEach((node) => {
        const container = node.closest('.message-in, .message-out') || node;
        if (visited.has(container)) return;
        visited.add(container);

        const isMe =
          container.classList.contains('message-out') ||
          Boolean(container.querySelector('.message-out'));
        const textEl =
          container.querySelector('.selectable-text span') ||
          container.querySelector('[data-testid="msg-text"]') ||
          container.querySelector('[data-pre-plain-text] .selectable-text') ||
          container.querySelector('.copyable-text span');
        const text = textEl ? textEl.innerText.trim() : '';
        if (!text) return;

        let timestamp = messages.length * 30000;
        const metaEl = container.querySelector('[data-pre-plain-text]');
        if (metaEl) {
          const pre = metaEl.getAttribute('data-pre-plain-text') || '';
          const m = pre.match(/\[(\d{1,2}:\d{2}(?:\s*[AP]M)?),\s*(\d{1,2}\/\d{1,2}\/\d{2,4})\]/i);
          if (m) {
            const parsed = Date.parse(`${m[2]} ${m[1]}`);
            if (Number.isFinite(parsed)) timestamp = parsed;
          }
        }

        messages.push({
          id: `wa-dom-${messages.length}`,
          sender: isMe ? 'me' : 'other',
          text,
          timestamp,
        });
      });
    } else if (host.includes('telegram.org')) {
      const nodes = document.querySelectorAll('.Message, .message, [data-message-id]');
      nodes.forEach((node, idx) => {
        const isMe =
          node.classList.contains('own') ||
          node.classList.contains('is-out') ||
          node.classList.contains('message-out');
        const textEl =
          node.querySelector('.text-content') ||
          node.querySelector('.message-text') ||
          node.querySelector('.translatable-message');
        const text = textEl ? textEl.innerText.trim() : '';
        if (!text) return;

        messages.push({
          id: `tg-dom-${idx}`,
          sender: isMe ? 'me' : 'other',
          text,
          timestamp: idx * 30000,
        });
      });
    } else if (host.includes('messenger.com') || host.includes('facebook.com')) {
      const mainEl = document.querySelector('[role="main"]') || document.body;
      const mainRect = mainEl.getBoundingClientRect();
      const rows = mainEl.querySelectorAll('[role="row"]');
      const seen = new Set();
      const uiNoise =
        /^(Enter|Send|Message|Messages|Compose|Edited|You sent|Sent \d|Delivered|Seen|Active now|End-to-end encrypted|Profile|Mute|Search|Chat info|Customize chat|Media & files|Privacy & support|Audio call|Video call|Call back|Call again|Learn more|\d{1,2}:\d{2}\s?(AM|PM)?)$/i;
      const domainRe = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i;

      let msgIdx = 0;
      rows.forEach((row) => {
        if (row.closest('[role="complementary"], [role="navigation"], header, [role="dialog"]')) return;
        const rowRect = row.getBoundingClientRect();
        if (rowRect.height === 0 || rowRect.width === 0) return;

        const rowText = row.innerText || '';
        const isReplyRow = /replied to/i.test(rowText);
        const leafNodes = Array.from(row.querySelectorAll('[dir="auto"]')).filter(
          (n) => !n.querySelector('[dir="auto"]')
        );

        const rowBubbles = [];
        for (const node of leafNodes) {
          if (
            node.closest(
              '[role="textbox"], [contenteditable="true"], [role="complementary"], [role="navigation"], header, [role="dialog"]'
            )
          ) {
            continue;
          }
          let cur = node.parentElement;
          let insideReplyQuote = false;
          while (cur && cur !== row) {
            const aria = cur.getAttribute('aria-label') || '';
            if (/replied/i.test(aria) || cur.tagName === 'BLOCKQUOTE') {
              insideReplyQuote = true;
              break;
            }
            cur = cur.parentElement;
          }
          if (insideReplyQuote) continue;

          const text = node.innerText ? node.innerText.trim() : '';
          if (!text || text.length < 2) continue;
          if (
            uiNoise.test(text) ||
            /end-to-end encryption|you replied to|replied to you|replied to |learn more|reacted .* to your message/i.test(
              text
            )
          ) {
            continue;
          }

          const rect = node.getBoundingClientRect();
          if (
            rect.height === 0 ||
            rect.top < mainRect.top + 68 ||
            rect.bottom > window.innerHeight - 58
          ) {
            continue;
          }

          rowBubbles.push({ node, text, rect });
        }

        const startIdx = isReplyRow && rowBubbles.length >= 2 ? 1 : 0;
        for (let i = startIdx; i < rowBubbles.length; i++) {
          const { node, text, rect } = rowBubbles[i];
          const prevText = messages.length > 0 ? messages[messages.length - 1].text.toLowerCase() : '';
          if (domainRe.test(text)) {
            const anchor = node.closest('a');
            const isPreviewCard = anchor && (anchor.innerText || '').includes('\n');
            if (isPreviewCard || prevText.includes(text.toLowerCase())) continue;
          }

          const dedupe = `${Math.round(rect.top)}:${text}`;
          if (seen.has(dedupe)) continue;
          seen.add(dedupe);

          const leftGap = Math.max(0, rect.left - rowRect.left);
          const rightGap = Math.max(0, rowRect.right - rect.right);
          const isMe = leftGap > rightGap + 16;

          messages.push({
            id: `msg-dom-${msgIdx++}`,
            sender: isMe ? 'me' : 'other',
            text,
            timestamp: Date.now(),
          });
        }
      });

      for (let i = 0; i < messages.length; i++) {
        messages[i].timestamp = Date.now() - (messages.length - i) * 30000;
      }
    } else if (host.includes('instagram.com')) {
      if (!window.location.pathname.startsWith('/direct')) return [];
      const chatLeft = getInstagramChatLeft();
      const chatRight = window.innerWidth;
      const fallbackMidX = (chatLeft + chatRight) / 2;
      const seen = new Set();
      const domainRe = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i;
      const igNoise =
        /^(Seen\b|Active\b|You replied|.*replied to.*|Unsent a message|Liked a message|Reacted .* to your message|Message\.\.\.|Send|Audio call.*|Video call.*|\d{1,2}:\d{2}\s*(AM|PM)?)$/i;

      const igRows = Array.from(document.querySelectorAll('[role="row"]')).filter((r) => {
        const rr = r.getBoundingClientRect();
        return rr.height > 0 && rr.width > 180 && rr.left >= chatLeft - 40;
      });

      let msgIdx = 0;

      if (igRows.length > 0) {
        igRows.forEach((row) => {
          const rowRect = row.getBoundingClientRect();
          const isReplyRow = /replied to|you replied/i.test(row.innerText || '');
          const leafNodes = Array.from(row.querySelectorAll('[dir="auto"]')).filter(
            (n) => !n.querySelector('[dir="auto"]')
          );
          const rowBubbles = [];
          for (const node of leafNodes) {
            if (node.closest('[role="textbox"], [contenteditable="true"], nav, header')) continue;
            const text = node.innerText ? node.innerText.trim() : '';
            if (!text || text.length < 2 || igNoise.test(text)) continue;

            const rect = node.getBoundingClientRect();
            if (
              rect.height === 0 ||
              rect.top < 72 ||
              rect.bottom > window.innerHeight - 58 ||
              rect.left < chatLeft - 24
            ) {
              continue;
            }
            rowBubbles.push({ text, rect });
          }

          const startIdx = isReplyRow && rowBubbles.length >= 2 ? 1 : 0;
          for (let i = startIdx; i < rowBubbles.length; i++) {
            const { text, rect } = rowBubbles[i];
            const prevText =
              messages.length > 0 ? messages[messages.length - 1].text.toLowerCase() : '';
            if (domainRe.test(text) && prevText.includes(text.toLowerCase())) continue;

            const dedupe = `${Math.round(rect.top)}:${text}`;
            if (seen.has(dedupe)) continue;
            seen.add(dedupe);

            const leftGap = Math.max(0, rect.left - rowRect.left);
            const rightGap = Math.max(0, rowRect.right - rect.right);
            const isMe = leftGap > rightGap + 16;

            messages.push({
              id: `ig-dom-${msgIdx++}`,
              sender: isMe ? 'me' : 'other',
              text,
              timestamp: Date.now(),
            });
          }
        });
      } else {
        const nodes = Array.from(document.querySelectorAll('[dir="auto"]')).filter(
          (n) => !n.querySelector('[dir="auto"]')
        );
        nodes.forEach((node) => {
          if (node.closest('[role="textbox"], [contenteditable="true"], nav, header')) return;
          const text = node.innerText ? node.innerText.trim() : '';
          if (!text || text.length < 2 || igNoise.test(text)) return;

          const rect = node.getBoundingClientRect();
          if (
            rect.height === 0 ||
            rect.top < 72 ||
            rect.bottom > window.innerHeight - 58 ||
            rect.left < chatLeft - 24
          ) {
            return;
          }

          const prevText =
            messages.length > 0 ? messages[messages.length - 1].text.toLowerCase() : '';
          if (domainRe.test(text) && prevText.includes(text.toLowerCase())) return;

          const dedupe = `${Math.round(rect.top)}:${text}`;
          if (seen.has(dedupe)) return;
          seen.add(dedupe);

          const centerX = rect.left + rect.width / 2;
          const isMe = centerX > fallbackMidX;

          messages.push({
            id: `ig-dom-${msgIdx++}`,
            sender: isMe ? 'me' : 'other',
            text,
            timestamp: Date.now(),
          });
        });
      }

      for (let i = 0; i < messages.length; i++) {
        messages[i].timestamp = Date.now() - (messages.length - i) * 30000;
      }
    } else if (host.includes('discord.com')) {
      const selfUserEl = document.querySelector(
        '[class*="panels"] [class*="panelTitle"], [aria-label*="User area"] [class*="title"]'
      );
      const selfName = selfUserEl ? selfUserEl.textContent.trim().toLowerCase() : '';
      let lastAuthor = '';
      const nodes = document.querySelectorAll('[id^="message-content-"]');
      nodes.forEach((node, idx) => {
        const text = node.innerText ? node.innerText.trim() : '';
        if (!text) return;
        const li = node.closest('li');
        const authorEl = li ? li.querySelector('[class*="username"]') : null;
        if (authorEl && authorEl.textContent.trim()) {
          lastAuthor = authorEl.textContent.trim().toLowerCase();
        }
        const isMe = Boolean(selfName && lastAuthor && selfName === lastAuthor);
        messages.push({
          id: `dc-dom-${idx}`,
          sender: isMe ? 'me' : 'other',
          text,
          timestamp: idx * 30000,
        });
      });
    }

    return messages;
  }

  function ensureShadowUI() {
    let host = document.getElementById(HOST_ID);
    if (!host) {
      host = document.createElement('div');
      host.id = HOST_ID;
      host.style.position = 'fixed';
      host.style.bottom = '16px';
      host.style.right = '16px';
      host.style.zIndex = '2147483647';
      document.documentElement.appendChild(host);
    }

    const shadow = host.shadowRoot || host.attachShadow({ mode: 'open' });
    if (!shadow.querySelector('#lurelens-root')) {
      const style = document.createElement('style');
      style.textContent = `
        * { box-sizing: border-box; font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace; }
        .wrap { display: flex; flex-direction: column; align-items: flex-end; gap: 8px; }
        .pill {
          height: 28px;
          padding: 0 10px;
          background: #111114;
          border: 1px solid #27272A;
          color: #FAFAFA;
          font-size: 11px;
          display: inline-flex;
          align-items: center;
          gap: 8px;
          cursor: pointer;
          user-select: none;
        }
        .pill:hover { border-color: #52525B; }
        .dot { width: 7px; height: 7px; border-radius: 9999px; display: inline-block; }
        .panel {
          width: 340px;
          max-height: 400px;
          overflow-y: auto;
          background: #09090B;
          border: 1px solid #27272A;
          color: #FAFAFA;
          padding: 12px;
          font-size: 11px;
          display: none;
        }
        .panel.open { display: block; }
        .alert-banner {
          margin-bottom: 8px;
          padding: 6px 8px;
          border: 1px solid #EF4444;
          background: rgba(239, 68, 68, 0.14);
          color: #EF4444;
          font-weight: 700;
          font-size: 10px;
        }
        .row { display: flex; justify-content: space-between; padding: 4px 0; border-bottom: 1px solid #27272A; }
        .muted { color: #A1A1AA; }
        .ev { margin-top: 8px; padding: 6px; background: #111114; border: 1px solid #27272A; }
        .actions { display: flex; gap: 6px; margin-top: 8px; }
        .btn { flex: 1; background: #18181B; border: 1px solid #27272A; color: #FAFAFA; font-size: 10px; padding: 5px 6px; cursor: pointer; font-family: inherit; }
        .btn:hover { border-color: #52525B; }
      `;
      const root = document.createElement('div');
      root.id = 'lurelens-root';
      root.className = 'wrap';
      root.innerHTML = `
        <div class="panel" id="ll-panel"></div>
        <button class="pill" id="ll-pill" type="button">
          <span class="dot" id="ll-dot" style="background:#10B981"></span>
          <span id="ll-label">LureLens: Symmetric</span>
        </button>
      `;
      shadow.appendChild(style);
      shadow.appendChild(root);

      shadow.getElementById('ll-pill').addEventListener('click', () => {
        isExpanded = !isExpanded;
        shadow.getElementById('ll-panel').classList.toggle('open', isExpanded);
      });

      shadow.getElementById('ll-panel').addEventListener('click', (e) => {
        const target = e.target;
        if (!(target instanceof HTMLElement)) return;
        if (target.id === 'll-copy-btn' || target.id === 'll-export-btn') {
          const payload = JSON.stringify(
            {
              source: 'LureLens-Extension',
              host: window.location.hostname,
              exportedAt: new Date().toISOString(),
              messages: latestMessages.map((m, idx) => ({
                id: m.id || idx + 1,
                type: 'message',
                from: m.sender === 'me' ? 'Me (Local User)' : `Contact (${window.location.hostname})`,
                date_unixtime: Math.floor((m.timestamp || Date.now()) / 1000),
                text: m.text,
              })),
            },
            null,
            2
          );
          if (target.id === 'll-copy-btn' && navigator.clipboard) {
            navigator.clipboard.writeText(payload).then(() => {
              target.textContent = 'COPIED!';
              setTimeout(() => {
                target.textContent = 'COPY FOR DESKTOP';
              }, 1500);
            });
          } else if (target.id === 'll-export-btn') {
            const blob = new Blob([payload], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `lurelens-web-thread-${Date.now()}.json`;
            a.click();
            URL.revokeObjectURL(url);
          }
        }
      });
    }
    return shadow;
  }

  function renderAnalysis() {
    if (!window.LureLensEngine) return;
    const messages = extractMessagesFromDOM();
    latestMessages = messages;
    const analysis = window.LureLensEngine.analyzeConversation(messages);
    const contact = extractContactTitle();

    const lastMsg = messages[messages.length - 1];
    const fp = `${contact}|${messages.length}|${lastMsg?.text || ''}|${lastMsg?.sender || ''}`;
    const now = Date.now();

    if (fp !== lastSentFingerprint) {
      lastSentFingerprint = fp;
      threadUpdatedAt = now;
    }

    if (
      messages.length > 0 &&
      contact !== window.location.hostname &&
      (now - lastSentAt > 15000 || threadUpdatedAt === now) &&
      typeof chrome !== 'undefined' &&
      chrome.runtime?.sendMessage
    ) {
      lastSentAt = now;
      try {
        chrome.runtime.sendMessage({
          type: 'LURELENS_THREAD_UPDATE',
          thread: {
            key: `${window.location.hostname}::${contact}`,
            host: window.location.hostname,
            contact,
            updatedAt: threadUpdatedAt || now,
            messages: messages.slice(-50),
            analysis,
          },
        });
      } catch {
        // Ignore extension context invalidated on reload
      }
    }

    const shadow = ensureShadowUI();
    const dot = shadow.getElementById('ll-dot');
    const label = shadow.getElementById('ll-label');
    const panel = shadow.getElementById('ll-panel');

    const isHighAlert =
      (analysis.compositeScore >= 80 || analysis.activeDimensions >= 3) &&
      contact !== window.location.hostname;

    if (isHighAlert && !alertedContacts.has(contact)) {
      alertedContacts.add(contact);
      playLocalAlertChime();
      isExpanded = true;
      panel.classList.add('open');
    }

    let color = '#10B981';
    let pillText = 'LureLens: Symmetric';
    if (analysis.riskLevel === 'MEDIUM') {
      color = '#F59E0B';
      pillText = `Watchlist (${analysis.activeDimensions}/4)`;
    } else if (analysis.riskLevel === 'HIGH') {
      color = '#EF4444';
      pillText = `High Risk (${analysis.activeDimensions}/4)`;
    }

    dot.style.background = color;
    label.textContent = pillText;

    const alertBannerHtml = isHighAlert
      ? `<div class="alert-banner">HIGH MANIPULATION ALERT (${analysis.compositeScore}%) — ${escapeHtml(contact)}</div>`
      : '';

    const dimsHtml = Object.entries(analysis.dimensionsMap)
      .map(
        ([k, v]) =>
          `<div class="row"><span class="muted">${escapeHtml(k)}</span><span style="color:${
            v ? '#EF4444' : '#10B981'
          }">${v ? '[TRIPPED]' : '[PASS]'}</span></div>`
      )
      .join('');

    const evHtml =
      analysis.evidence.length === 0
        ? '<div class="ev muted">No triggers detected in visible thread.</div>'
        : analysis.evidence
            .slice(-5)
            .reverse()
            .map(
              (ev) =>
                `<div class="ev"><div>#${ev.messageIndex + 1} ${escapeHtml(
                  ev.label
                )}</div><div class="muted">"${escapeHtml(ev.snippet)}"</div></div>`
            )
            .join('');

    panel.innerHTML = `
      ${alertBannerHtml}
      <div class="row"><span>CONTACT</span><span>${escapeHtml(contact)}</span></div>
      <div class="row"><span>STAGE</span><span>${escapeHtml(analysis.stage)}</span></div>
      <div class="row"><span class="muted">SCORE</span><span>${analysis.compositeScore}/100</span></div>
      <div class="row"><span class="muted">ASYMMETRY</span><span>${analysis.metrics.asymmetryRatio.toFixed(2)}</span></div>
      <div class="row"><span class="muted">MESSAGES SCANNED</span><span>${analysis.metrics.totalMessages}</span></div>
      ${dimsHtml}
      ${evHtml}
      <div class="actions">
        <button class="btn" id="ll-copy-btn" type="button">COPY FOR DESKTOP</button>
        <button class="btn" id="ll-export-btn" type="button">EXPORT .JSON</button>
      </div>
    `;
  }

  function scheduleScan() {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(renderAnalysis, 350);
  }

  ensureShadowUI();
  renderAnalysis();
  setInterval(renderAnalysis, 2500);

  const observer = new MutationObserver(scheduleScan);
  observer.observe(document.body || document.documentElement, {
    childList: true,
    subtree: true,
  });
})();
