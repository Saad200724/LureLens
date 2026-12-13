import React from 'react';
import { ShieldAlert, ShieldCheck, AlertTriangle, Activity, Terminal, Cpu, RotateCcw } from 'lucide-react';
import { applyLocalFeedback, resetPersonalization } from '@core/mlEngine.js';

const RISK_STYLES = {
  LOW: {
    text: 'text-[#10B981]',
    border: 'border-[#10B981]/40',
    bg: 'bg-[#10B981]/10',
    stroke: '#10B981',
    dot: 'bg-[#10B981]',
  },
  MEDIUM: {
    text: 'text-[#F59E0B]',
    border: 'border-[#F59E0B]/40',
    bg: 'bg-[#F59E0B]/10',
    stroke: '#F59E0B',
    dot: 'bg-[#F59E0B]',
  },
  HIGH: {
    text: 'text-[#EF4444]',
    border: 'border-[#EF4444]/40',
    bg: 'bg-[#EF4444]/10',
    stroke: '#EF4444',
    dot: 'bg-[#EF4444]',
  },
};

const PIPELINE_STAGES = [
  'Symmetric / Normal',
  'Early Grooming / Watchlist',
  'Trust -> Extraction',
  'Extraction -> Leverage',
];

const DIMENSION_LABELS = [
  { key: 'D1_Asymmetry', label: 'D1 // Asymmetry >= 2.2' },
  { key: 'D2_PlatformHop', label: 'D2 // Platform Hop >= 1' },
  { key: 'D3_Coercion', label: 'D3 // Secrecy / Coercion >= 1' },
  { key: 'D4_ExtractionOrBurst', label: 'D4 // Extraction or Burst' },
];

function FourAxisRadar({ metrics, strokeColor }) {
  const size = 148;
  const cx = size / 2;
  const cy = size / 2;
  const maxR = 52;

  const axes = [
    { label: 'ASYM', val: Math.min(1, (metrics.asymmetryRatio || 0) / 3.5) },
    { label: 'HOP', val: Math.min(1, (metrics.hopScore || 0) / 2) },
    { label: 'COERC', val: Math.min(1, (metrics.coercionScore || 0) / 3) },
    { label: 'BURST/EXT', val: Math.min(1, ((metrics.extractionHits || 0) + (metrics.burstScore || 0)) / 3) },
  ];

  const angles = [-Math.PI / 2, 0, Math.PI / 2, Math.PI];
  const pointAt = (angle, ratio) => {
    const r = Math.max(0.08, ratio) * maxR;
    return `${(cx + Math.cos(angle) * r).toFixed(1)},${(cy + Math.sin(angle) * r).toFixed(1)}`;
  };

  const polyPoints = axes.map((a, i) => pointAt(angles[i], a.val)).join(' ');
  const outerRing = angles.map((ang) => pointAt(ang, 1)).join(' ');
  const midRing = angles.map((ang) => pointAt(ang, 0.5)).join(' ');

  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="w-[148px] h-[148px] shrink-0">
      <polygon points={outerRing} fill="none" stroke="#27272A" strokeWidth="1" />
      <polygon points={midRing} fill="none" stroke="#27272A" strokeDasharray="2 2" strokeWidth="1" />
      <line x1={cx} y1={cy - maxR} x2={cx} y2={cy + maxR} stroke="#27272A" strokeWidth="1" />
      <line x1={cx - maxR} y1={cy} x2={cx + maxR} y2={cy} stroke="#27272A" strokeWidth="1" />
      <polygon points={polyPoints} fill={strokeColor} fillOpacity="0.18" stroke={strokeColor} strokeWidth="1.5" />
      <text x={cx} y={12} textAnchor="middle" fill="#A1A1AA" fontSize="8" fontFamily="monospace">ASYM</text>
      <text x={size - 4} y={cy + 3} textAnchor="end" fill="#A1A1AA" fontSize="8" fontFamily="monospace">HOP</text>
      <text x={cx} y={size - 5} textAnchor="middle" fill="#A1A1AA" fontSize="8" fontFamily="monospace">COERC</text>
      <text x={4} y={cy + 3} textAnchor="start" fill="#A1A1AA" fontSize="8" fontFamily="monospace">EXT/B</text>
    </svg>
  );
}

function RiskSparkline({ timeline, strokeColor }) {
  const width = 360;
  const height = 84;
  const padX = 8;
  const padY = 8;

  if (!timeline || timeline.length === 0) {
    return (
      <div className="h-[84px] flex items-center justify-center border border-[#27272A] bg-[#09090B] text-[11px] font-mono text-[#52525B]">
        NO TIMELINE SAMPLES
      </div>
    );
  }

  const innerW = width - padX * 2;
  const innerH = height - padY * 2;
  const points = timeline.map((pt, idx) => {
    const x =
      timeline.length === 1
        ? padX + innerW / 2
        : padX + (idx / (timeline.length - 1)) * innerW;
    const y = padY + innerH - (Math.min(100, Math.max(0, pt.compositeScore)) / 100) * innerH;
    return { x, y, score: pt.compositeScore, riskLevel: pt.riskLevel };
  });

  const polylinePoints = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const y65 = padY + innerH - 0.65 * innerH;
  const y35 = padY + innerH - 0.35 * innerH;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full h-[84px] border border-[#27272A] bg-[#09090B] block"
    >
      {/* Threshold reference lines */}
      <line x1={0} y1={y65} x2={width} y2={y65} stroke="#27272A" strokeDasharray="3 3" strokeWidth="1" />
      <line x1={0} y1={y35} x2={width} y2={y35} stroke="#27272A" strokeDasharray="3 3" strokeWidth="1" />

      {points.length > 1 && (
        <polyline
          fill="none"
          stroke={strokeColor}
          strokeWidth="1.75"
          strokeLinejoin="round"
          strokeLinecap="round"
          points={polylinePoints}
        />
      )}

      {points.map((p, i) => (
        <circle
          key={i}
          cx={p.x}
          cy={p.y}
          r={i === points.length - 1 ? 3.2 : 2}
          fill={RISK_STYLES[p.riskLevel]?.stroke || strokeColor}
        />
      ))}
    </svg>
  );
}

function buildPlainSummary(analysis) {
  const { metrics, dimensionsMap, activeDimensions, riskLevel } = analysis;
  if (!metrics || metrics.totalMessages === 0) {
    return 'Awaiting conversation input. All analysis runs locally in memory.';
  }
  const reasons = [];
  if (dimensionsMap.D1_Asymmetry) reasons.push(`high extraction asymmetry (${metrics.asymmetryRatio}x)`);
  if (dimensionsMap.D2_PlatformHop) reasons.push('off-platform migration lure');
  if (dimensionsMap.D3_Coercion) reasons.push('secrecy or boundary-pushback pressure');
  if (dimensionsMap.D4_ExtractionOrBurst) reasons.push('sensitive info probing or rapid burstiness');

  if (riskLevel === 'HIGH') {
    return `High Risk (${activeDimensions}/4 axes): ${reasons.join(', ')}. Do not move off-platform or share private media.`;
  }
  if (riskLevel === 'MEDIUM') {
    return `Watchlist (${activeDimensions}/4 axes): ${reasons.join(', ')}. Monitor for escalation before sharing personal details.`;
  }
  if (reasons.length === 1) {
    return `Safe / Symmetric (${activeDimensions}/4 axes): Only ${reasons[0]} observed with balanced reciprocal sharing.`;
  }
  return 'Safe / Symmetric: Balanced communication with zero manipulation or coercion signals.';
}

export default function TelemetryPanel({ analysis, onSgdUpdate }) {
  const style = RISK_STYLES[analysis.riskLevel] || RISK_STYLES.LOW;
  const activeStageIdx = Math.max(0, PIPELINE_STAGES.indexOf(analysis.stage));
  const ml = analysis.ml || { mlProbability: 0, attributions: [], featureSnapshot: null, sgdUpdates: 0 };
  const mlPct = (ml.mlProbability * 100).toFixed(1);
  const plainSummary = buildPlainSummary(analysis);

  const handleFeedback = (label) => {
    if (!ml.featureSnapshot) return;
    applyLocalFeedback(ml.featureSnapshot, label, 0.15);
    onSgdUpdate?.();
  };

  const handleResetWeights = () => {
    resetPersonalization();
    onSgdUpdate?.();
  };

  return (
    <div className="flex flex-col h-full bg-[#111114] border-l border-[#27272A] overflow-y-auto">
      {/* Header + Risk Verdict */}
      <div className="p-4 border-b border-[#27272A] space-y-2">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-mono uppercase tracking-wider text-[#A1A1AA]">
              Multi-Signal Verdict
            </div>
            <div className="text-sm font-semibold text-[#FAFAFA] mt-0.5">{analysis.stage}</div>
          </div>
          <div
            className={`px-2.5 py-1.5 border ${style.border} ${style.bg} ${style.text} flex items-center gap-2 font-mono text-xs font-semibold`}
          >
            {analysis.riskLevel === 'HIGH' ? (
              <ShieldAlert className="w-3.5 h-3.5" />
            ) : analysis.riskLevel === 'MEDIUM' ? (
              <AlertTriangle className="w-3.5 h-3.5" />
            ) : (
              <ShieldCheck className="w-3.5 h-3.5" />
            )}
            <span>
              {analysis.riskLevel} ({analysis.activeDimensions}/4)
            </span>
          </div>
        </div>
        <div className="text-xs text-[#A1A1AA] leading-relaxed bg-[#09090B] border border-[#27272A] px-2.5 py-2">
          {plainSummary}
        </div>
      </div>

      {/* 4-Stage Pipeline Bar */}
      <div className="p-4 border-b border-[#27272A]">
        <div className="flex items-center justify-between text-[11px] font-mono text-[#A1A1AA] mb-2">
          <span>ESCALATION PIPELINE</span>
          <span className="text-[#FAFAFA]">SCORE {analysis.compositeScore}/100</span>
        </div>
        <div className="grid grid-cols-4 gap-1">
          {PIPELINE_STAGES.map((stageName, idx) => {
            const isReached = idx <= activeStageIdx && analysis.metrics.totalMessages > 0;
            const barColor =
              !isReached
                ? 'bg-[#18181B] border-[#27272A]'
                : idx >= 2
                ? 'bg-[#EF4444]/80 border-[#EF4444]'
                : idx === 1
                ? 'bg-[#F59E0B]/80 border-[#F59E0B]'
                : 'bg-[#10B981]/80 border-[#10B981]';
            return (
              <div key={stageName} className="flex flex-col gap-1">
                <div className={`h-1.5 border ${barColor}`} />
                <span
                  className={`text-[10px] font-mono truncate ${
                    idx === activeStageIdx ? 'text-[#FAFAFA]' : 'text-[#52525B]'
                  }`}
                  title={stageName}
                >
                  {stageName.split(' ')[0]}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Risk-over-Time Sparkline + 4-Axis Radar */}
      <div className="p-4 border-b border-[#27272A]">
        <div className="flex items-center justify-between text-[11px] font-mono text-[#A1A1AA] mb-2">
          <span className="flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5 text-[#A1A1AA]" />
            RISK TIMELINE &amp; 4-AXIS VECTOR
          </span>
          <span className="text-[#52525B]">N={analysis.metrics.totalMessages} · HYBRID {analysis.hybridScore ?? analysis.compositeScore}</span>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex-1 min-w-0">
            <RiskSparkline timeline={analysis.timeline} strokeColor={style.stroke} />
          </div>
          <div className="border border-[#27272A] bg-[#09090B]">
            <FourAxisRadar metrics={analysis.metrics} strokeColor={style.stroke} />
          </div>
        </div>
      </div>

      {/* Key Counters */}
      <div className="grid grid-cols-4 border-b border-[#27272A] divide-x divide-[#27272A]">
        <div className="p-3">
          <div className="text-[10px] font-mono text-[#A1A1AA]">ASYMMETRY</div>
          <div className="text-base font-mono font-semibold text-[#FAFAFA] mt-0.5">
            {analysis.metrics.asymmetryRatio.toFixed(2)}
          </div>
        </div>
        <div className="p-3">
          <div className="text-[10px] font-mono text-[#A1A1AA]">BURST</div>
          <div className="text-base font-mono font-semibold text-[#FAFAFA] mt-0.5">
            {analysis.metrics.burstScore}
          </div>
        </div>
        <div className="p-3">
          <div className="text-[10px] font-mono text-[#A1A1AA]">HOP CUES</div>
          <div className="text-base font-mono font-semibold text-[#FAFAFA] mt-0.5">
            {analysis.metrics.hopScore}
          </div>
        </div>
        <div className="p-3">
          <div className="text-[10px] font-mono text-[#A1A1AA]">COERCION</div>
          <div className="text-base font-mono font-semibold text-[#FAFAFA] mt-0.5">
            {analysis.metrics.coercionScore}
          </div>
        </div>
      </div>

      {/* 4-Dimension Gate Checklist */}
      <div className="p-4 border-b border-[#27272A]">
        <div className="text-[11px] font-mono text-[#A1A1AA] mb-2.5">
          4-DIMENSION AND-FUSION GATE
        </div>
        <div className="space-y-1.5">
          {DIMENSION_LABELS.map((dim) => {
            const tripped = Boolean(analysis.dimensionsMap[dim.key]);
            return (
              <div
                key={dim.key}
                className="flex items-center justify-between px-2.5 py-1.5 bg-[#09090B] border border-[#27272A] text-xs font-mono"
              >
                <span className="text-[#A1A1AA]">{dim.label}</span>
                <span className={tripped ? 'text-[#EF4444] font-semibold' : 'text-[#10B981]'}>
                  {tripped ? '[TRIPPED]' : '[PASS]'}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Hybrid ML & On-Device SGD Personalization */}
      <div className="p-4 border-b border-[#27272A] space-y-3">
        <div className="flex items-center justify-between text-[11px] font-mono">
          <span className="flex items-center gap-1.5 text-[#A1A1AA]">
            <Cpu className="w-3.5 h-3.5" />
            HYBRID ML PROBABILITY
          </span>
          <span
            className={`font-semibold ${
              ml.mlProbability >= 0.7
                ? 'text-[#EF4444]'
                : ml.mlProbability >= 0.4
                ? 'text-[#F59E0B]'
                : 'text-[#10B981]'
            }`}
          >
            {mlPct}%
          </span>
        </div>

        {/* Top Feature Attribution Bars */}
        {ml.attributions && ml.attributions.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-[10px] font-mono text-[#52525B]">TOP FEATURE ATTRIBUTION</div>
            {ml.attributions.map((attr, idx) => {
              const isPos = attr.impactPct >= 0;
              const widthPct = Math.min(100, Math.max(8, Math.abs(attr.impactPct)));
              return (
                <div key={`${attr.label}-${idx}`} className="space-y-0.5">
                  <div className="flex items-center justify-between text-[10px] font-mono">
                    <span className="text-[#A1A1AA] truncate max-w-[220px]">{attr.label}</span>
                    <span className={isPos ? 'text-[#EF4444]' : 'text-[#10B981]'}>
                      {isPos ? `+${attr.impactPct}%` : `${attr.impactPct}%`}
                    </span>
                  </div>
                  <div className="h-1 w-full bg-[#09090B] border border-[#27272A]">
                    <div
                      className={`h-full ${isPos ? 'bg-[#EF4444]/80' : 'bg-[#10B981]/80'}`}
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Live On-Device SGD Controls */}
        <div className="pt-1 space-y-2">
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={!ml.featureSnapshot}
              onClick={() => handleFeedback(0)}
              className="px-2 py-1.5 text-[10px] font-mono border border-[#10B981]/40 bg-[#10B981]/10 text-[#10B981] hover:bg-[#10B981]/20 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            >
              Mark as Normal Friend (SGD -)
            </button>
            <button
              type="button"
              disabled={!ml.featureSnapshot}
              onClick={() => handleFeedback(1)}
              className="px-2 py-1.5 text-[10px] font-mono border border-[#EF4444]/40 bg-[#EF4444]/10 text-[#EF4444] hover:bg-[#EF4444]/20 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            >
              Confirm Manipulation (SGD +)
            </button>
          </div>

          <div className="flex items-center justify-between text-[10px] font-mono text-[#52525B]">
            <span>Local SGD Updates: {ml.sgdUpdates} | 0 KB Sent to Cloud</span>
            <button
              type="button"
              onClick={handleResetWeights}
              className="text-[#A1A1AA] hover:text-[#FAFAFA] flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-2.5 h-2.5" />
              Reset Local Weights
            </button>
          </div>
        </div>
      </div>

      {/* Evidence Log */}
      <div className="p-4 flex-1 min-h-[160px] flex flex-col">
        <div className="flex items-center justify-between text-[11px] font-mono text-[#A1A1AA] mb-2">
          <span className="flex items-center gap-1.5">
            <Terminal className="w-3.5 h-3.5" />
            FORENSIC EVIDENCE LOG
          </span>
          <span className="text-[#52525B]">{analysis.evidence.length} EVENTS</span>
        </div>

        <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
          {analysis.evidence.length === 0 ? (
            <div className="p-3 border border-[#27272A] bg-[#09090B] text-xs font-mono text-[#52525B]">
              No behavioral triggers recorded.
            </div>
          ) : (
            analysis.evidence.map((ev) => (
              <div
                key={ev.id}
                className="p-2.5 border border-[#27272A] bg-[#09090B] text-xs space-y-1"
              >
                <div className="flex items-center justify-between font-mono text-[11px]">
                  <span className="text-[#FAFAFA]">
                    #{ev.messageIndex + 1} · {ev.label}
                  </span>
                  <span
                    className={
                      ev.severity === 'HIGH'
                        ? 'text-[#EF4444]'
                        : ev.severity === 'MEDIUM'
                        ? 'text-[#F59E0B]'
                        : 'text-[#10B981]'
                    }
                  >
                    {ev.category}
                  </span>
                </div>
                <div className="text-[11px] font-mono text-[#A1A1AA] break-words">
                  &quot;{ev.snippet}&quot;
                </div>
                <div className="text-[10px] font-mono text-[#52525B]">{ev.detail}</div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
