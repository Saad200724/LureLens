import modelWeights from './model_weights.json' with { type: 'json' };

const STORAGE_KEY = 'lurelens_sgd_delta_v1';

let memoryDelta = null;

function createEmptyDelta() {
  return {
    updateCount: 0,
    biasDelta: 0,
    tokenDeltas: {},
    behavioralDeltas: {},
  };
}

function loadDelta() {
  if (memoryDelta) return memoryDelta;
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        memoryDelta = {
          updateCount: Number(parsed.updateCount) || 0,
          biasDelta: Number(parsed.biasDelta) || 0,
          tokenDeltas: parsed.tokenDeltas && typeof parsed.tokenDeltas === 'object' ? parsed.tokenDeltas : {},
          behavioralDeltas:
            parsed.behavioralDeltas && typeof parsed.behavioralDeltas === 'object' ? parsed.behavioralDeltas : {},
        };
        return memoryDelta;
      }
    }
  } catch {
    // Ignore storage read errors in restricted contexts
  }
  memoryDelta = createEmptyDelta();
  return memoryDelta;
}

function saveDelta(delta) {
  memoryDelta = delta;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(delta));
    }
  } catch {
    // Ignore storage write errors
  }
}

function sigmoid(z) {
  if (z > 30) return 1;
  if (z < -30) return 0;
  return 1 / (1 + Math.exp(-z));
}

function tokenize(text) {
  const matches = text.toLowerCase().match(/\b[a-z'][a-z']+\b/g);
  return matches || [];
}

function buildTfidfVector(text) {
  const { vocab, idf } = modelWeights;
  const tokens = tokenize(text);
  if (tokens.length === 0) return { vector: {}, indexToToken: {} };

  const counts = Object.create(null);
  const indexToToken = Object.create(null);

  for (let i = 0; i < tokens.length; i++) {
    const uni = tokens[i];
    if (Object.prototype.hasOwnProperty.call(vocab, uni)) {
      const idx = vocab[uni];
      counts[idx] = (counts[idx] || 0) + 1;
      indexToToken[idx] = uni;
    }
    if (i + 1 < tokens.length) {
      const bi = `${uni} ${tokens[i + 1]}`;
      if (Object.prototype.hasOwnProperty.call(vocab, bi)) {
        const idx = vocab[bi];
        counts[idx] = (counts[idx] || 0) + 1;
        indexToToken[idx] = bi;
      }
    }
  }

  const rawWeights = Object.create(null);
  let normSq = 0;

  for (const [idxStr, tf] of Object.entries(counts)) {
    const idx = Number(idxStr);
    const sublinearTf = 1 + Math.log(tf);
    const w = sublinearTf * (idf[idx] || 1);
    rawWeights[idx] = w;
    normSq += w * w;
  }

  const norm = Math.sqrt(normSq) || 1;
  const vector = Object.create(null);
  for (const [idxStr, w] of Object.entries(rawWeights)) {
    vector[idxStr] = w / norm;
  }

  return { vector, indexToToken };
}

/**
 * Run 100% offline Domain-Transfer TF-IDF + Behavioral Logistic Regression inference.
 */
export function predictHybridRisk(messages = [], metrics = {}) {
  const delta = loadDelta();
  const otherText = (messages || [])
    .filter((m) => m && m.sender !== 'me')
    .map((m) => m.text || '')
    .join(' ');

  if (!otherText.trim()) {
    return {
      mlProbability: 0,
      lexicalLogit: 0,
      behavioralLogit: 0,
      attributions: [],
      featureSnapshot: null,
      sgdUpdates: delta.updateCount,
    };
  }

  const { vector, indexToToken } = buildTfidfVector(otherText);
  const { tokenWeights, behavioralWeights, bias } = modelWeights;

  let lexicalLogit = 0;
  const rawContribs = [];

  for (const [idxStr, val] of Object.entries(vector)) {
    const idx = Number(idxStr);
    const w = (tokenWeights[idx] || 0) + (delta.tokenDeltas[idxStr] || 0);
    const contrib = w * val;
    lexicalLogit += contrib;
    if (Math.abs(contrib) >= 0.04) {
      rawContribs.push({
        label: `N-gram "${indexToToken[idx]}"`,
        type: 'LEXICAL',
        raw: contrib,
      });
    }
  }

  const behavioralFeatures = {
    asymmetryRatio: Math.min(5, Number(metrics.asymmetryRatio) || 0) * 0.45,
    burstScore: Math.min(4, Number(metrics.burstScore) || 0) * 0.45,
    hopScore: Math.min(3, Number(metrics.hopScore) || 0) * 0.35,
    coercionScore: Math.min(5, Number(metrics.coercionScore) || 0) * 0.55,
    disclosureRelief: Math.min(5, Number(metrics.disclosureWeight) || 0) * 0.4,
  };

  const behavioralLabels = {
    asymmetryRatio: 'Information Asymmetry',
    burstScore: 'Rapid Burstiness',
    hopScore: 'Platform-Hopping',
    coercionScore: 'Secrecy / Coercion',
    disclosureRelief: 'Reciprocal Disclosure',
  };

  let behavioralLogit = 0;
  for (const [key, val] of Object.entries(behavioralFeatures)) {
    if (val === 0) continue;
    const w = (behavioralWeights[key] || 0) + (delta.behavioralDeltas[key] || 0);
    const contrib = w * val;
    behavioralLogit += contrib;
    if (Math.abs(contrib) >= 0.04) {
      rawContribs.push({
        label: behavioralLabels[key] || key,
        type: 'BEHAVIORAL',
        raw: contrib,
      });
    }
  }

  const totalLogit = (bias || 0) + delta.biasDelta + lexicalLogit + behavioralLogit;
  const mlProbability = Number(sigmoid(totalLogit).toFixed(4));

  const totalAbs = rawContribs.reduce((acc, c) => acc + Math.abs(c.raw), 0) || 1;
  const attributions = rawContribs
    .sort((a, b) => Math.abs(b.raw) - Math.abs(a.raw))
    .slice(0, 5)
    .map((c) => ({
      label: c.label,
      type: c.type,
      impactPct: Math.round((c.raw / totalAbs) * 100),
      raw: Number(c.raw.toFixed(3)),
    }));

  return {
    mlProbability,
    lexicalLogit: Number(lexicalLogit.toFixed(3)),
    behavioralLogit: Number(behavioralLogit.toFixed(3)),
    attributions,
    featureSnapshot: {
      prediction: mlProbability,
      tfidf: vector,
      behavioral: behavioralFeatures,
    },
    sgdUpdates: delta.updateCount,
  };
}

/**
 * 1-step On-Device Stochastic Gradient Descent (SGD) Personalization.
 * w_i = w_i - lr * (pred - y) * x_i
 * @param {object} features - featureSnapshot from predictHybridRisk
 * @param {0|1} label - 0 = Normal Friend, 1 = Confirm Manipulation
 * @param {number} learningRate
 */
export function applyLocalFeedback(features, label, learningRate = 0.15) {
  if (!features) return loadDelta();
  const delta = loadDelta();
  const pred = Number(features.prediction) || 0.5;
  const error = pred - (label === 1 ? 1 : 0);

  delta.biasDelta = Number((delta.biasDelta - learningRate * error * 2.0).toFixed(5));

  if (features.tfidf) {
    for (const [idxStr, val] of Object.entries(features.tfidf)) {
      const prev = delta.tokenDeltas[idxStr] || 0;
      delta.tokenDeltas[idxStr] = Number((prev - learningRate * error * val * 2.5).toFixed(5));
    }
  }

  if (features.behavioral) {
    for (const [key, val] of Object.entries(features.behavioral)) {
      const prev = delta.behavioralDeltas[key] || 0;
      delta.behavioralDeltas[key] = Number((prev - learningRate * error * val * 1.5).toFixed(5));
    }
  }

  delta.updateCount += 1;
  saveDelta(delta);
  return { ...delta };
}

export function resetPersonalization() {
  const fresh = createEmptyDelta();
  saveDelta(fresh);
  return fresh;
}

export function getPersonalizationState() {
  const delta = loadDelta();
  return {
    updateCount: delta.updateCount,
    biasDelta: delta.biasDelta,
    metadata: modelWeights.metadata || null,
  };
}
