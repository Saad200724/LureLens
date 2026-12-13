/**
 * LureLens Core Binary & Pixel Image Forensics Engine
 * 100% local, zero-cloud, deterministic DataView + HTML5 Canvas ELA.
 */

const KNOWN_SIGNATURES = [
  { name: 'Adobe Photoshop', regex: /Photoshop|Adobe Photoshop/i },
  { name: 'GIMP', regex: /\bGIMP\b/i },
  { name: 'Midjourney', regex: /Midjourney/i },
  { name: 'DALL-E / OpenAI', regex: /DALL-?E|OpenAI|ChatGPT/i },
  { name: 'Stable Diffusion / ComfyUI', regex: /Stable Diffusion|AUTOMATIC1111|ComfyUI|parameters\x00/i },
  { name: 'Google Imagen / Gemini AI', regex: /Made with Google AI|Imagen|SynthID/i },
  { name: 'Black Forest / Flux', regex: /\bFlux\b|Black Forest Labs/i },
  { name: 'Adobe Firefly', regex: /Adobe Firefly/i },
  { name: 'C2PA / AI Provenance', regex: /c2pa|jumbf|trainedAlgorithmicMedia|Made with Google AI/i },
  { name: 'Canva', regex: /\bCanva\b/i },
  { name: 'FFmpeg / Lavc', regex: /\bLavc\d+|\bLavf\d+/i },
  { name: 'Adobe Lightroom', regex: /Lightroom/i },
];

const AI_NATIVE_DIMENSIONS = new Set([
  '512x512',
  '768x768',
  '1024x1024',
  '1536x1536',
  '2048x2048',
  '1024x1792',
  '1792x1024',
  '896x1152',
  '1152x896',
  '1280x720',
  '1344x768',
  '768x1344',
]);

const JPEG_MARKER_NAMES = {
  0xffe0: 'APP0 (JFIF)',
  0xffe1: 'APP1 (EXIF / XMP)',
  0xffe2: 'APP2 (ICC Profile)',
  0xffed: 'APP13 (Photoshop / IPTC)',
  0xffee: 'APP14 (Adobe)',
  0xffdb: 'DQT (Quantization Table)',
  0xffc0: 'SOF0 (Baseline DCT)',
  0xffc2: 'SOF2 (Progressive DCT)',
  0xffc4: 'DHT (Huffman Table)',
  0xffda: 'SOS (Start of Scan)',
  0xfffe: 'COM (Comment)',
};

function bytesToHex(view, start, length) {
  const out = [];
  const end = Math.min(view.byteLength, start + length);
  for (let i = start; i < end; i++) {
    out.push(view.getUint8(i).toString(16).padStart(2, '0').toUpperCase());
  }
  return out.join(' ');
}

function extractAsciiStrings(uint8, minLen = 4, maxStrings = 3000) {
  const strings = [];
  const pushSlice = (start, end) => {
    let current = '';
    for (let i = start; i < end; i++) {
      const code = uint8[i];
      if (code >= 32 && code <= 126) {
        current += String.fromCharCode(code);
      } else {
        if (current.length >= minLen) {
          strings.push(current);
          if (strings.length >= maxStrings) return;
        }
        current = '';
      }
    }
    if (current.length >= minLen && strings.length < maxStrings) {
      strings.push(current);
    }
  };

  const headLimit = Math.min(uint8.length, 512 * 1024);
  pushSlice(0, headLimit);

  if (uint8.length > 512 * 1024 && strings.length < maxStrings) {
    const tailStart = Math.max(headLimit, uint8.length - 256 * 1024);
    pushSlice(tailStart, uint8.length);
  }
  return strings;
}

function readAsciiFromView(view, offset, maxBytes) {
  let out = '';
  const end = Math.min(view.byteLength, offset + maxBytes);
  for (let i = offset; i < end; i++) {
    const c = view.getUint8(i);
    if (c === 0) break;
    if (c >= 32 && c <= 126) out += String.fromCharCode(c);
  }
  return out.trim();
}

function parseExifTags(view, app1Offset, segLen) {
  const details = {
    make: null,
    model: null,
    software: null,
    dateTime: null,
    hasGps: false,
  };

  // APP1: 2 bytes marker + 2 bytes length + "Exif\0\0" (6 bytes)
  const exifHeaderStart = app1Offset + 4;
  if (exifHeaderStart + 14 > view.byteLength || segLen < 16) return details;

  const sig = readAsciiFromView(view, exifHeaderStart, 4);
  if (sig !== 'Exif') return details;

  const tiffStart = exifHeaderStart + 6;
  if (tiffStart + 8 > view.byteLength) return details;

  const endianMark = view.getUint16(tiffStart, false);
  const littleEndian = endianMark === 0x4949; // 'II'
  if (!littleEndian && endianMark !== 0x4d4d) return details; // 'MM'

  const ifd0Offset = view.getUint32(tiffStart + 4, littleEndian);
  const ifd0Start = tiffStart + ifd0Offset;
  if (ifd0Start + 2 > view.byteLength) return details;

  const entryCount = view.getUint16(ifd0Start, littleEndian);
  const safeCount = Math.min(entryCount, 64);

  for (let i = 0; i < safeCount; i++) {
    const entryOff = ifd0Start + 2 + i * 12;
    if (entryOff + 12 > view.byteLength) break;

    const tag = view.getUint16(entryOff, littleEndian);
    const type = view.getUint16(entryOff + 2, littleEndian);
    const count = view.getUint32(entryOff + 4, littleEndian);
    const valOffset = view.getUint32(entryOff + 8, littleEndian);

    if (tag === 0x8825) {
      details.hasGps = true;
      continue;
    }

    // ASCII type = 2
    if (type === 2 && count > 0) {
      const strStart = count <= 4 ? entryOff + 8 : tiffStart + valOffset;
      if (strStart < view.byteLength) {
        const val = readAsciiFromView(view, strStart, Math.min(count, 128));
        if (tag === 0x010f) details.make = val || null;
        if (tag === 0x0110) details.model = val || null;
        if (tag === 0x0131) details.software = val || null;
        if (tag === 0x0132) details.dateTime = val || null;
      }
    }
  }

  return details;
}

function parseJpegMarkers(view) {
  const markers = [];
  let hasExif = false;
  let hasJFIF = false;
  let hasPhotoshop = false;
  let dqtCount = 0;
  let exifDetails = { make: null, model: null, software: null, dateTime: null, hasGps: false };

  let offset = 2; // Skip 0xFFD8
  const len = view.byteLength;

  while (offset + 1 < len) {
    if (view.getUint8(offset) !== 0xff) {
      offset += 1;
      continue;
    }

    // Skip fill bytes 0xFF
    while (offset < len && view.getUint8(offset) === 0xff) {
      offset += 1;
    }
    if (offset >= len) break;

    const markerByte = view.getUint8(offset);
    const marker = 0xff00 | markerByte;
    offset += 1;

    // Standalone markers without length
    if (marker === 0xffd9) {
      markers.push({
        marker: '0xFFD9',
        name: 'EOI (End of Image)',
        offset: offset - 2,
        length: 0,
      });
      break;
    }
    if (marker === 0xff01 || (marker >= 0xffd0 && marker <= 0xffd7)) {
      continue;
    }

    if (offset + 2 > len) break;
    const segLen = view.getUint16(offset, false);
    const segOffset = offset - 2;

    if (marker === 0xffe1) {
      hasExif = true;
      const parsedExif = parseExifTags(view, segOffset, segLen);
      if (parsedExif.make || parsedExif.model || parsedExif.software || parsedExif.dateTime || parsedExif.hasGps) {
        exifDetails = parsedExif;
      }
    }
    if (marker === 0xffe0) hasJFIF = true;
    if (marker === 0xffed) hasPhotoshop = true;
    if (marker === 0xffdb) dqtCount += 1;

    markers.push({
      marker: `0x${marker.toString(16).toUpperCase()}`,
      name: JPEG_MARKER_NAMES[marker] || `Marker 0x${marker.toString(16).toUpperCase()}`,
      offset: segOffset,
      length: segLen,
    });

    if (marker === 0xffda) {
      // Start of Scan: entropy-coded data follows until EOI
      break;
    }

    if (segLen < 2) break;
    offset += segLen;
  }

  return { markers, hasExif, hasJFIF, hasPhotoshop, dqtCount, exifDetails };
}

function parsePngChunks(view) {
  const markers = [];
  const textChunks = [];
  let hasExif = false;
  let offset = 8; // Skip 8-byte PNG signature
  const len = view.byteLength;

  while (offset + 8 <= len && markers.length < 64) {
    const chunkLen = view.getUint32(offset, false);
    const type = String.fromCharCode(
      view.getUint8(offset + 4),
      view.getUint8(offset + 5),
      view.getUint8(offset + 6),
      view.getUint8(offset + 7)
    );
    if (type === 'eXIf') hasExif = true;
    if ((type === 'tEXt' || type === 'iTXt') && chunkLen > 0 && offset + 8 + chunkLen <= len) {
      const start = offset + 8;
      const end = Math.min(len, start + Math.min(chunkLen, 8192));
      let decoded = '';
      for (let i = start; i < end; i++) {
        const c = view.getUint8(i);
        decoded += c === 0 ? ' ' : c >= 32 && c <= 126 ? String.fromCharCode(c) : '';
      }
      if (decoded.trim()) textChunks.push(decoded.trim());
    }
    markers.push({
      marker: type,
      name: `PNG Chunk (${type})`,
      offset,
      length: chunkLen,
    });
    if (type === 'IEND') break;
    offset += 12 + chunkLen;
  }

  return { markers, hasExif, hasJFIF: false, hasPhotoshop: false, dqtCount: 0, textChunks };
}

function parseWebpChunks(view) {
  const markers = [];
  let hasExif = false;
  let offset = 12; // Skip RIFF (4) + size (4) + WEBP (4)
  const len = view.byteLength;

  while (offset + 8 <= len && markers.length < 64) {
    const fourcc = String.fromCharCode(
      view.getUint8(offset),
      view.getUint8(offset + 1),
      view.getUint8(offset + 2),
      view.getUint8(offset + 3)
    );
    const chunkSize = view.getUint32(offset + 4, true);
    if (fourcc === 'EXIF') hasExif = true;
    markers.push({
      marker: fourcc.trim(),
      name:
        fourcc === 'VP8 '
          ? 'VP8 Lossy Bitstream'
          : fourcc === 'VP8L'
          ? 'VP8L Lossless Bitstream'
          : fourcc === 'VP8X'
          ? 'VP8X Extended Header'
          : fourcc === 'EXIF'
          ? 'WebP EXIF Metadata'
          : fourcc === 'XMP '
          ? 'WebP XMP Metadata'
          : `RIFF Chunk (${fourcc.trim()})`,
      offset,
      length: chunkSize,
    });
    const padded = chunkSize + (chunkSize % 2);
    offset += 8 + padded;
  }

  return { markers, hasExif, hasJFIF: false, hasPhotoshop: false, dqtCount: 0 };
}

function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode image into HTML5 Canvas'));
    img.src = src;
  });
}

async function computeELA(file) {
  const originalUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(originalUrl);
    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;

    if (!width || !height) {
      throw new Error('Image has zero dimensions');
    }

    // Cap working canvas to 1200px max dimension for responsive local analysis while preserving aspect
    const maxDim = 1200;
    const scale = Math.min(1, maxDim / Math.max(width, height));
    const w = Math.max(1, Math.round(width * scale));
    const h = Math.max(1, Math.round(height * scale));

    // Canvas A: Original
    const canvasA = document.createElement('canvas');
    canvasA.width = w;
    canvasA.height = h;
    const ctxA = canvasA.getContext('2d', { willReadFrequently: true });
    ctxA.drawImage(img, 0, 0, w, h);
    const origData = ctxA.getImageData(0, 0, w, h);

    // Re-encode to JPEG at 0.90 quality
    const reencodedUrl = canvasA.toDataURL('image/jpeg', 0.90);
    const reencodedImg = await loadImageElement(reencodedUrl);

    // Canvas B: Re-encoded
    const canvasB = document.createElement('canvas');
    canvasB.width = w;
    canvasB.height = h;
    const ctxB = canvasB.getContext('2d', { willReadFrequently: true });
    ctxB.drawImage(reencodedImg, 0, 0, w, h);
    const compData = ctxB.getImageData(0, 0, w, h);

    // Canvas C: 15x Amplified Absolute Difference
    const canvasC = document.createElement('canvas');
    canvasC.width = w;
    canvasC.height = h;
    const ctxC = canvasC.getContext('2d');
    const elaImageData = ctxC.createImageData(w, h);

    const a = origData.data;
    const b = compData.data;
    const out = elaImageData.data;
    const pixelCount = w * h;
    const amplification = 15;

    let sumError = 0;
    // Track 16x16 grid block means for localized variance
    const gridCols = 16;
    const gridRows = 16;
    const blockSums = new Float64Array(gridCols * gridRows);
    const blockCounts = new Uint32Array(gridCols * gridRows);

    for (let y = 0; y < h; y++) {
      const gy = Math.min(gridRows - 1, Math.floor((y / h) * gridRows));
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const dr = Math.abs(a[idx] - b[idx]);
        const dg = Math.abs(a[idx + 1] - b[idx + 1]);
        const db = Math.abs(a[idx + 2] - b[idx + 2]);

        const pixelErr = (dr + dg + db) / 3;
        sumError += pixelErr;

        const gx = Math.min(gridCols - 1, Math.floor((x / w) * gridCols));
        const gIdx = gy * gridCols + gx;
        blockSums[gIdx] += pixelErr;
        blockCounts[gIdx] += 1;

        out[idx] = Math.min(255, dr * amplification);
        out[idx + 1] = Math.min(255, dg * amplification);
        out[idx + 2] = Math.min(255, db * amplification);
        out[idx + 3] = 255;
      }
    }

    ctxC.putImageData(elaImageData, 0, 0);
    const elaDataUrl = canvasC.toDataURL('image/png');
    const originalDataUrl = canvasA.toDataURL('image/png');

    const meanError = Number((sumError / pixelCount).toFixed(2));

    // Compute variance across spatial blocks (high variance = localized splicing/editing)
    const blockMeans = [];
    for (let i = 0; i < blockSums.length; i++) {
      if (blockCounts[i] > 0) {
        blockMeans.push(blockSums[i] / blockCounts[i]);
      }
    }
    const overallBlockMean =
      blockMeans.reduce((acc, v) => acc + v, 0) / Math.max(1, blockMeans.length);
    const variance =
      blockMeans.reduce((acc, v) => acc + Math.pow(v - overallBlockMean, 2), 0) /
      Math.max(1, blockMeans.length);
    const varianceScore = Number(Math.sqrt(variance).toFixed(2));

    return {
      width,
      height,
      elaDataUrl,
      originalDataUrl,
      meanError,
      varianceScore,
    };
  } finally {
    URL.revokeObjectURL(originalUrl);
  }
}

/**
 * Perform binary header inspection + Canvas ELA on an uploaded image File.
 * @param {File} file
 */
export async function analyzeImageFile(file) {
  if (!file) {
    throw new Error('No file provided to analyzeImageFile');
  }

  const buffer = await file.arrayBuffer();
  const view = new DataView(buffer);
  const uint8 = new Uint8Array(buffer);
  const magicHex = bytesToHex(view, 0, 12);

  let format = 'UNKNOWN';
  if (view.byteLength >= 2 && view.getUint16(0, false) === 0xffd8) {
    format = 'JPEG';
  } else if (view.byteLength >= 4 && view.getUint32(0, false) === 0x89504e47) {
    format = 'PNG';
  } else if (
    view.byteLength >= 12 &&
    String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3)) === 'RIFF' &&
    String.fromCharCode(view.getUint8(8), view.getUint8(9), view.getUint8(10), view.getUint8(11)) === 'WEBP'
  ) {
    format = 'WEBP';
  }

  let parsed = {
    markers: [],
    hasExif: false,
    hasJFIF: false,
    hasPhotoshop: false,
    dqtCount: 0,
    exifDetails: { make: null, model: null, software: null, dateTime: null, hasGps: false },
  };

  if (format === 'JPEG') {
    parsed = parseJpegMarkers(view);
  } else if (format === 'PNG') {
    parsed = parsePngChunks(view);
  } else if (format === 'WEBP') {
    parsed = parseWebpChunks(view);
  }

  const asciiStrings = extractAsciiStrings(uint8);
  if (Array.isArray(parsed.textChunks) && parsed.textChunks.length > 0) {
    asciiStrings.push(...parsed.textChunks);
  }
  const joinedStrings = asciiStrings.join('\n');
  const signatures = [];

  for (const sig of KNOWN_SIGNATURES) {
    if (sig.regex.test(joinedStrings)) {
      signatures.push(sig.name);
    }
  }

  // Check for stripped EXIF metadata
  const strippedExif = !parsed.hasExif;

  // Run HTML5 Canvas ELA
  const ela = await computeELA(file);

  const flags = [];
  if (strippedExif) {
    flags.push({
      severity: 'MEDIUM',
      code: 'STRIPPED_EXIF',
      label: 'Stripped EXIF Metadata',
      detail: 'No camera EXIF (0xFFE1 / eXIf) segment found. Common in scraped, downloaded, or social-recompressed profile photos.',
    });
  }
  const dimKey = `${ela.width}x${ela.height}`;
  const isAiDimensions = strippedExif && AI_NATIVE_DIMENSIONS.has(dimKey);
  if (isAiDimensions) {
    flags.push({
      severity: 'MEDIUM',
      code: 'AI_NATIVE_GEOMETRY',
      label: `AI-Native Dimensions (${dimKey}) + No Camera EXIF`,
      detail: 'Exact diffusion/generator grid resolution with zero camera metadata. Common in AI-generated avatars; not definitive proof alone.',
    });
  }
  if (parsed.hasPhotoshop || signatures.length > 0) {
    flags.push({
      severity: 'HIGH',
      code: 'SOFTWARE_SIGNATURE',
      label: 'Editing / AI Software Signature Detected',
      detail: `Found binary strings/markers: ${signatures.length > 0 ? signatures.join(', ') : 'APP13 Photoshop/IPTC'}`,
    });
  }
  if (ela.varianceScore >= 3.2) {
    flags.push({
      severity: 'HIGH',
      code: 'ELA_HIGH_VARIANCE',
      label: 'Localized ELA Variance Anomaly',
      detail: `Spatial error variance ${ela.varianceScore} (>= 3.2) suggests localized splicing, retouching, or composite overlays.`,
    });
  } else if (ela.varianceScore >= 1.8) {
    flags.push({
      severity: 'MEDIUM',
      code: 'ELA_MODERATE_VARIANCE',
      label: 'Moderate ELA Spatial Variance',
      detail: `Spatial error variance ${ela.varianceScore} indicates uneven compression across regions.`,
    });
  }

  let tamperRisk = 'LOW';
  if (flags.some((f) => f.severity === 'HIGH')) {
    tamperRisk = 'HIGH';
  } else if (flags.length > 0) {
    tamperRisk = 'MEDIUM';
  }

  let forensicSummary;
  if (parsed.hasPhotoshop || signatures.length > 0) {
    const sigText = signatures.length > 0 ? signatures.join(', ') : 'APP13 Photoshop/IPTC';
    forensicSummary = {
      originType: 'CONFIRMED_AI_OR_EDITED_METADATA',
      verdictTitle: `AI Generator or Editing Software Embedded (${sigText})`,
      explanation: `Binary header/chunk scan detected "${sigText}" inside the file bytes alongside ELA variance ${ela.varianceScore}.`,
      honeytrapContext:
        'High-confidence synthetic or edited asset: do not accept this photo as proof of a real identity or live selfie.',
    };
  } else if (ela.varianceScore >= 3.2) {
    forensicSummary = {
      originType: 'LOCALIZED_SPLICE_ANOMALY',
      verdictTitle: `Localized Tampering / Splice Detected (ELA Variance ${ela.varianceScore})`,
      explanation: `15x Error Level Analysis detected strong compression mismatch across 16x16 spatial blocks (variance ${ela.varianceScore} >= 3.2, mean error ${ela.meanError}).`,
      honeytrapContext:
        'Common in pasted faces, altered ID badges, doctored screenshots, and manipulated verification photos.',
    };
  } else if (strippedExif) {
    forensicSummary = {
      originType: 'STRIPPED_OR_RECOMPRESSED_ASSET',
      verdictTitle: isAiDimensions
        ? `No Camera EXIF + AI-Native Grid (${dimKey})`
        : 'Stripped EXIF Metadata (Downloaded / Recompressed)',
      explanation: isAiDimensions
        ? `No hardware camera EXIF found and pixel resolution (${dimKey}) matches standard AI diffusion output dimensions. Stripped AI images without signatures cannot be proven 100% synthetic locally.`
        : 'Hardware camera EXIF (Make, Model, Timestamp) is absent. This occurs in downloaded web avatars, AI exports with scrubbed metadata, and social-media recompressed photos.',
      honeytrapContext:
        'Catfishers routinely reuse scraped web photos or AI portraits washed through messaging apps to strip camera origin tags.',
    };
  } else {
    forensicSummary = {
      originType: 'CONSISTENT_CAMERA_ORIGINAL',
      verdictTitle: 'Camera EXIF Present + Uniform Compression Profile',
      explanation: `Camera EXIF metadata is intact and 15x ELA spatial variance (${ela.varianceScore}) shows consistent recompression across the frame.`,
      honeytrapContext:
        'Consistent with an unedited camera photo, though identity should still be corroborated against behavioral signals.',
    };
  }

  return {
    fileName: file.name,
    fileSize: file.size,
    format,
    magicHex,
    dimensions: { width: ela.width, height: ela.height },
    hasExif: parsed.hasExif,
    exifDetails: parsed.exifDetails || { make: null, model: null, software: null, dateTime: null, hasGps: false },
    hasJFIF: parsed.hasJFIF,
    hasPhotoshop: parsed.hasPhotoshop,
    dqtCount: parsed.dqtCount,
    strippedExif,
    markers: parsed.markers,
    signatures,
    flags,
    tamperRisk,
    forensicSummary,
    elaDataUrl: ela.elaDataUrl,
    originalDataUrl: ela.originalDataUrl,
    meanError: ela.meanError,
    varianceScore: ela.varianceScore,
  };
}
