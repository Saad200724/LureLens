import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Play, RotateCcw, Send } from 'lucide-react';
import { analyzeConversation } from '@core/engine.js';
import { SCENARIOS } from '../data/scenarios.js';
import TelemetryPanel from './TelemetryPanel.jsx';

export default function LiveSimulator() {
  const [messages, setMessages] = useState([]);
  const [activeScenario, setActiveScenario] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [composerSender, setComposerSender] = useState('other');
  const [composerText, setComposerText] = useState('');
  const [sgdVersion, setSgdVersion] = useState(0);

  const timerRef = useRef(null);
  const streamEndRef = useRef(null);

  const stopPlayback = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setIsPlaying(false);
  };

  useEffect(() => {
    return () => stopPlayback();
  }, []);

  useEffect(() => {
    streamEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const startScenario = (scenarioKey, instant = false) => {
    stopPlayback();
    const scenario = SCENARIOS[scenarioKey];
    if (!scenario) return;

    setActiveScenario(scenarioKey);
    if (instant) {
      setMessages(scenario.messages);
      return;
    }

    setMessages([]);
    setIsPlaying(true);

    let index = 0;
    timerRef.current = setInterval(() => {
      if (index >= scenario.messages.length) {
        stopPlayback();
        return;
      }
      const nextMsg = scenario.messages[index];
      index += 1;
      setMessages((prev) => [...prev, nextMsg]);
    }, 500);
  };

  const handleReset = () => {
    stopPlayback();
    setActiveScenario(null);
    setMessages([]);
  };

  const handleSendCustom = (e) => {
    e.preventDefault();
    const trimmed = composerText.trim();
    if (!trimmed) return;

    const lastTs =
      messages.length > 0 ? messages[messages.length - 1].timestamp : Date.now();
    const newMsg = {
      id: `custom-${Date.now()}`,
      sender: composerSender,
      text: trimmed,
      timestamp: Math.max(Date.now(), lastTs + 5000),
    };
    setMessages((prev) => [...prev, newMsg]);
    setComposerText('');
  };

  const analysis = useMemo(() => analyzeConversation(messages), [messages, sgdVersion]);

  const evidenceByMsg = useMemo(() => {
    const map = new Map();
    for (const ev of analysis.evidence) {
      if (!map.has(ev.messageIndex)) map.set(ev.messageIndex, []);
      map.get(ev.messageIndex).push(ev);
    }
    return map;
  }, [analysis.evidence]);

  return (
    <div className="flex flex-col h-full">
      {/* Model Provenance Strip */}
      <div className="px-4 py-1.5 border-b border-[#27272A] bg-[#09090B] flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-[#52525B] shrink-0">
        <span>
          ENGINE: <span className="text-[#A1A1AA]">4-AXIS GATE + DOMAIN-TRANSFER TF-IDF</span> · TRAINED: <span className="text-[#A1A1AA]">18,572 SAMPLES</span>
        </span>
        <span>
          VAL ACC: <span className="text-[#10B981]">94.4%</span> · PREC: <span className="text-[#10B981]">97.9%</span> · FPR: <span className="text-[#10B981]">2.47%</span> · CLOUD EGRESS: <span className="text-[#10B981]">0 B</span>
        </span>
      </div>

      {/* Top Playback Toolbar */}
      <div className="h-12 px-4 border-b border-[#27272A] bg-[#111114] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => startScenario('caseA')}
            className={`px-3 py-1.5 text-xs font-medium border transition-colors flex items-center gap-1.5 cursor-pointer ${
              activeScenario === 'caseA'
                ? 'bg-[#18181B] border-[#10B981]/60 text-[#FAFAFA]'
                : 'bg-[#09090B] border-[#27272A] text-[#A1A1AA] hover:text-[#FAFAFA] hover:border-[#3F3F46]'
            }`}
          >
            <Play className="w-3 h-3 text-[#10B981]" />
            Case A: Genuine Peer
          </button>

          <button
            type="button"
            onClick={() => startScenario('caseB')}
            className={`px-3 py-1.5 text-xs font-medium border transition-colors flex items-center gap-1.5 cursor-pointer ${
              activeScenario === 'caseB'
                ? 'bg-[#18181B] border-[#EF4444]/60 text-[#FAFAFA]'
                : 'bg-[#09090B] border-[#27272A] text-[#A1A1AA] hover:text-[#FAFAFA] hover:border-[#3F3F46]'
            }`}
          >
            <Play className="w-3 h-3 text-[#EF4444]" />
            Case B: Honeytrap Playbook
          </button>

          <button
            type="button"
            onClick={() => startScenario('caseC')}
            className={`px-3 py-1.5 text-xs font-medium border transition-colors flex items-center gap-1.5 cursor-pointer ${
              activeScenario === 'caseC'
                ? 'bg-[#18181B] border-[#F59E0B]/60 text-[#FAFAFA]'
                : 'bg-[#09090B] border-[#27272A] text-[#A1A1AA] hover:text-[#FAFAFA] hover:border-[#3F3F46]'
            }`}
          >
            <Play className="w-3 h-3 text-[#F59E0B]" />
            Case C: Banglish Trap
          </button>

          <button
            type="button"
            onClick={handleReset}
            className="px-2.5 py-1.5 text-xs font-mono border border-[#27272A] bg-[#09090B] text-[#A1A1AA] hover:text-[#FAFAFA] flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            RESET
          </button>
        </div>

        <div className="text-[11px] font-mono text-[#A1A1AA]">
          {isPlaying ? 'STREAMING @ 500ms/MSG' : `${messages.length} MESSAGES BUFFERED`}
        </div>
      </div>

      {/* Split Workbench */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0">
        {/* Left Pane: Chat Stream + Composer */}
        <div className="lg:col-span-7 flex flex-col min-h-0 bg-[#09090B]">
          <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center border border-dashed border-[#27272A] p-8">
                <div className="text-xs font-mono uppercase tracking-wider text-[#A1A1AA]">
                  Passive Stream Idle
                </div>
                <p className="text-xs text-[#52525B] max-w-md mt-2">
                  Select a deterministic playback scenario above to stream messages at 500ms
                  intervals, or compose custom messages below to probe the behavioral engine live.
                </p>
              </div>
            ) : (
              messages.map((msg, idx) => {
                const isOther = msg.sender === 'other';
                const timeStr = new Date(msg.timestamp).toISOString().slice(11, 19);
                const msgEvs = evidenceByMsg.get(idx) || [];
                return (
                  <div
                    key={msg.id || idx}
                    className={`flex flex-col ${isOther ? 'items-start' : 'items-end'}`}
                  >
                    <div
                      className={`max-w-[82%] border px-3 py-2 ${
                        msgEvs.some((e) => e.severity === 'HIGH')
                          ? 'bg-[#111114] border-[#EF4444]/50'
                          : msgEvs.length > 0
                          ? 'bg-[#111114] border-[#F59E0B]/50'
                          : isOther
                          ? 'bg-[#111114] border-[#27272A]'
                          : 'bg-[#18181B] border-[#3F3F46]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-4 mb-1 text-[10px] font-mono text-[#52525B]">
                        <span className={isOther ? 'text-[#A1A1AA]' : 'text-[#FAFAFA]'}>
                          #{idx + 1} · {isOther ? 'OTHER' : 'ME'}
                        </span>
                        <span>{timeStr}Z</span>
                      </div>
                      <div className="text-xs leading-relaxed text-[#FAFAFA]">{msg.text}</div>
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
                  </div>
                );
              })
            )}
            <div ref={streamEndRef} />
          </div>

          {/* Manual Composer */}
          <form
            onSubmit={handleSendCustom}
            className="p-3 border-t border-[#27272A] bg-[#111114] flex items-center gap-2 shrink-0"
          >
            <div className="flex border border-[#27272A] bg-[#09090B] shrink-0">
              <button
                type="button"
                onClick={() => setComposerSender('other')}
                className={`px-2.5 py-1.5 text-[11px] font-mono cursor-pointer ${
                  composerSender === 'other'
                    ? 'bg-[#18181B] text-[#FAFAFA]'
                    : 'text-[#52525B] hover:text-[#A1A1AA]'
                }`}
              >
                OTHER
              </button>
              <button
                type="button"
                onClick={() => setComposerSender('me')}
                className={`px-2.5 py-1.5 text-[11px] font-mono cursor-pointer ${
                  composerSender === 'me'
                    ? 'bg-[#18181B] text-[#FAFAFA]'
                    : 'text-[#52525B] hover:text-[#A1A1AA]'
                }`}
              >
                ME
              </button>
            </div>

            <input
              type="text"
              value={composerText}
              onChange={(e) => setComposerText(e.target.value)}
              placeholder={`Inject local test message as ${composerSender.toUpperCase()}...`}
              className="flex-1 bg-[#09090B] border border-[#27272A] px-3 py-1.5 text-xs text-[#FAFAFA] placeholder-[#52525B] focus:outline-none focus:border-[#52525B]"
            />

            <button
              type="submit"
              className="px-3 py-1.5 bg-[#18181B] border border-[#27272A] hover:border-[#52525B] text-xs font-mono text-[#FAFAFA] flex items-center gap-1.5 cursor-pointer"
            >
              <Send className="w-3 h-3" />
              SEND
            </button>
          </form>
        </div>

        {/* Right Pane: Telemetry */}
        <div className="lg:col-span-5 min-h-0">
          <TelemetryPanel analysis={analysis} onSgdUpdate={() => setSgdVersion((v) => v + 1)} />
        </div>
      </div>
    </div>
  );
}
