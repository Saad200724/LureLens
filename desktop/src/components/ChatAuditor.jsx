import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Upload, Download, FileText, Trash2, History, Globe, UserPlus } from 'lucide-react';
import { analyzeConversation } from '@core/engine.js';
import { parseChatInput } from '../utils/chatParsers.js';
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

export default function ChatAuditor({ onPersonIngest }) {
  const [fileName, setFileName] = useState(null);
  const [formatLabel, setFormatLabel] = useState(null);
  const [rawMessages, setRawMessages] = useState([]);
  const [meParticipant, setMeParticipant] = useState('');
  const [error, setError] = useState(null);
  const [savedNotice, setSavedNotice] = useState(false);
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
    setSavedNotice(false);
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

  const pasteChatFromClipboard = async () => {
    setError(null);
    setSavedNotice(false);
    try {
      const text = await navigator.clipboard.readText();
      if (!text || !text.trim()) {
        setError('Clipboard is empty. Copy any chat transcript or click "COPY FOR DESKTOP" in the extension first.');
        return;
      }
      const ext = text.trim().startsWith('{') || text.trim().startsWith('[') ? 'json' : 'txt';
      const file = new File([text], `pasted_chat.${ext}`, { type: 'text/plain' });
      processFile(file);
    } catch {
      setError('Clipboard read blocked by browser. Drop a .txt / .json / .csv export or use Peoples -> "+ Paste / Import Chat".');
    }
  };

  const processFile = async (file) => {
    if (!file) return;
    setError(null);
    setSavedNotice(false);

    try {
      const content = await file.text();
      const parsedResult = parseChatInput(content, file.name);
      const parsed = parsedResult.messages;
      const detectedFormat = parsedResult.formatLabel;

      if (parsed.length === 0) {
        setError('No valid messages found. Verify WhatsApp .txt, Viber .csv, Telegram/Meta .json, or transcript format.');
        return;
      }

      const uniqueSenders = parsedResult.participants;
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

  const handleSaveToPeoples = () => {
    if (!onPersonIngest || normalizedMessages.length === 0) return;
    const otherContact =
      participants.find((p) => p !== meParticipant) || fileName || 'Audited Contact';
    const platformHint = formatLabel?.includes('Viber')
      ? 'Viber'
      : formatLabel?.includes('Telegram')
      ? 'Telegram'
      : formatLabel?.includes('Meta')
      ? 'Messenger'
      : formatLabel?.includes('WhatsApp')
      ? 'WhatsApp'
      : 'Local';
    onPersonIngest({
      contact: otherContact,
      platform: platformHint,
      messages: normalizedMessages,
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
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
      <div className="min-h-12 px-4 py-2 border-b border-[#27272A] bg-[#111114] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-3 py-1.5 text-xs font-medium border border-[#27272A] bg-[#09090B] hover:border-[#52525B] text-[#FAFAFA] flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-[#A1A1AA]" />
            Load Chat (.txt / .json / .csv)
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
            onClick={pasteChatFromClipboard}
            className="px-2.5 py-1.5 text-[11px] font-mono border border-[#27272A] bg-[#18181B] hover:border-[#52525B] text-[#A1A1AA] hover:text-[#FAFAFA] cursor-pointer"
          >
            Paste Chat / JSON
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,.json,.csv"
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

        <div className="flex items-center gap-2">
          {onPersonIngest && rawMessages.length > 0 && (
            <button
              type="button"
              onClick={handleSaveToPeoples}
              className="px-2.5 py-1.5 text-xs font-mono border border-[#10B981]/40 bg-[#10B981]/10 text-[#10B981] hover:bg-[#10B981]/20 flex items-center gap-1.5 cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              {savedNotice ? 'Saved to Peoples' : 'Save to Peoples'}
            </button>
          )}
          <button
            type="button"
            disabled={rawMessages.length === 0}
            onClick={handleExportReport}
            className="px-3 py-1.5 text-xs font-mono border border-[#27272A] bg-[#18181B] text-[#FAFAFA] hover:border-[#52525B] disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export JSON
          </button>
        </div>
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
                  Drop WhatsApp (.txt), Viber (.csv), or Messenger / IG / Telegram (.json)
                </div>
                <p className="text-xs text-[#52525B] mt-2 max-w-md font-mono">
                  Supports WhatsApp TXT, Meta Messenger/Instagram JSON (Mojibake decoded), Telegram
                  JSON, Viber CSV exports, and pasted transcripts. 100% parsed in local memory.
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
                          {v.fileName}{' '}
                          <span className="text-[#52525B]">
                            ({v.messages.length} msgs · {v.formatLabel})
                          </span>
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
