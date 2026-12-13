import React, { useMemo, useState } from 'react';
import { Users, Trash2, Search } from 'lucide-react';
import { analyzeConversation } from '@core/engine.js';
import TelemetryPanel from './TelemetryPanel.jsx';

const PLATFORMS = ['All', 'Messenger', 'WhatsApp', 'Instagram', 'Telegram', 'Viber', 'WeChat', 'Discord'];

export default function Peoples({ peoples, selectedKey, onSelectKey, onDeletePerson, onClearAll }) {
  const [search, setSearch] = useState('');
  const [platformFilter, setPlatformFilter] = useState('All');
  const [sgdVersion, setSgdVersion] = useState(0);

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

  return (
    <div className="flex flex-col h-full">
      {/* Top Bar */}
      <div className="min-h-12 px-4 py-2 border-b border-[#27272A] bg-[#111114] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5">
          <Users className="w-4 h-4 text-[#FAFAFA]" />
          <span className="text-xs font-mono font-semibold text-[#FAFAFA]">
            PEOPLES // LOCAL WATCHLIST ({peoples.length}/100)
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {PLATFORMS.map((plat) => (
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
              {plat}
            </button>
          ))}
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
            <div className="flex-1 border border-dashed border-[#27272A] flex flex-col items-center justify-center text-center p-8">
              <Users className="w-7 h-7 text-[#52525B] mb-2" />
              <div className="text-xs font-mono text-[#FAFAFA]">NO MONITORED PEOPLE YET</div>
              <p className="text-xs font-mono text-[#52525B] mt-1 max-w-md">
                Open WhatsApp, Messenger, Instagram, Telegram, or Discord in Chrome (with Extension)
                or pull via USB Mobile Bridge. Up to 100 contacts are saved locally, sorted by threat.
              </p>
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
