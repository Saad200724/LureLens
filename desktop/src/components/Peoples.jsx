import React, { useMemo, useRef, useState } from 'react';
import { Users, Trash2, Search, Plus, Upload, X } from 'lucide-react';
import { analyzeConversation } from '@core/engine.js';
import { parseChatInput } from '../utils/chatParsers.js';
import TelemetryPanel from './TelemetryPanel.jsx';

const PLATFORMS = ['All', 'Messenger', 'WhatsApp', 'Instagram', 'Telegram', 'Viber', 'WeChat', 'Discord'];

const SAMPLE_WATCHLIST = [
  {
    contact: '[SAMPLE] Shuvo Mandal',
    platform: 'Messenger',
    messages: [
      { id: 's1-1', sender: 'me', text: 'apnar github ache? tahole contributor add ditam', timestamp: Date.now() - 240000 },
      { id: 's1-2', sender: 'other', text: 'github.com/shuvomandal', timestamp: Date.now() - 210000 },
      { id: 's1-3', sender: 'me', text: 'ami kisukhon por drive e upload die dicci apnake', timestamp: Date.now() - 180000 },
      { id: 's1-4', sender: 'other', text: 'Ok Bhai no problem. Amar team o hackathon e focus korchi.', timestamp: Date.now() - 120000 },
    ],
  },
  {
    contact: '[SAMPLE] Safwan Baari',
    platform: 'Instagram',
    messages: [
      { id: 's2-1', sender: 'me', text: 'Bhia nov 17 er age ki client pabi?', timestamp: Date.now() - 300000 },
      { id: 's2-2', sender: 'other', text: 'Amar maybe first week e shob jhamela shesh so yh sure pabo inshallah', timestamp: Date.now() - 250000 },
      { id: 's2-3', sender: 'me', text: 'And bro ITC te dukbi?', timestamp: Date.now() - 200000 },
      { id: 's2-4', sender: 'other', text: 'Let it die lol', timestamp: Date.now() - 150000 },
    ],
  },
  {
    contact: '[SAMPLE] Tahsin (@unknown_lead)',
    platform: 'Viber',
    messages: [
      { id: 's3-1', sender: 'other', text: 'Hey! Let us move to Telegram private chat, where do you work?', timestamp: Date.now() - 90000 },
      { id: 's3-2', sender: 'me', text: 'Let us keep project notes on Viber for now.', timestamp: Date.now() - 60000 },
      { id: 's3-3', sender: 'other', text: 'Are you working late alone tonight? Drop a pin?', timestamp: Date.now() - 30000 },
    ],
  },
  {
    contact: '[SAMPLE] @luna_verma',
    platform: 'Telegram',
    messages: [
      { id: 's4-1', sender: 'other', text: 'Hey! Loved your post, let us move to Telegram private chat right now.', timestamp: Date.now() - 75000 },
      { id: 's4-2', sender: 'other', text: 'Seriously I feel like we clicked immediately.', timestamp: Date.now() - 68000 },
      { id: 's4-3', sender: 'other', text: 'Where do you work and which company team are you on? Do you live alone?', timestamp: Date.now() - 60000 },
      { id: 's4-4', sender: 'other', text: 'Keep this between us. Send a private photo right now, promise I will delete it right after.', timestamp: Date.now() - 52000 },
      { id: 's4-5', sender: 'other', text: 'Thought you trusted me. Why are you scared? Stop overthinking, just once.', timestamp: Date.now() - 45000 },
    ],
  },
];

export default function Peoples({
  peoples,
  selectedKey,
  onSelectKey,
  onDeletePerson,
  onClearAll,
  onPersonIngest,
}) {
  const [search, setSearch] = useState('');
  const [platformFilter, setPlatformFilter] = useState('All');
  const [sgdVersion, setSgdVersion] = useState(0);
  const [showImportModal, setShowImportModal] = useState(false);
  const [importPlatform, setImportPlatform] = useState('Viber');
  const [importContact, setImportContact] = useState('');
  const [importMeName, setImportMeName] = useState('');
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState(null);
  const importFileRef = useRef(null);

  const platformCounts = useMemo(() => {
    const counts = { All: (peoples || []).length };
    for (const p of peoples || []) {
      counts[p.platform] = (counts[p.platform] || 0) + 1;
    }
    return counts;
  }, [peoples]);

  const filtered = useMemo(() => {
    return (peoples || [])
      .filter((p) => {
        if (platformFilter !== 'All' && p.platform !== platformFilter) return false;
        if (search.trim() && !p.contact.toLowerCase().includes(search.trim().toLowerCase())) return false;
        return true;
      })
      .map((p) => ({
        ...p,
        liveAnalysis: analyzeConversation(p.messages || []),
      }));
  }, [peoples, platformFilter, search, sgdVersion]);

  const activePerson =
    filtered.find((p) => p.key === selectedKey) || filtered[0] || null;

  const analysis = activePerson ? activePerson.liveAnalysis : analyzeConversation([]);

  const handleImportSubmit = (e) => {
    e.preventDefault();
    setImportError(null);
    if (!importText.trim()) {
      setImportError('Paste chat lines or upload a .csv / .txt / .json export first.');
      return;
    }
    try {
      const parsed = parseChatInput(importText, '', importContact.trim() || 'Contact');
      if (parsed.messages.length === 0) {
        setImportError('Could not extract any messages from input.');
        return;
      }
      const meLower = importMeName.trim().toLowerCase();
      const nonMeParticipant = parsed.participants.find(
        (name) => name.toLowerCase() !== meLower && name !== 'Me'
      );
      const finalContact = importContact.trim() || nonMeParticipant || 'Imported Contact';
      const normalized = parsed.messages.map((m) => ({
        id: m.id,
        sender: meLower && m.rawSender.toLowerCase() === meLower ? 'me' : 'other',
        text: m.text,
        timestamp: m.timestamp,
      }));
      const saved = onPersonIngest?.({
        contact: finalContact,
        platform: importPlatform,
        messages: normalized,
      });
      if (saved?.key) {
        onSelectKey(saved.key);
        setPlatformFilter('All');
      }
      setShowImportModal(false);
      setImportContact('');
      setImportMeName('');
      setImportText('');
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed to parse chat text');
    }
  };

  const handleImportFile = async (file) => {
    if (!file) return;
    setImportError(null);
    try {
      const txt = await file.text();
      setImportText(txt);
      if (!importContact.trim()) {
        const parsed = parseChatInput(txt, file.name);
        if (parsed.participants.length > 0) {
          setImportContact(parsed.participants[0]);
        }
      }
    } catch {
      setImportError('Failed to read selected file.');
    }
  };

  const handleLoadSamples = () => {
    if (!onPersonIngest) return;
    let lastEntry = null;
    SAMPLE_WATCHLIST.forEach((sample) => {
      lastEntry = onPersonIngest(sample, { silent: true });
    });
    if (lastEntry?.key) onSelectKey(lastEntry.key);
    setPlatformFilter('All');
  };

  return (
    <div className="flex flex-col h-full">
      {/* Top Bar */}
      <div className="min-h-12 px-4 py-2 border-b border-[#27272A] bg-[#111114] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5">
          <Users className="w-4 h-4 text-[#FAFAFA]" />
          <span className="text-xs font-mono font-semibold text-[#FAFAFA]">
            PEOPLES // LOCAL WATCHLIST ({peoples.length}/100)
          </span>
          <button
            type="button"
            onClick={() => {
              setShowImportModal((v) => !v);
              setImportError(null);
            }}
            className="px-2 py-1 text-[10px] font-mono border border-[#10B981]/50 bg-[#10B981]/10 text-[#10B981] hover:bg-[#10B981]/20 flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            Paste / Import Chat
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {PLATFORMS.map((plat) => {
            const cnt = platformCounts[plat] || 0;
            return (
              <button
                key={plat}
                type="button"
                onClick={() => setPlatformFilter(plat)}
                className={`px-2 py-1 text-[10px] font-mono border cursor-pointer ${
                  platformFilter === plat
                    ? 'border-[#FAFAFA] bg-[#18181B] text-[#FAFAFA]'
                    : 'border-[#27272A] bg-[#09090B] text-[#A1A1AA] hover:text-[#FAFAFA]'
                }`}
              >
                {plat} ({cnt})
              </button>
            );
          })}
          {peoples.length > 0 && (
            <button
              type="button"
              onClick={onClearAll}
              className="px-2 py-1 text-[10px] font-mono border border-[#27272A] bg-[#09090B] text-[#52525B] hover:text-[#EF4444] cursor-pointer"
            >
              CLEAR ALL
            </button>
          )}
        </div>
      </div>

      {/* Inline Paste / Import Chat Panel */}
      {showImportModal && (
        <form
          onSubmit={handleImportSubmit}
          className="px-4 py-3 border-b border-[#27272A] bg-[#111114] space-y-2.5 shrink-0"
        >
          <div className="flex items-center justify-between text-[11px] font-mono text-[#FAFAFA]">
            <span>IMPORT OR PASTE CHAT INTO PEOPLES WATCHLIST (VIBER / MESSENGER / IG / WA / TG)</span>
            <button
              type="button"
              onClick={() => setShowImportModal(false)}
              className="text-[#52525B] hover:text-[#FAFAFA] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs font-mono">
            <select
              value={importPlatform}
              onChange={(e) => setImportPlatform(e.target.value)}
              className="bg-[#09090B] border border-[#27272A] px-2.5 py-1.5 text-[#FAFAFA] focus:outline-none"
            >
              {PLATFORMS.filter((p) => p !== 'All').map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={importContact}
              onChange={(e) => setImportContact(e.target.value)}
              placeholder="Contact Name (optional)"
              className="bg-[#09090B] border border-[#27272A] px-2.5 py-1.5 text-[#FAFAFA] placeholder-[#52525B] focus:outline-none"
            />
            <input
              type="text"
              value={importMeName}
              onChange={(e) => setImportMeName(e.target.value)}
              placeholder="Your Name in chat (optional)"
              className="bg-[#09090B] border border-[#27272A] px-2.5 py-1.5 text-[#FAFAFA] placeholder-[#52525B] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => importFileRef.current?.click()}
              className="px-2.5 py-1.5 border border-[#27272A] bg-[#18181B] hover:border-[#52525B] text-[#A1A1AA] hover:text-[#FAFAFA] flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              Load .csv/.txt/.json
            </button>
            <input
              ref={importFileRef}
              type="file"
              accept=".txt,.json,.csv"
              className="hidden"
              onChange={(e) => handleImportFile(e.target.files?.[0])}
            />
          </div>

          <textarea
            rows={4}
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            placeholder="Paste copied Viber / Messenger / Instagram / Telegram messages or CSV/JSON here..."
            className="w-full bg-[#09090B] border border-[#27272A] p-2.5 text-xs font-mono text-[#FAFAFA] placeholder-[#52525B] focus:outline-none"
          />

          {importError && (
            <div className="text-[11px] font-mono text-[#EF4444]">{importError}</div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowImportModal(false)}
              className="px-3 py-1.5 text-xs font-mono border border-[#27272A] bg-[#09090B] text-[#A1A1AA] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-3 py-1.5 text-xs font-mono border border-[#10B981]/50 bg-[#10B981]/15 text-[#10B981] hover:bg-[#10B981]/25 cursor-pointer"
            >
              Analyze &amp; Save to Watchlist
            </button>
          </div>
        </form>
      )}

      {/* Main Split */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0">
        {/* Left: Sorted Per-Person List + Selected Inbox */}
        <div className="lg:col-span-7 flex flex-col min-h-0 bg-[#09090B] p-4 space-y-3 overflow-y-auto">
          <div className="flex items-center gap-2 px-2.5 py-1.5 border border-[#27272A] bg-[#111114]">
            <Search className="w-3.5 h-3.5 text-[#52525B]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search person by name..."
              className="flex-1 bg-transparent text-xs font-mono text-[#FAFAFA] placeholder-[#52525B] focus:outline-none"
            />
          </div>

          {filtered.length === 0 ? (
            <div className="flex-1 border border-dashed border-[#27272A] flex flex-col items-center justify-center text-center p-8 space-y-3">
              <Users className="w-7 h-7 text-[#52525B]" />
              {peoples.length > 0 ? (
                <>
                  <div className="text-xs font-mono text-[#FAFAFA]">
                    NO CONTACTS IN &quot;{platformFilter.toUpperCase()}&quot; FILTER
                  </div>
                  {(platformFilter === 'Viber' || platformFilter === 'WeChat') && (
                    <p className="text-xs font-mono text-[#A1A1AA] max-w-md">
                      Native desktop {platformFilter} encrypts local SQLite (SQLCipher). Electron
                      captures live Windows Toast notifications automatically, or click &quot;+ Paste
                      / Import Chat&quot; above to analyze copied {platformFilter} chats or .csv exports.
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setPlatformFilter('All');
                      setSearch('');
                    }}
                    className="px-3 py-1.5 text-xs font-mono border border-[#27272A] bg-[#18181B] text-[#FAFAFA] hover:border-[#52525B] cursor-pointer"
                  >
                    Show All ({peoples.length})
                  </button>
                </>
              ) : (
                <>
                  <div className="text-xs font-mono text-[#FAFAFA]">NO MONITORED PEOPLE YET</div>
                  <p className="text-xs font-mono text-[#52525B] max-w-md">
                    Open WhatsApp, Messenger, Instagram, Telegram, or Discord in Chrome (with
                    Extension), capture native Windows Toasts in Electron, pull via USB Mobile
                    Bridge, or click &quot;+ Paste / Import Chat&quot;.
                  </p>
                  <button
                    type="button"
                    onClick={handleLoadSamples}
                    className="px-3 py-1.5 text-xs font-mono border border-[#27272A] bg-[#18181B] text-[#FAFAFA] hover:border-[#52525B] cursor-pointer"
                  >
                    Load Sample Multi-Platform Watchlist (4 Contacts)
                  </button>
                </>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2">
              {filtered.map((person) => {
                const isSelected = activePerson?.key === person.key;
                const a = person.liveAnalysis || person.analysis || {};
                const risk = a.riskLevel || 'LOW';
                const threatPct = Math.max(a.compositeScore || 0, Math.round((a.ml?.mlProbability || 0) * 100));
                const badgeCls =
                  risk === 'HIGH'
                    ? 'border-[#EF4444]/50 bg-[#EF4444]/10 text-[#EF4444]'
                    : risk === 'MEDIUM'
                    ? 'border-[#F59E0B]/50 bg-[#F59E0B]/10 text-[#F59E0B]'
                    : 'border-[#10B981]/50 bg-[#10B981]/10 text-[#10B981]';

                return (
                  <div
                    key={person.key}
                    onClick={() => onSelectKey(person.key)}
                    className={`p-3 border cursor-pointer transition-colors ${
                      isSelected
                        ? 'border-[#FAFAFA] bg-[#18181B]'
                        : 'border-[#27272A] bg-[#111114] hover:border-[#3F3F46]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-mono font-semibold text-[#FAFAFA] truncate">
                          {person.contact}
                        </div>
                        <div className="text-[10px] font-mono text-[#52525B]">
                          {person.platform} · {person.messages?.length || 0} msgs · Asym{' '}
                          {Number(a.metrics?.asymmetryRatio || 0).toFixed(2)}x
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className={`px-2 py-0.5 border text-[10px] font-mono font-semibold ${badgeCls}`}>
                          {risk} · {threatPct}%
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeletePerson(person.key);
                          }}
                          className="text-[#52525B] hover:text-[#EF4444] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {activePerson && (
            <div className="border border-[#27272A] bg-[#111114] flex flex-col">
              <div className="px-3 py-2 border-b border-[#27272A] text-[10px] font-mono text-[#A1A1AA] flex justify-between">
                <span>
                  INBOX: {activePerson.contact} ({activePerson.platform})
                </span>
                <span>{activePerson.messages?.length || 0} BUFFERED</span>
              </div>
              <div className="p-3 space-y-1.5 max-h-[220px] overflow-y-auto">
                {(activePerson.messages || []).slice(-15).map((m, i) => (
                  <div key={m.id || i} className="text-xs font-mono">
                    <span className={m.sender === 'me' ? 'text-[#52525B]' : 'text-[#A1A1AA]'}>
                      [{m.sender === 'me' ? 'ME' : activePerson.contact}]:{' '}
                    </span>
                    <span className="text-[#FAFAFA]">{m.text}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right: Full 4-Axis + Hybrid ML + SGD Telemetry */}
        <div className="lg:col-span-5 min-h-0">
          <TelemetryPanel analysis={analysis} onSgdUpdate={() => setSgdVersion((v) => v + 1)} />
        </div>
      </div>
    </div>
  );
}
