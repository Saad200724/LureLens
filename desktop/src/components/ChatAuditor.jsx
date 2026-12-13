import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Upload, Download, FileText, Trash2, History, Globe } from 'lucide-react';
import { analyzeConversation } from '@core/engine.js';
import TelemetryPanel from './TelemetryPanel.jsx';

const VAULT_KEY = 'lurelens_audit_vault_v1';

function loadVault() {
  try {
    const raw = localStorage.getItem(VAULT_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveVault(entries) {
  try {
    localStorage.setItem(VAULT_KEY, JSON.stringify(entries.slice(0, 10)));
  } catch {
    // Ignore storage quota errors
  }
}

function parseWhatsAppDate(dateStr, timeStr) {
  const parts = dateStr.split(/[\/.-]/).map((n) => parseInt(n, 10));
  if (parts.length !== 3) return Date.now();

  let [d, m, y] = parts;
  if (y < 100) y += 2000;
  // Handle MM/DD/YYYY if second part > 12
  if (m > 12 && d <= 12) {
    [d, m] = [m, d];
  }

  const timeMatch = timeStr.trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i);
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

  // Format 1: [DD/MM/YY, HH:MM(:SS)? (AM/PM)?] Name: Message
  const bracketRegex =
    /^\[(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}),\s*(\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AP]M)?)\]\s*([^:]+):\s*(.*)$/i;
  // Format 2: DD/MM/YYYY, HH:MM(:SS)? (AM/PM)? - Name: Message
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
      // Multi-line message continuation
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

function parseTelegramJson(content) {
  const data = JSON.parse(content);
  const rawList = Array.isArray(data) ? data : Array.isArray(data?.messages) ? data.messages : [];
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

  return parsed;
}

export default function ChatAuditor() {
  const [fileName, setFileName] = useState(null);
  const [formatLabel, setFormatLabel] = useState(null);
  const [rawMessages, setRawMessages] = useState([]);
  const [meParticipant, setMeParticipant] = useState('');
  const [error, setError] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [sgdVersion, setSgdVersion] = useState(0);
  const [vault, setVault] = useState(() => loadVault());
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [extThreads, setExtThreads] = useState([]);

  const fileInputRef = useRef(null);

  useEffect(() => {
    const extApi = typeof window !== 'undefined' ? window.lurelensExt : null;
    if (!extApi) return;
    extApi.getThreads().then((list) => {
      if (Array.isArray(list)) setExtThreads(list);
    });
    const unsub = extApi.onThreadsUpdated((list) => {
      if (Array.isArray(list)) setExtThreads(list);
    });
    return () => unsub?.();
  }, []);

  const loadExtThread = (thread) => {
    setError(null);
    const contactLabel = thread.contact || thread.host || 'Contact';
    setFileName(`${contactLabel} (${thread.host})`);
    setFormatLabel('Live Chrome Extension');
    setRawMessages(
      (thread.messages || []).map((m, idx) => ({
        id: m.id || `ext-${idx}`,
        rawSender: m.sender === 'me' ? 'Me' : contactLabel,
        text: m.text,
        timestamp: m.timestamp || Date.now(),
      }))
    );
    setMeParticipant('Me');
  };

  const participants = useMemo(() => {
    const set = new Set(rawMessages.map((m) => m.rawSender));
    return Array.from(set);
  }, [rawMessages]);

  const normalizedMessages = useMemo(() => {
    return rawMessages.map((m) => ({
      id: m.id,
      sender: m.rawSender === meParticipant ? 'me' : 'other',
      text: m.text,
      timestamp: m.timestamp,
    }));
  }, [rawMessages, meParticipant]);

  const analysis = useMemo(() => analyzeConversation(normalizedMessages), [normalizedMessages, sgdVersion]);

  const evidenceByMsg = useMemo(() => {
    const map = new Map();
    for (const ev of analysis.evidence) {
      if (!map.has(ev.messageIndex)) map.set(ev.messageIndex, []);
      map.get(ev.messageIndex).push(ev);
    }
    return map;
  }, [analysis.evidence]);

  const loadSampleWhatsApp = () => {
    const sampleTxt = `[13/12/26, 01:12] Elena V: Hey! Saw your security talk slides, really sharp work.
[13/12/26, 01:14] Saad: Thanks! Appreciate you checking them out.
[13/12/26, 01:15] Elena V: Seriously I feel like we clicked immediately.
[13/12/26, 01:15] Elena V: Let us move to Telegram where it is private chat, text me on Telegram?
[13/12/26, 01:15] Elena V: Where do you work and which internal team are you on? Do you live alone?
[13/12/26, 01:18] Saad: I prefer keeping chats here and not sharing home details.
[13/12/26, 01:19] Elena V: Keep this between us though. Send a private photo right now? Promise I will delete it right after.
[13/12/26, 01:21] Elena V: Thought you trusted me. Why are you scared? Stop overthinking, just once.`;
    const file = new File([sampleTxt], 'sample_whatsapp_export.txt', { type: 'text/plain' });
    processFile(file);
  };

  const pasteExtensionJson = async () => {
    setError(null);
    try {
      const text = await navigator.clipboard.readText();
      if (!text || !text.trim()) {
        setError('Clipboard is empty. Click "COPY FOR DESKTOP" inside the Chrome Extension first.');
        return;
      }
      const file = new File([text], 'extension_thread.json', { type: 'application/json' });
      processFile(file);
    } catch {
      setError('Clipboard read blocked by browser. Use "EXPORT .JSON" in the Chrome Extension and drop the file here.');
    }
  };

  const processFile = async (file) => {
    if (!file) return;
    setError(null);

    try {
      const content = await file.text();
      let parsed = [];
      let detectedFormat = '';

      if (file.name.toLowerCase().endsWith('.json') || content.trim().startsWith('{')) {
        parsed = parseTelegramJson(content);
        detectedFormat = content.includes('LureLens-Extension') ? 'Chrome Extension JSON' : 'Telegram JSON';
      } else {
        parsed = parseWhatsAppTxt(content);
        detectedFormat = 'WhatsApp TXT';
      }

      if (parsed.length === 0) {
        setError('No valid messages found. Verify WhatsApp .txt or Telegram .json export format.');
        return;
      }

      const uniqueSenders = Array.from(new Set(parsed.map((m) => m.rawSender)));
      const defaultMe = uniqueSenders[0] || '';
      setFileName(file.name);
      setFormatLabel(detectedFormat);
      setRawMessages(parsed);
      setMeParticipant(defaultMe);

      const entry = {
        id: `vault-${Date.now()}`,
        fileName: file.name,
        formatLabel: detectedFormat,
        meParticipant: defaultMe,
        savedAt: new Date().toISOString(),
        messages: parsed.slice(0, 500),
      };
      const nextVault = [entry, ...vault.filter((v) => v.fileName !== file.name)].slice(0, 10);
      setVault(nextVault);
      saveVault(nextVault);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse chat export');
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) processFile(file);
  };

  const handleExportReport = () => {
    const report = {
      tool: 'LureLens v1.0 (Local-Only Forensic Auditor)',
      exportedAt: new Date().toISOString(),
      sourceFile: fileName,
      format: formatLabel,
      meParticipant,
      participants,
      verdict: {
        riskLevel: analysis.riskLevel,
        stage: analysis.stage,
        compositeScore: analysis.compositeScore,
        activeDimensions: analysis.activeDimensions,
        dimensionsMap: analysis.dimensionsMap,
      },
      metrics: analysis.metrics,
      evidence: analysis.evidence,
    };

    const blob = new Blob([JSON.stringify(report, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lurelens-forensic-report-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col h-full">
      {/* Top Bar */}
      <div className="h-12 px-4 border-b border-[#27272A] bg-[#111114] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-3 py-1.5 text-xs font-medium border border-[#27272A] bg-[#09090B] hover:border-[#52525B] text-[#FAFAFA] flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-[#A1A1AA]" />
            Load Chat Export (.txt / .json)
          </button>

          <button
            type="button"
            onClick={loadSampleWhatsApp}
            className="px-2.5 py-1.5 text-[11px] font-mono border border-[#27272A] bg-[#18181B] hover:border-[#52525B] text-[#A1A1AA] hover:text-[#FAFAFA] cursor-pointer"
          >
            Sample .txt
          </button>

          <button
            type="button"
            onClick={pasteExtensionJson}
            className="px-2.5 py-1.5 text-[11px] font-mono border border-[#27272A] bg-[#18181B] hover:border-[#52525B] text-[#A1A1AA] hover:text-[#FAFAFA] cursor-pointer"
          >
            Paste Extension JSON
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,.json"
            className="hidden"
            onChange={(e) => processFile(e.target.files?.[0])}
          />

          {participants.length > 0 && (
            <div className="flex items-center gap-2 text-xs font-mono">
              <span className="text-[#A1A1AA]">ME =</span>
              <select
                value={meParticipant}
                onChange={(e) => setMeParticipant(e.target.value)}
                className="bg-[#09090B] border border-[#27272A] px-2 py-1 text-xs font-mono text-[#FAFAFA] focus:outline-none"
              >
                {participants.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <button
          type="button"
          disabled={rawMessages.length === 0}
          onClick={handleExportReport}
          className="px-3 py-1.5 text-xs font-mono border border-[#27272A] bg-[#18181B] text-[#FAFAFA] hover:border-[#52525B] disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          Export Forensic JSON Report
        </button>
      </div>

      {/* Main Split */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0">
        <div
          className="lg:col-span-7 flex flex-col min-h-0 bg-[#09090B] p-4"
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
        >
          {error && (
            <div className="mb-3 p-3 border border-[#EF4444]/40 bg-[#EF4444]/10 text-xs font-mono text-[#EF4444]">
              {error}
            </div>
          )}

          {extThreads.length > 0 && (
            <div className="mb-3 border border-[#10B981]/30 bg-[#111114]">
              <div className="px-3 py-1.5 border-b border-[#27272A] flex items-center justify-between text-[10px] font-mono text-[#10B981]">
                <span className="flex items-center gap-1.5">
                  <Globe className="w-3 h-3" />
                  LIVE CHROME EXTENSION CRAWL (127.0.0.1:47291)
                </span>
                <span>{extThreads.length} ACTIVE</span>
              </div>
              <div className="flex flex-wrap gap-1.5 p-2">
                {extThreads.map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => loadExtThread(t)}
                    className="px-2.5 py-1 text-[11px] font-mono border border-[#27272A] bg-[#09090B] hover:border-[#FAFAFA] text-[#FAFAFA] cursor-pointer"
                  >
                    {t.contact} <span className="text-[#52525B]">({t.messages?.length || 0})</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {rawMessages.length === 0 ? (
            <div className="flex-1 flex flex-col gap-4 min-h-0">
              <div
                onClick={() => fileInputRef.current?.click()}
                className={`flex-1 border border-dashed flex flex-col items-center justify-center text-center p-8 cursor-pointer transition-colors ${
                  isDragging
                    ? 'border-[#FAFAFA] bg-[#111114]'
                    : 'border-[#27272A] hover:border-[#3F3F46]'
                }`}
              >
                <FileText className="w-7 h-7 text-[#52525B] mb-3" />
                <div className="text-xs font-mono uppercase tracking-wider text-[#FAFAFA]">
                  Drop WhatsApp (.txt) or Telegram (.json) Export
                </div>
                <p className="text-xs text-[#52525B] mt-2 max-w-md font-mono">
                  Supports [DD/MM/YY, HH:MM] Name: Message, DD/MM/YYYY, HH:MM - Name: Message, and
                  Telegram Desktop result.json exports. 100% parsed in local memory.
                </p>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    loadSampleWhatsApp();
                  }}
                  className="mt-4 px-3 py-1.5 text-xs font-mono border border-[#27272A] bg-[#18181B] hover:border-[#52525B] text-[#FAFAFA] cursor-pointer"
                >
                  Load Realistic Sample WhatsApp Audit (.txt)
                </button>
              </div>

              {vault.length > 0 && (
                <div className="border border-[#27272A] bg-[#111114]">
                  <div className="px-3 py-2 border-b border-[#27272A] flex items-center justify-between text-[11px] font-mono text-[#A1A1AA]">
                    <span className="flex items-center gap-1.5">
                      <History className="w-3.5 h-3.5" />
                      LOCAL CASE VAULT ({vault.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setVault([]);
                        saveVault([]);
                      }}
                      className="text-[10px] text-[#52525B] hover:text-[#EF4444] cursor-pointer"
                    >
                      CLEAR VAULT
                    </button>
                  </div>
                  <div className="divide-y divide-[#27272A] max-h-[160px] overflow-y-auto">
                    {vault.map((v) => (
                      <div
                        key={v.id}
                        className="px-3 py-2 flex items-center justify-between text-xs font-mono hover:bg-[#18181B]"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setFileName(v.fileName);
                            setFormatLabel(v.formatLabel);
                            setRawMessages(v.messages);
                            setMeParticipant(v.meParticipant);
                          }}
                          className="text-left flex-1 truncate text-[#FAFAFA] cursor-pointer"
                        >
                          {v.fileName} <span className="text-[#52525B]">({v.messages.length} msgs · {v.formatLabel})</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const next = vault.filter((item) => item.id !== v.id);
                            setVault(next);
                            saveVault(next);
                          }}
                          className="text-[#52525B] hover:text-[#EF4444] ml-2 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col flex-1 min-h-0">
              <div className="flex items-center justify-between pb-2.5 mb-2.5 border-b border-[#27272A] text-[11px] font-mono text-[#A1A1AA]">
                <span>
                  FILE: <span className="text-[#FAFAFA]">{fileName}</span> ({formatLabel})
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setFlaggedOnly((f) => !f)}
                    className={`px-2 py-0.5 text-[10px] border cursor-pointer ${
                      flaggedOnly
                        ? 'border-[#EF4444]/50 bg-[#EF4444]/10 text-[#EF4444]'
                        : 'border-[#27272A] bg-[#111114] text-[#A1A1AA]'
                    }`}
                  >
                    {flaggedOnly ? 'FLAGGED ONLY' : 'ALL MESSAGES'}
                  </button>
                  <span>{rawMessages.length} PARSED</span>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto space-y-2 pr-1">
                {normalizedMessages.slice(0, 300).map((msg, idx) => {
                  const raw = rawMessages[idx];
                  const isOther = msg.sender === 'other';
                  const msgEvs = evidenceByMsg.get(idx) || [];
                  if (flaggedOnly && msgEvs.length === 0) return null;
                  return (
                    <div
                      key={msg.id}
                      className={`p-2.5 border text-xs ${
                        msgEvs.some((e) => e.severity === 'HIGH')
                          ? 'bg-[#111114] border-[#EF4444]/50'
                          : msgEvs.length > 0
                          ? 'bg-[#111114] border-[#F59E0B]/50'
                          : isOther
                          ? 'bg-[#111114] border-[#27272A]'
                          : 'bg-[#18181B] border-[#3F3F46]'
                      }`}
                    >
                      <div className="flex items-center justify-between font-mono text-[10px] text-[#52525B] mb-1">
                        <span>
                          #{idx + 1} ·{' '}
                          <span className={isOther ? 'text-[#A1A1AA]' : 'text-[#FAFAFA]'}>
                            {raw.rawSender} ({isOther ? 'OTHER' : 'ME'})
                          </span>
                        </span>
                        <span>{new Date(msg.timestamp).toISOString().slice(0, 19).replace('T', ' ')}</span>
                      </div>
                      <div className="text-[#FAFAFA] whitespace-pre-wrap break-words">{msg.text}</div>
                      {msgEvs.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1.5">
                          {msgEvs.map((ev) => (
                            <span
                              key={ev.id}
                              className={`px-1.5 py-0.5 text-[9px] font-mono border ${
                                ev.severity === 'HIGH'
                                  ? 'border-[#EF4444]/50 bg-[#EF4444]/10 text-[#EF4444]'
                                  : 'border-[#F59E0B]/50 bg-[#F59E0B]/10 text-[#F59E0B]'
                              }`}
                            >
                              [{ev.category}]
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
                {normalizedMessages.length > 300 && (
                  <div className="p-2 text-center text-[11px] font-mono text-[#52525B] border border-[#27272A]">
                    Showing first 300 of {normalizedMessages.length} messages (all{' '}
                    {normalizedMessages.length} analyzed in telemetry).
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 min-h-0">
          <TelemetryPanel analysis={analysis} onSgdUpdate={() => setSgdVersion((v) => v + 1)} />
        </div>
      </div>
    </div>
  );
}
