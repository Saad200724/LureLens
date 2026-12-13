import React, { useMemo, useState } from 'react';
import { Usb, RefreshCw, Bell, FolderSearch, ArrowRight, AlertCircle } from 'lucide-react';
import { analyzeConversation } from '@core/engine.js';
import TelemetryPanel from './TelemetryPanel.jsx';

const SIMULATED_USB_NOTIFICATIONS = [
  {
    id: 'sim-usb-1',
    contact: 'Unknown (@v_keller)',
    packageName: 'org.telegram.messenger',
    text: 'Hey! Loved your research post, let us move to Telegram private chat.',
    timestamp: Date.now() - 95_000,
  },
  {
    id: 'sim-usb-2',
    contact: 'Unknown (@v_keller)',
    packageName: 'org.telegram.messenger',
    text: 'Where do you work and which company team are you on? Do you live alone?',
    timestamp: Date.now() - 88_000,
  },
  {
    id: 'sim-usb-3',
    contact: 'Unknown (@v_keller)',
    packageName: 'org.telegram.messenger',
    text: 'Keep this between us. Send a private photo right now, promise I will delete it right after.',
    timestamp: Date.now() - 80_000,
  },
  {
    id: 'sim-usb-4',
    contact: 'Unknown (@v_keller)',
    packageName: 'org.telegram.messenger',
    text: 'Thought you trusted me. Why are you scared? Stop overthinking, just once.',
    timestamp: Date.now() - 30_000,
  },
];

export default function UsbBridge({ onOpenInMediaForensics, onPersonIngest }) {
  const adbApi = typeof window !== 'undefined' ? window.lurelensAdb : null;

  const [scanning, setScanning] = useState(false);
  const [adbState, setAdbState] = useState({ adbInstalled: Boolean(adbApi), devices: [] });
  const [selectedSerial, setSelectedSerial] = useState('');
  const [notifications, setNotifications] = useState([]);
  const [selectedContactKey, setSelectedContactKey] = useState('');
  const [mediaFiles, setMediaFiles] = useState([]);
  const [mediaNote, setMediaNote] = useState(null);
  const [error, setError] = useState(null);
  const [isSimulated, setIsSimulated] = useState(false);
  const [pullingPath, setPullingPath] = useState(null);
  const [sgdVersion, setSgdVersion] = useState(0);

  const handleScanDevices = async () => {
    setError(null);
    if (!adbApi) {
      setError('Electron IPC bridge unavailable in browser preview. Launch with "npm run electron" for live USB ADB.');
      return;
    }
    setScanning(true);
    try {
      const res = await adbApi.status();
      setAdbState(res);
      if (res.devices && res.devices.length > 0) {
        setSelectedSerial(res.devices[0].serial);
        setIsSimulated(false);
      } else {
        setSelectedSerial('');
      }
      if (res.error) setError(res.error);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to query ADB');
    } finally {
      setScanning(false);
    }
  };

  const handleDumpNotifications = async () => {
    setError(null);
    if (isSimulated || !selectedSerial || !adbApi) {
      if (!selectedSerial && !isSimulated) {
        setError('No authorized USB device selected. Connect an Android device or enable the Simulated USB Dump test harness.');
        return;
      }
      setNotifications(SIMULATED_USB_NOTIFICATIONS);
      return;
    }

    try {
      const res = await adbApi.pullNotifications(selectedSerial);
      if (!res.ok) {
        setError(res.error || 'Failed to dump notifications');
        return;
      }
      const pulled = res.notifications || [];
      setNotifications((prev) => {
        const merged = [...prev];
        const seen = new Set(prev.map((n) => `${n.packageName}|${n.contact}|${n.text}`));
        for (const item of pulled) {
          const k = `${item.packageName}|${item.contact}|${item.text}`;
          if (!seen.has(k)) {
            seen.add(k);
            merged.push(item);
          }
        }
        return merged;
      });
      if (pulled.length > 0 && !selectedContactKey) {
        setSelectedContactKey(`${pulled[0].contact}::${pulled[0].packageName}`);
      }
      if (pulled.length > 0 && onPersonIngest) {
        const grouped = new Map();
        for (const n of pulled) {
          const k = `${n.contact}::${n.packageName}`;
          if (!grouped.has(k)) grouped.set(k, { contact: n.contact, platform: n.packageName, messages: [] });
          grouped.get(k).messages.push({ id: n.id, sender: 'other', text: n.text, timestamp: n.timestamp });
        }
        grouped.forEach((g) => onPersonIngest(g));
      }
      if (pulled.length === 0) {
        setError('No active messaging notifications currently in status bar.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Notification dump failed');
    }
  };

  const handleListMedia = async () => {
    setError(null);
    setMediaNote(null);
    if (!selectedSerial || !adbApi) {
      setError('Connect a real USB Android device (npm run electron) to browse /sdcard media.');
      return;
    }
    try {
      const res = await adbApi.listMedia(selectedSerial);
      setMediaFiles(res.files || []);
      if (res.note) setMediaNote(res.note);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to list device media');
    }
  };

  const handlePullToEla = async (remoteFile) => {
    if (!selectedSerial || !adbApi) return;
    setPullingPath(remoteFile.path);
    setError(null);
    try {
      const res = await adbApi.pullFile(selectedSerial, remoteFile.path);
      if (!res.ok) {
        setError(res.error || 'Failed to pull file');
        return;
      }
      const binaryStr = atob(res.base64);
      const bytes = new Uint8Array(binaryStr.length);
      for (let i = 0; i < binaryStr.length; i++) {
        bytes[i] = binaryStr.charCodeAt(i);
      }
      const file = new File([bytes], res.fileName, { type: res.mimeType });
      onOpenInMediaForensics?.(file);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to pull file into ELA');
    } finally {
      setPullingPath(null);
    }
  };

  const toggleSimulated = () => {
    const next = !isSimulated;
    setIsSimulated(next);
    setError(null);
    if (next) {
      setNotifications(SIMULATED_USB_NOTIFICATIONS);
      setSelectedContactKey('Unknown (@v_keller)::org.telegram.messenger');
    } else {
      setNotifications([]);
      setSelectedContactKey('');
    }
  };

  // Group notifications per person per app inbox
  const contactInboxes = useMemo(() => {
    const map = new Map();
    for (const n of notifications) {
      const key = `${n.contact}::${n.packageName}`;
      if (!map.has(key)) {
        map.set(key, {
          key,
          contact: n.contact,
          packageName: n.packageName,
          messages: [],
        });
      }
      map.get(key).messages.push({
        id: n.id,
        sender: 'other',
        text: n.text,
        timestamp: n.timestamp,
      });
    }
    return Array.from(map.values()).map((inbox) => ({
      ...inbox,
      analysis: analyzeConversation(inbox.messages),
    }));
  }, [notifications, sgdVersion]);

  const activeInbox =
    contactInboxes.find((c) => c.key === selectedContactKey) || contactInboxes[0] || null;

  const analysis = useMemo(
    () => (activeInbox ? activeInbox.analysis : analyzeConversation([])),
    [activeInbox]
  );

  const activeDevice = adbState.devices.find((d) => d.serial === selectedSerial);

  return (
    <div className="flex flex-col h-full">
      {/* Top Forensic Header */}
      <div className="h-12 px-4 border-b border-[#27272A] bg-[#111114] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3">
          <Usb className="w-4 h-4 text-[#FAFAFA]" />
          <span className="text-xs font-mono font-semibold text-[#FAFAFA]">
            AIR-GAPPED USB BRIDGE // ZERO-NETWORK ADB
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleSimulated}
            className={`px-2.5 py-1.5 text-[11px] font-mono border cursor-pointer ${
              isSimulated
                ? 'border-[#F59E0B]/60 bg-[#F59E0B]/10 text-[#F59E0B]'
                : 'border-[#27272A] bg-[#09090B] text-[#A1A1AA] hover:text-[#FAFAFA]'
            }`}
          >
            [TEST HARNESS: SIMULATED USB DUMP]
          </button>

          <button
            type="button"
            onClick={handleScanDevices}
            disabled={scanning}
            className="px-3 py-1.5 text-xs font-mono border border-[#27272A] bg-[#18181B] hover:border-[#52525B] text-[#FAFAFA] flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
            Scan USB Devices
          </button>
        </div>
      </div>

      {/* Split Layout */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0">
        {/* Left Pane: Device Card, Actions, Notifications & Media */}
        <div className="lg:col-span-7 flex flex-col min-h-0 bg-[#09090B] p-4 space-y-4 overflow-y-auto">
          {!adbApi && !isSimulated && (
            <div className="px-3 py-2 border border-[#27272A] bg-[#111114] text-[11px] font-mono text-[#A1A1AA]">
              WEB BROWSER MODE — Direct USB ADB requires the Electron Desktop app (<span className="text-[#FAFAFA]">npm run electron</span>). Click <span className="text-[#F59E0B]">[TEST HARNESS: SIMULATED USB DUMP]</span> above to inspect the ADB notification triage pipeline.
            </div>
          )}

          {isSimulated && (
            <div className="px-3 py-2 border border-[#F59E0B]/40 bg-[#F59E0B]/10 text-[11px] font-mono text-[#F59E0B]">
              SIMULATED — NO PHYSICAL DEVICE. Displaying deterministic ADB notification triage workflow.
            </div>
          )}

          {error && (
            <div className="p-3 border border-[#EF4444]/40 bg-[#EF4444]/10 text-xs font-mono text-[#EF4444] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Connected Device Card */}
          <div className="border border-[#27272A] bg-[#111114] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono text-[#A1A1AA]">USB DEVICE STATUS</span>
              <span
                className={`text-[10px] font-mono px-2 py-0.5 border ${
                  activeDevice
                    ? 'border-[#10B981]/40 bg-[#10B981]/10 text-[#10B981]'
                    : 'border-[#27272A] bg-[#09090B] text-[#52525B]'
                }`}
              >
                {activeDevice ? `${activeDevice.state.toUpperCase()}` : 'NO DEVICE ATTACHED'}
              </span>
            </div>

            {activeDevice ? (
              <div className="grid grid-cols-3 gap-2 text-xs font-mono">
                <div className="p-2 border border-[#27272A] bg-[#09090B]">
                  <div className="text-[10px] text-[#52525B]">SERIAL</div>
                  <div className="text-[#FAFAFA] truncate">{activeDevice.serial}</div>
                </div>
                <div className="p-2 border border-[#27272A] bg-[#09090B]">
                  <div className="text-[10px] text-[#52525B]">MODEL</div>
                  <div className="text-[#FAFAFA] truncate">{activeDevice.model}</div>
                </div>
                <div className="p-2 border border-[#27272A] bg-[#09090B]">
                  <div className="text-[10px] text-[#52525B]">AUTH</div>
                  <div className="text-[#10B981]">{activeDevice.state}</div>
                </div>
              </div>
            ) : (
              <div className="p-3 border border-dashed border-[#27272A] bg-[#09090B] text-xs font-mono text-[#A1A1AA]">
                Setup: Enable USB Debugging -&gt; Connect via Cable -&gt; Click &quot;Scan USB Devices&quot;.
              </div>
            )}

            {/* Action Buttons */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleDumpNotifications}
                className="px-3 py-2 text-xs font-mono border border-[#27272A] bg-[#18181B] hover:border-[#52525B] text-[#FAFAFA] flex items-center justify-center gap-2 cursor-pointer"
              >
                <Bell className="w-3.5 h-3.5 text-[#A1A1AA]" />
                Dump & Analyze Live Notifications
              </button>

              <button
                type="button"
                onClick={handleListMedia}
                className="px-3 py-2 text-xs font-mono border border-[#27272A] bg-[#18181B] hover:border-[#52525B] text-[#FAFAFA] flex items-center justify-center gap-2 cursor-pointer"
              >
                <FolderSearch className="w-3.5 h-3.5 text-[#A1A1AA]" />
                Browse & Pull Local Media -&gt; ELA
              </button>
            </div>
          </div>

          {/* Per-Person Inbox Threads */}
          <div className="border border-[#27272A] bg-[#111114] flex flex-col">
            <div className="px-4 py-2.5 border-b border-[#27272A] flex items-center justify-between text-[11px] font-mono text-[#A1A1AA]">
              <span>PER-CONTACT INBOXES ({contactInboxes.length} PEOPLE · {notifications.length} MSGS)</span>
              {notifications.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setNotifications([]);
                    setSelectedContactKey('');
                  }}
                  className="text-[10px] text-[#52525B] hover:text-[#EF4444] cursor-pointer"
                >
                  CLEAR
                </button>
              )}
            </div>
            <div className="p-3 space-y-2 max-h-[280px] overflow-y-auto">
              {contactInboxes.length === 0 ? (
                <div className="text-xs font-mono text-[#52525B] p-2">
                  No notifications pulled yet.
                </div>
              ) : (
                contactInboxes.map((inbox) => {
                  const isSelected = activeInbox?.key === inbox.key;
                  const risk = inbox.analysis.riskLevel;
                  const riskBadge =
                    risk === 'HIGH'
                      ? 'border-[#EF4444]/50 bg-[#EF4444]/10 text-[#EF4444]'
                      : risk === 'MEDIUM'
                      ? 'border-[#F59E0B]/50 bg-[#F59E0B]/10 text-[#F59E0B]'
                      : 'border-[#10B981]/50 bg-[#10B981]/10 text-[#10B981]';
                  return (
                    <div
                      key={inbox.key}
                      onClick={() => setSelectedContactKey(inbox.key)}
                      className={`p-2.5 border text-xs space-y-1.5 cursor-pointer transition-colors ${
                        isSelected
                          ? 'border-[#FAFAFA] bg-[#18181B]'
                          : 'border-[#27272A] bg-[#09090B] hover:border-[#3F3F46]'
                      }`}
                    >
                      <div className="flex items-center justify-between font-mono text-[11px]">
                        <span className="text-[#FAFAFA] font-semibold">
                          {inbox.contact}{' '}
                          <span className="text-[#52525B] font-normal">
                            ({inbox.packageName} · {inbox.messages.length} msgs)
                          </span>
                        </span>
                        <span className={`px-1.5 py-0.5 border text-[10px] ${riskBadge}`}>
                          {risk} ({inbox.analysis.activeDimensions}/4)
                        </span>
                      </div>
                      <div className="space-y-1">
                        {inbox.messages.map((m) => (
                          <div key={m.id} className="text-[#A1A1AA] text-[11px] break-words">
                            • {m.text}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Device Media Browser */}
          <div className="border border-[#27272A] bg-[#111114] flex flex-col">
            <div className="px-4 py-2.5 border-b border-[#27272A] flex items-center justify-between text-[11px] font-mono text-[#A1A1AA]">
              <span>DEVICE MEDIA &amp; EXPORTS (/sdcard/Download, WhatsApp)</span>
              <span>{mediaFiles.length} FILES</span>
            </div>
            {mediaNote && (
              <div className="px-4 py-2 border-b border-[#27272A] text-[10px] font-mono text-[#F59E0B]">
                Scoped Storage Note: {mediaNote}
              </div>
            )}
            <div className="divide-y divide-[#27272A] max-h-[220px] overflow-y-auto">
              {mediaFiles.length === 0 ? (
                <div className="p-3 text-xs font-mono text-[#52525B]">
                  Click &quot;Browse &amp; Pull Local Media -&gt; ELA&quot; with a connected USB device.
                </div>
              ) : (
                mediaFiles.map((f) => (
                  <div
                    key={f.path}
                    className="px-3 py-2 flex items-center justify-between gap-3 text-xs font-mono hover:bg-[#18181B]"
                  >
                    <div className="min-w-0">
                      <div className="text-[#FAFAFA] truncate">{f.name}</div>
                      <div className="text-[10px] text-[#52525B] truncate">{f.folder}</div>
                    </div>
                    <button
                      type="button"
                      disabled={pullingPath === f.path}
                      onClick={() => handlePullToEla(f)}
                      className="px-2.5 py-1 text-[10px] border border-[#27272A] bg-[#09090B] hover:border-[#52525B] text-[#FAFAFA] flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      {pullingPath === f.path ? 'PULLING...' : 'PULL -> ELA'}
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Right Pane: Hybrid Behavioral + ML Telemetry */}
        <div className="lg:col-span-5 min-h-0">
          <TelemetryPanel analysis={analysis} onSgdUpdate={() => setSgdVersion((v) => v + 1)} />
        </div>
      </div>
    </div>
  );
}
