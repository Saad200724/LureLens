import React, { useEffect, useRef, useState } from 'react';
import { Image as ImageIcon, Upload, Download, ShieldAlert, ShieldCheck, AlertTriangle } from 'lucide-react';
import { analyzeImageFile } from '@core/imageForensics.js';

export default function MediaForensics({ externalFile }) {
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [isDragging, setIsDragging] = useState(false);

  const inputRef = useRef(null);

  const handleFile = async (file) => {
    if (!file) return;
    setLoading(true);
    setError(null);
    try {
      const res = await analyzeImageFile(file);
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to analyze image');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (externalFile) {
      handleFile(externalFile);
    }
  }, [externalFile]);

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) handleFile(file);
  };

  const synthesizeSample = async (tampered) => {
    const canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 320;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#18181B';
    ctx.fillRect(0, 0, 480, 320);
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = `rgb(${40 + i * 2}, ${42 + i * 2}, ${48 + i * 2})`;
      ctx.fillRect(i * 12, 0, 12, 320);
    }
    const baseDataUrl = canvas.toDataURL('image/jpeg', 0.92);
    if (!tampered) {
      const res = await fetch(baseDataUrl);
      const blob = await res.blob();
      handleFile(new File([blob], 'clean_baseline.jpg', { type: 'image/jpeg' }));
      return;
    }

    const img = new Image();
    img.onload = async () => {
      const c2 = document.createElement('canvas');
      c2.width = 480;
      c2.height = 320;
      const ctx2 = c2.getContext('2d');
      ctx2.drawImage(img, 0, 0);
      // Splice a high-contrast sharp synthetic overlay at lower compression history
      ctx2.fillStyle = '#FAFAFA';
      ctx2.fillRect(150, 90, 180, 120);
      ctx2.fillStyle = '#EF4444';
      ctx2.fillRect(170, 110, 140, 80);
      ctx2.fillStyle = '#09090B';
      ctx2.font = 'bold 20px monospace';
      ctx2.fillText('SPLICED REGION', 168, 156);
      c2.toBlob(
        (blob) => {
          if (blob) handleFile(new File([blob], 'tampered_splice_test.jpg', { type: 'image/jpeg' }));
        },
        'image/jpeg',
        0.96
      );
    };
    img.src = baseDataUrl;
  };

  const handleExportJson = () => {
    if (!result) return;
    const { elaDataUrl: _e, originalDataUrl: _o, ...exportable } = result;
    const blob = new Blob([JSON.stringify({ tool: 'LureLens Media Forensics v1.0', exportedAt: new Date().toISOString(), ...exportable }, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lurelens-media-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const riskBadgeClass =
    result?.tamperRisk === 'HIGH'
      ? 'border-[#EF4444]/40 bg-[#EF4444]/10 text-[#EF4444]'
      : result?.tamperRisk === 'MEDIUM'
      ? 'border-[#F59E0B]/40 bg-[#F59E0B]/10 text-[#F59E0B]'
      : 'border-[#10B981]/40 bg-[#10B981]/10 text-[#10B981]';

  return (
    <div className="flex flex-col h-full bg-[#09090B]">
      {/* Top Bar */}
      <div className="min-h-12 px-4 py-2 border-b border-[#27272A] bg-[#111114] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="px-3 py-1.5 text-xs font-medium border border-[#27272A] bg-[#09090B] hover:border-[#52525B] text-[#FAFAFA] flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-[#A1A1AA]" />
            Inspect Image (JPEG / PNG / WebP)
          </button>
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/*"
            className="hidden"
            onChange={(e) => handleFile(e.target.files?.[0])}
          />
          <button
            type="button"
            onClick={() => synthesizeSample(true)}
            className="px-2.5 py-1.5 text-[11px] font-mono border border-[#EF4444]/40 bg-[#EF4444]/10 text-[#EF4444] hover:bg-[#EF4444]/20 whitespace-nowrap cursor-pointer"
          >
            Test Tampered Splice
          </button>
          <button
            type="button"
            onClick={() => synthesizeSample(false)}
            className="px-2.5 py-1.5 text-[11px] font-mono border border-[#27272A] bg-[#18181B] text-[#A1A1AA] hover:text-[#FAFAFA] whitespace-nowrap cursor-pointer"
          >
            Test Clean Photo
          </button>
          {result && (
            <span className="text-[11px] font-mono text-[#A1A1AA] whitespace-nowrap">
              {result.fileName} · {result.format} · {result.dimensions.width}x
              {result.dimensions.height} · {(result.fileSize / 1024).toFixed(1)} KB
            </span>
          )}
        </div>

        {result && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportJson}
              className="px-2.5 py-1 border border-[#27272A] bg-[#18181B] hover:border-[#52525B] font-mono text-xs text-[#FAFAFA] flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export JSON
            </button>
            <div className={`px-2.5 py-1 border font-mono text-xs font-semibold flex items-center gap-1.5 ${riskBadgeClass}`}>
              {result.tamperRisk === 'HIGH' ? (
                <ShieldAlert className="w-3.5 h-3.5" />
              ) : result.tamperRisk === 'MEDIUM' ? (
                <AlertTriangle className="w-3.5 h-3.5" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5" />
              )}
              TAMPER / METADATA RISK: {result.tamperRisk}
            </div>
          </div>
        )}
      </div>

      {/* Main Content */}
      <div
        className="flex-1 overflow-y-auto p-4 space-y-4"
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
      >
        {error && (
          <div className="p-3 border border-[#EF4444]/40 bg-[#EF4444]/10 text-xs font-mono text-[#EF4444]">
            {error}
          </div>
        )}

        {!result && !loading && (
          <div
            onClick={() => inputRef.current?.click()}
            className={`h-full min-h-[360px] border border-dashed flex flex-col items-center justify-center text-center p-8 cursor-pointer transition-colors ${
              isDragging
                ? 'border-[#FAFAFA] bg-[#111114]'
                : 'border-[#27272A] hover:border-[#3F3F46]'
            }`}
          >
            <ImageIcon className="w-8 h-8 text-[#52525B] mb-3" />
            <div className="text-xs font-mono uppercase tracking-wider text-[#FAFAFA]">
              Drop Profile Photo or Evidence Image
            </div>
            <p className="text-xs text-[#52525B] mt-2 max-w-md font-mono">
              Runs local DataView binary marker inspection (EXIF, JFIF, IPTC, DQT, AI/editor ASCII
              signatures) + HTML5 Canvas 15x Error Level Analysis (ELA) at 0.90 JPEG recompression.
            </p>
          </div>
        )}

        {loading && (
          <div className="p-8 border border-[#27272A] bg-[#111114] text-center text-xs font-mono text-[#A1A1AA]">
            RUNNING BINARY MARKER PARSER & 15x CANVAS ELA...
          </div>
        )}

        {result && !loading && (
          <>
            {/* Side-by-Side Original vs 15x ELA */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="border border-[#27272A] bg-[#111114] flex flex-col">
                <div className="px-3 py-2 border-b border-[#27272A] flex items-center justify-between text-[11px] font-mono text-[#A1A1AA]">
                  <span>ORIGINAL INPUT</span>
                  <span>
                    {result.dimensions.width}x{result.dimensions.height}px
                  </span>
                </div>
                <div className="p-3 bg-[#09090B] flex items-center justify-center min-h-[260px]">
                  <img
                    src={result.originalDataUrl}
                    alt="Original"
                    className="max-h-[320px] object-contain border border-[#27272A]"
                  />
                </div>
              </div>

              <div className="border border-[#27272A] bg-[#111114] flex flex-col">
                <div className="px-3 py-2 border-b border-[#27272A] flex items-center justify-between text-[11px] font-mono text-[#A1A1AA]">
                  <span>15x ERROR LEVEL ANALYSIS (0.90 JPEG)</span>
                  <span className="text-[#FAFAFA]">
                    MEAN {result.meanError} · VAR {result.varianceScore}
                  </span>
                </div>
                <div className="p-3 bg-[#09090B] flex items-center justify-center min-h-[260px]">
                  <img
                    src={result.elaDataUrl}
                    alt="15x ELA Heatmap"
                    className="max-h-[320px] object-contain border border-[#27272A]"
                  />
                </div>
              </div>
            </div>

            {/* Flags + Binary Summary */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-5 border border-[#27272A] bg-[#111114] p-4 space-y-3">
                <div className="text-[11px] font-mono uppercase tracking-wider text-[#A1A1AA]">
                  Forensic Flags & Signatures
                </div>
                <div className="text-[10px] font-mono text-[#52525B]">
                  Scope: Checks binary chunks, EXIF/C2PA signatures, AI-grid geometry &amp; 15x ELA variance. Stripped AI images without signatures cannot be proven 100% synthetic locally.
                </div>

                <div className="p-2.5 border border-[#27272A] bg-[#09090B] text-[11px] font-mono space-y-1">
                  <div className="text-[#52525B]">MAGIC BYTES (HEX)</div>
                  <div className="text-[#FAFAFA] break-all">{result.magicHex}</div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                  <div className="p-2.5 border border-[#27272A] bg-[#09090B]">
                    <div className="text-[10px] text-[#52525B]">EXIF PRESENT</div>
                    <div className={result.hasExif ? 'text-[#10B981]' : 'text-[#F59E0B]'}>
                      {result.hasExif ? 'YES' : 'NO (STRIPPED)'}
                    </div>
                  </div>
                  <div className="p-2.5 border border-[#27272A] bg-[#09090B]">
                    <div className="text-[10px] text-[#52525B]">SOFTWARE SIGS</div>
                    <div className={result.signatures.length > 0 ? 'text-[#EF4444]' : 'text-[#10B981]'}>
                      {result.signatures.length > 0 ? result.signatures.join(', ') : 'NONE'}
                    </div>
                  </div>
                </div>

                {result.hasExif && result.exifDetails && (
                  <div className="p-2.5 border border-[#27272A] bg-[#09090B] text-[11px] font-mono space-y-1">
                    <div className="text-[10px] text-[#52525B]">EXTRACTED EXIF IFD0 TAGS</div>
                    <div className="text-[#A1A1AA]">
                      CAMERA: <span className="text-[#FAFAFA]">{[result.exifDetails.make, result.exifDetails.model].filter(Boolean).join(' ') || 'N/A'}</span>
                    </div>
                    <div className="text-[#A1A1AA]">
                      SOFTWARE: <span className="text-[#FAFAFA]">{result.exifDetails.software || 'N/A'}</span>
                    </div>
                    <div className="text-[#A1A1AA]">
                      DATE / GPS: <span className="text-[#FAFAFA]">{result.exifDetails.dateTime || 'N/A'} · {result.exifDetails.hasGps ? 'GPS PRESENT' : 'NO GPS'}</span>
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  {result.flags.length === 0 ? (
                    <div className="p-2.5 border border-[#10B981]/30 bg-[#10B981]/10 text-xs font-mono text-[#10B981]">
                      No metadata stripping or ELA variance anomalies detected.
                    </div>
                  ) : (
                    result.flags.map((flag) => (
                      <div
                        key={flag.code}
                        className={`p-2.5 border text-xs space-y-1 ${
                          flag.severity === 'HIGH'
                            ? 'border-[#EF4444]/40 bg-[#EF4444]/10 text-[#EF4444]'
                            : 'border-[#F59E0B]/40 bg-[#F59E0B]/10 text-[#F59E0B]'
                        }`}
                      >
                        <div className="font-mono font-semibold">{flag.label}</div>
                        <div className="text-[11px] text-[#FAFAFA]/80">{flag.detail}</div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Binary Marker / Chunk Table */}
              <div className="lg:col-span-7 border border-[#27272A] bg-[#111114] flex flex-col">
                <div className="px-4 py-3 border-b border-[#27272A] flex items-center justify-between text-[11px] font-mono text-[#A1A1AA]">
                  <span>BINARY MARKER / CHUNK TABLE</span>
                  <span>{result.markers.length} SEGMENTS</span>
                </div>
                <div className="overflow-y-auto max-h-[280px]">
                  <table className="w-full text-left border-collapse font-mono text-xs">
                    <thead className="bg-[#09090B] text-[10px] text-[#52525B] border-b border-[#27272A]">
                      <tr>
                        <th className="py-2 px-3">MARKER</th>
                        <th className="py-2 px-3">SEGMENT</th>
                        <th className="py-2 px-3 text-right">OFFSET</th>
                        <th className="py-2 px-3 text-right">BYTES</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#27272A]">
                      {result.markers.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="py-4 px-3 text-center text-[#52525B]">
                            No JPEG/PNG segments parsed for this container.
                          </td>
                        </tr>
                      ) : (
                        result.markers.map((m, i) => (
                          <tr key={`${m.marker}-${i}`} className="hover:bg-[#18181B]">
                            <td className="py-1.5 px-3 text-[#FAFAFA]">{m.marker}</td>
                            <td className="py-1.5 px-3 text-[#A1A1AA]">{m.name}</td>
                            <td className="py-1.5 px-3 text-right text-[#52525B]">
                              0x{m.offset.toString(16).toUpperCase()}
                            </td>
                            <td className="py-1.5 px-3 text-right text-[#A1A1AA]">{m.length}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
