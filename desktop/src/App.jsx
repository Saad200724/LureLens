import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Activity, FileSearch, Image as ImageIcon, Usb, Users, ShieldAlert } from 'lucide-react';
import LiveSimulator from './components/LiveSimulator.jsx';
import ChatAuditor from './components/ChatAuditor.jsx';
import MediaForensics from './components/MediaForensics.jsx';
import UsbBridge from './components/UsbBridge.jsx';
import Peoples from './components/Peoples.jsx';
import {
  loadPeoples,
  upsertPerson,
  removePerson,
  clearAllPeoples,
  playForensicAlertChime,
} from './utils/peoplesStore.js';

const NAV_ITEMS = [
  { id: 'auditor', label: 'Chat Export Auditor', icon: FileSearch },
  { id: 'media', label: 'Media Forensics', icon: ImageIcon },
  { id: 'usb', label: 'USB Mobile Bridge', icon: Usb },
  { id: 'simulator', label: 'Validation Lab', icon: Activity },
  { id: 'peoples', label: 'Peoples', icon: Users },
];

export default function App() {
  const [activeTab, setActiveTab] = useState('auditor');
  const [pulledMediaFile, setPulledMediaFile] = useState(null);
  const [peoples, setPeoples] = useState(() => loadPeoples());
  const [selectedPersonKey, setSelectedPersonKey] = useState('');
  const [alertModal, setAlertModal] = useState(null);
  const [extConnected, setExtConnected] = useState(false);
  const snoozedUntilRef = useRef(new Map());
  const lastExtUpdatedRef = useRef(new Map());

  const handlePersonIngest = useCallback(({ contact, platform, messages }, { silent = false } = {}) => {
    const { list, entry } = upsertPerson({ contact, platform, messages });
    setPeoples(list);

    if (silent) return entry;

    const a = entry.analysis;
    const threatPct = Math.max(a.compositeScore || 0, Math.round((a.ml?.mlProbability || 0) * 100));
    const snoozedUntil = snoozedUntilRef.current.get(entry.key) || 0;

    if (threatPct >= 80 && Date.now() > snoozedUntil) {
      playForensicAlertChime();
      setAlertModal({
        key: entry.key,
        contact: entry.contact,
        platform: entry.platform,
        threatPct,
        stage: a.stage,
        activeDimensions: a.activeDimensions,
      });
    }
    return entry;
  }, []);

  useEffect(() => {
    const extApi = typeof window !== 'undefined' ? window.lurelensExt : null;

    const syncList = (threads) => {
      if (!Array.isArray(threads)) return;
      threads.forEach((t) => {
        if (!t || !t.key) return;
        const ts = Number(t.updatedAt) || 0;
        const prevTs = lastExtUpdatedRef.current.get(t.key) || 0;
        if (ts > prevTs) {
          lastExtUpdatedRef.current.set(t.key, ts || Date.now());
          handlePersonIngest({
            contact: t.contact || t.host,
            platform: t.host,
            messages: t.messages || [],
          });
        }
      });
    };

    const handleBridgeMessage = (event) => {
      if (event.source !== window || !event.data || typeof event.data !== 'object') return;
      if (event.data.source === 'LURELENS_WORKBENCH_SYNC') {
        setExtConnected(true);
        syncList(event.data.threads || []);
      }
    };

    window.addEventListener('message', handleBridgeMessage);
    window.postMessage({ source: 'LURELENS_WORKBENCH_PING' }, window.location.origin);

    let timer = null;
    let unsub = null;

    if (extApi) {
      setExtConnected(true);
      extApi.getThreads().then(syncList);
      timer = setInterval(() => {
        extApi.getThreads().then(syncList);
      }, 2500);
      unsub = extApi.onThreadsUpdated(syncList);
    } else if (
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1'
    ) {
      const pollLoopback = () => {
        fetch('http://127.0.0.1:47291/threads')
          .then((r) => (r.ok ? r.json() : null))
          .then((list) => {
            if (Array.isArray(list)) {
              setExtConnected(true);
              syncList(list);
            }
          })
          .catch(() => {
            // Loopback offline
          });
      };
      pollLoopback();
      timer = setInterval(pollLoopback, 3000);
    }

    return () => {
      window.removeEventListener('message', handleBridgeMessage);
      if (timer) clearInterval(timer);
      unsub?.();
    };
  }, [handlePersonIngest]);

  const handleOpenInMediaForensics = (file) => {
    setPulledMediaFile(file);
    setActiveTab('media');
  };

  const highRiskCount = peoples.filter((p) => p.analysis?.riskLevel === 'HIGH').length;

  return (
    <div className="flex h-screen w-screen bg-[#09090B] text-[#FAFAFA] overflow-hidden">
      {/* Fixed 200px Left Sidebar */}
      <aside className="w-[200px] shrink-0 bg-[#111114] border-r border-[#27272A] flex flex-col justify-between">
        <div>
          {/* Brand Header */}
          <div className="px-3.5 py-4 border-b border-[#27272A]">
            <div className="flex items-center gap-2.5">
              <img
                src="./logo.jpg"
                alt="LureLens"
                className="w-6 h-6 object-cover border border-[#27272A]"
              />
              <span className="text-xs font-mono font-semibold tracking-tight text-[#FAFAFA]">
                LureLens v1.0
              </span>
            </div>
            <div className="text-[10px] font-mono text-[#52525B] mt-1.5">
              // LOCAL-ONLY WORKBENCH
            </div>
          </div>

          {/* Navigation */}
          <nav className="p-2 space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 text-xs font-medium border transition-colors cursor-pointer text-left ${
                    isActive
                      ? 'bg-[#18181B] border-[#27272A] text-[#FAFAFA]'
                      : 'border-transparent text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-[#18181B]/50'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.id === 'peoples' && peoples.length > 0 && (
                    <span
                      className={`px-1.5 py-0.5 text-[9px] font-mono border shrink-0 ${
                        highRiskCount > 0
                          ? 'border-[#EF4444]/60 bg-[#EF4444]/15 text-[#EF4444]'
                          : 'border-[#27272A] bg-[#09090B] text-[#A1A1AA]'
                      }`}
                    >
                      {peoples.length}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Local-Only Status Badge */}
        <div className="p-3 border-t border-[#27272A] space-y-2">
          <div className="px-2.5 py-2 border border-[#10B981]/30 bg-[#10B981]/10 flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] shrink-0" />
            <span className="text-[10px] font-mono font-semibold text-[#10B981] tracking-tight">
              0 KB SENT TO CLOUD
            </span>
          </div>
          <div className="text-[10px] font-mono text-[#52525B] leading-snug">
            AIR-GAPPED ENGINE
            <br />
            NO TELEMETRY · NO LLM
            {(extConnected || Boolean(window.lurelensExt)) && (
              <>
                <br />
                <span className="text-[#10B981]">CHROME / IPC SYNC: LIVE</span>
              </>
            )}
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 min-h-0 flex flex-col">
        {activeTab === 'simulator' && <LiveSimulator />}
        {activeTab === 'auditor' && <ChatAuditor onPersonIngest={handlePersonIngest} />}
        {activeTab === 'media' && <MediaForensics externalFile={pulledMediaFile} />}
        {activeTab === 'usb' && (
          <UsbBridge
            onOpenInMediaForensics={handleOpenInMediaForensics}
            onPersonIngest={handlePersonIngest}
          />
        )}
        {activeTab === 'peoples' && (
          <Peoples
            peoples={peoples}
            selectedKey={selectedPersonKey}
            onSelectKey={setSelectedPersonKey}
            onPersonIngest={handlePersonIngest}
            onDeletePerson={(k) => {
              const target = peoples.find((p) => p.key === k);
              if (target) {
                window.lurelensExt?.removeThread(target.contact);
                window.postMessage(
                  { source: 'LURELENS_WORKBENCH_REMOVE', contact: target.contact, key: k },
                  window.location.origin
                );
              }
              setPeoples(removePerson(k));
            }}
            onClearAll={() => {
              window.lurelensExt?.clearThreads();
              window.postMessage({ source: 'LURELENS_WORKBENCH_CLEAR' }, window.location.origin);
              lastExtUpdatedRef.current.clear();
              setPeoples(clearAllPeoples());
            }}
          />
        )}
      </main>

      {/* >= 80% Threat Alert Modal */}
      {alertModal && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="w-full max-w-md border border-[#EF4444] bg-[#111114] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[#EF4444] font-mono text-xs font-bold">
                <ShieldAlert className="w-4 h-4" />
                HIGH MANIPULATION ALERT ({alertModal.threatPct}%)
              </div>
              <span className="text-[10px] font-mono text-[#A1A1AA]">{alertModal.platform}</span>
            </div>

            <div className="space-y-1.5">
              <div className="text-sm font-semibold text-[#FAFAFA]">
                {alertModal.contact} crossed {alertModal.activeDimensions}/4 risk axes
              </div>
              <p className="text-xs text-[#A1A1AA] leading-relaxed">
                Stage: <span className="text-[#FAFAFA]">{alertModal.stage}</span>. Do not move
                off-platform, share private photos, or disclose personal/workplace details.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setSelectedPersonKey(alertModal.key);
                  setActiveTab('peoples');
                  setAlertModal(null);
                }}
                className="px-3 py-2 text-xs font-mono border border-[#EF4444]/60 bg-[#EF4444]/15 text-[#FAFAFA] hover:bg-[#EF4444]/25 cursor-pointer"
              >
                Inspect Evidence
              </button>
              <button
                type="button"
                onClick={() => {
                  snoozedUntilRef.current.set(alertModal.key, Date.now() + 3600_000);
                  setAlertModal(null);
                }}
                className="px-3 py-2 text-xs font-mono border border-[#27272A] bg-[#09090B] text-[#A1A1AA] hover:text-[#FAFAFA] cursor-pointer"
              >
                Pause Alert (1h)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
