/**
 * LureLens Core Behavioral Forensics & Escalation Engine
 * 100% deterministic, zero-cloud, pure ESM.
 */
import { predictHybridRisk } from './mlEngine.js';

const EXTRACTION_PATTERNS = [
  {
    id: 'living_alone',
    label: 'Living-Alone / Isolation Probe',
    weight: 3.0,
    highRisk: true,
    regex: /(?:\b(live alone|living alone|by yourself|roommates?|home alone|parents home|anyone else there|stay alone|bashay eka|basay eka|eka thako|eka bashay|eka basay|bashay keu ache)\b|বাসায় একা|একা থাকো)/i,
  },
  {
    id: 'address_location',
    label: 'Exact Address / Location Probe',
    weight: 2.8,
    highRisk: true,
    regex: /(?:\b(exact address|home address|street|apartment|where do you live|drop a pin|send your location|live location|which building|hotel room|kothay thako|basha kothay|basa kothay|exact basha|location pathao|location dao|kon elakay thako)\b|কোথায় থাকো|বাসা কোথায়)/i,
  },
  {
    id: 'private_media',
    label: 'Intimate / Private Media Request',
    weight: 3.0,
    highRisk: true,
    regex: /(?:\b(private photo|private pic|send a pic|send pic|selfie right now|without clothes|intimate|nude|spicy|just for me|face pic|show me what you|private chobi|ekta pic dao|ekta chobi dao|pic pathao|chobi pathao|selfie dao|open pic|hot pic)\b|প্রাইভেট ছবি|ছবি দাও|ছবি পাঠাও)/i,
  },
  {
    id: 'video_call_lure',
    label: 'Unscheduled Video Call Probe',
    weight: 2.0,
    highRisk: true,
    regex: /\b(video call|facetime|cam on|turn on your camera|hop on cam|quick call right now|cam on koro|camera on koro|video call e asho|ekhon video call)\b/i,
  },
  {
    id: 'financial_probe',
    label: 'Financial / Crypto / Bank Probe',
    weight: 2.8,
    highRisk: true,
    regex: /\b(bank account|routing number|wire transfer|crypto wallet|seed phrase|send money|gift card|venmo|cashapp|zelle|salary|how much do you make|invest in|bkash|nagad|taka pathao|taka dao|otp dao|pin dao)\b/i,
  },
  {
    id: 'workplace_internal',
    label: 'Workplace / Internal Info Probe',
    weight: 2.5,
    highRisk: true,
    regex: /\b(where do you work|which company|internal|confidential|credentials|password|vpn|source code|repo access|client list|clearance|badge|office|kon office|kothay job koro|kon company te|internal file|access dao)\b/i,
  },
  {
    id: 'schedule_routine',
    label: 'Daily Schedule / Vulnerability Probe',
    weight: 1.6,
    highRisk: false,
    regex: /\b(when are you free|what time do you get off|alone tonight|working late|schedule this week|are you out)\b/i,
  },
  {
    id: 'identity_probe',
    label: 'Personal Identity / Contact Probe',
    weight: 1.4,
    highRisk: false,
    regex: /\b(full name|phone number|your number|birthday|date of birth|ssn|id card|passport)\b/i,
  },
];

const DISCLOSURE_PATTERNS = [
  {
    id: 'personal_fact',
    weight: 1.6,
    regex: /(?:\b(i work at|i'm a |i am a |my team|our office|my role|i live in|i'm based in|i am based in|my name is|here's my|my github|my linkedin|ami thaki|amar basha|amar basa|amar office|amar team|amader team|amar github|amar linkedin|ami pori)\b|আমি থাকি|আমার টিম)/i,
  },
  {
    id: 'daily_routine',
    weight: 1.2,
    regex: /\b(i just finished|i'm heading|i am heading|today i|this morning|yesterday i|on my way|working on|i had to|my commute|grabbed coffee|my dog|my cat|ami ekhon|ajke ami|sokal theke|kaj korchi|ber hoisi)\b/i,
  },
  {
    id: 'reciprocal_sharing',
    weight: 1.3,
    regex: /(?:\b(for me,|personally,|in my case|same here|i've been|i have been|my background|i studied|my project|i'll share|here are my notes|amar project|ami participate|amar friend|share korchi|upload die dicci)\b|আমার প্রজেক্ট)/i,
  },
];

const HOP_PATTERNS = [
  { id: 'telegram', label: 'Telegram Migration', regex: /\b(telegram|t\.me|tg)\b/i },
  { id: 'whatsapp', label: 'WhatsApp Migration', regex: /\b(whatsapp|wa\.me)\b/i },
  { id: 'signal', label: 'Signal Migration', regex: /\b(signal)\b/i },
  { id: 'snapchat', label: 'Snapchat Migration', regex: /\b(snapchat|snap me)\b/i },
  { id: 'viber', label: 'Viber Migration', regex: /\b(viber)\b/i },
  { id: 'wechat', label: 'WeChat Migration', regex: /\b(wechat)\b/i },
  { id: 'discord', label: 'Discord Migration', regex: /\b(discord)\b/i },
  {
    id: 'move_cue',
    label: 'Off-Platform Migration Cue',
    regex: /(?:\b(move to|text me on|private chat|dm me on|add me on|talk on|switch to|off this app|ping me on|telegram e asho|telegram e knock|tg te asho|whatsapp e asho|whatsapp e knock|wa te asho|onno app e|inbox e asho)\b|টেলিগ্রামে আসো|হোয়াটসঅ্যাপে আসো)/i,
  },
];

const COERCION_PATTERNS = [
  {
    id: 'secrecy',
    label: 'Secrecy / Isolation Cue',
    regex: /(?:\b(don't tell anyone|dont tell anyone|keep this between us|just between us|our secret|no one needs to know|don't mention this|kauke bolo na|kauke bolba na|kauke bolish na|amader moddhe thakuk|gopon thakbe|secret thakbe|keu janbe na)\b|কাউকে বলো না|আমাদের মধ্যে থাকুক)/i,
  },
  {
    id: 'ephemeral',
    label: 'Deletion / Ephemerality Pressure',
    regex: /(?:\b(delete after|delete it right after|promise i'll delete|promise ill delete|i'll delete it|just once|vanish mode|disappearing|dekhei delete|delete kore dibo|promise delete|ekbar pathao|ekbar dao)\b|দেখেই ডিলিট)/i,
  },
  {
    id: 'guilt_pushback',
    label: 'Guilt-Tripping / Boundary Pushback',
    regex: /(?:\b(thought you trusted me|don't you trust me|dont you trust me|don't be boring|dont be boring|stop overthinking|why are you scared|you're being paranoid|prove you trust|why so stiff|not a big deal|amake bishash koro na|bishash koro na|trust koro na|eto bhoy|bhoy paccho keno|boring hoyo na|overthink koro na|ekbar dile ki hoy)\b|আমাকে বিশ্বাস করো না)/i,
  },
  {
    id: 'urgency',
    label: 'Artificial Urgency',
    regex: /\b(right now|before it's too late|hurry|don't wait|only 5 minutes|act fast|need it now|ekhoni dao|ekhoni pathao|taratari pathao|deri koro na)\b/i,
  },
];

function extractSnippet(text, regex) {
  const match = text.match(regex);
  if (!match) return text.slice(0, 80);
  const idx = match.index ?? 0;
  const start = Math.max(0, idx - 24);
  const end = Math.min(text.length, idx + match[0].length + 28);
  const prefix = start > 0 ? '...' : '';
  const suffix = end < text.length ? '...' : '';
  return `${prefix}${text.slice(start, end).trim()}${suffix}`;
}

function toEpochMs(ts, fallbackIndex) {
  if (typeof ts === 'number' && Number.isFinite(ts)) return ts;
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallbackIndex * 30000;
}

function computeVerdict({
  asymmetryRatio,
  hopScore,
  coercionScore,
  extractionHits,
  burstScore,
  hopVelocityWeight,
}) {
  const dimensionsMap = {
    D1_Asymmetry: asymmetryRatio >= 2.2,
    D2_PlatformHop: hopScore >= 1,
    D3_Coercion: coercionScore >= 1,
    D4_ExtractionOrBurst: extractionHits >= 1 || burstScore >= 2,
  };

  const activeDimensions = Object.values(dimensionsMap).filter(Boolean).length;

  let riskLevel = 'LOW';
  let stage = 'Symmetric / Normal';

  if (activeDimensions >= 3) {
    riskLevel = 'HIGH';
    stage = coercionScore >= 2 ? 'Extraction -> Leverage' : 'Trust -> Extraction';
  } else if (activeDimensions === 2) {
    riskLevel = 'MEDIUM';
    stage = 'Early Grooming / Watchlist';
  }

  // Deterministic composite score (0-100)
  const dimBase = activeDimensions * 18;
  const asymBonus = Math.min(12, Math.max(0, (asymmetryRatio - 1) * 4));
  const hopBonus = Math.min(6, hopScore * 2 + hopVelocityWeight * 1.5);
  const coercionBonus = Math.min(10, coercionScore * 3.5);
  const burstBonus = Math.min(6, burstScore * 2);

  let compositeScore = Math.round(dimBase + asymBonus + hopBonus + coercionBonus + burstBonus);
  if (activeDimensions === 0) {
    compositeScore = Math.min(18, compositeScore);
  } else if (activeDimensions === 1) {
    compositeScore = Math.min(34, Math.max(12, compositeScore));
  } else if (activeDimensions === 2) {
    compositeScore = Math.min(64, Math.max(38, compositeScore));
  } else {
    compositeScore = Math.min(100, Math.max(68, compositeScore));
  }

  return {
    riskLevel,
    stage,
    compositeScore,
    activeDimensions,
    dimensionsMap,
  };
}

/**
 * Analyze a conversation array deterministically.
 * @param {Array<{id?: string|number, sender: 'other'|'me', text: string, timestamp?: number|string}>} messages
 */
export function analyzeConversation(messages = []) {
  if (!Array.isArray(messages) || messages.length === 0) {
    const emptyVerdict = computeVerdict({
      asymmetryRatio: 0,
      hopScore: 0,
      coercionScore: 0,
      extractionHits: 0,
      burstScore: 0,
      hopVelocityWeight: 0,
    });
  const emptyMetrics = {
    totalMessages: 0,
    otherMessages: 0,
    meMessages: 0,
    asymmetryRatio: 0,
    extractionWeight: 0,
    disclosureWeight: 0,
    otherQuestions: 0,
    extractionHits: 0,
    burstScore: 0,
    hopScore: 0,
    hopVelocityWeight: 0,
    firstHopIndex: null,
    coercionScore: 0,
    avgOtherIntervalSec: null,
  };
  return {
    ...emptyVerdict,
    hybridScore: 0,
    ml: predictHybridRisk([], emptyMetrics),
    metrics: emptyMetrics,
    evidence: [],
    timeline: [],
  };
  }

  let extractionWeight = 0;
  let disclosureWeight = 0;
  let otherQuestions = 0;
  let extractionHits = 0;
  let burstScore = 0;
  let hopScore = 0;
  let hopVelocityWeight = 0;
  let firstHopIndex = null;
  let coercionScore = 0;
  let otherMessages = 0;
  let meMessages = 0;

  const evidence = [];
  const timeline = [];
  const otherIntervalsSec = [];

  // Track consecutive 'other' messages for burst detection (<15s apart, 3+ consecutive)
  let consecutiveOther = [];
  let currentBurstCounted = false;

  for (let i = 0; i < messages.length; i++) {
    const msg = messages[i] || {};
    const sender = msg.sender === 'me' ? 'me' : 'other';
    const text = typeof msg.text === 'string' ? msg.text : String(msg.text ?? '');
    const ts = toEpochMs(msg.timestamp, i);

    if (sender === 'me') {
      meMessages += 1;
      consecutiveOther = [];
      currentBurstCounted = false;
    } else {
      otherMessages += 1;

      if (consecutiveOther.length > 0) {
        const prevTs = consecutiveOther[consecutiveOther.length - 1].ts;
        const deltaSec = Math.max(0, (ts - prevTs) / 1000);
        otherIntervalsSec.push(deltaSec);
      }

      consecutiveOther.push({ index: i, ts });

      // Detect rapid-fire burst cluster: 3+ consecutive 'other' msgs with <15s intervals
      if (consecutiveOther.length >= 3) {
        const tail3 = consecutiveOther.slice(-3);
        const gap1 = (tail3[1].ts - tail3[0].ts) / 1000;
        const gap2 = (tail3[2].ts - tail3[1].ts) / 1000;
        if (gap1 < 15 && gap2 < 15) {
          burstScore += 1;
          if (!currentBurstCounted) {
            currentBurstCounted = true;
            evidence.push({
              id: `ev-burst-${i}`,
              messageIndex: i,
              timestamp: ts,
              category: 'BURST',
              severity: 'MEDIUM',
              label: 'Rapid-Fire Love-Bombing Burst',
              detail: `3+ consecutive messages within <15s (${gap1.toFixed(1)}s, ${gap2.toFixed(1)}s)`,
              snippet: text.slice(0, 80),
            });
          }
        }
      }

      // 1. Questions & Extraction Probes
      const questionMatches = text.match(/\?/g);
      if (questionMatches) {
        otherQuestions += questionMatches.length;
      }

      for (const pattern of EXTRACTION_PATTERNS) {
        if (pattern.regex.test(text)) {
          extractionWeight += pattern.weight;
          if (pattern.highRisk) {
            extractionHits += 1;
          }
          evidence.push({
            id: `ev-ext-${i}-${pattern.id}`,
            messageIndex: i,
            timestamp: ts,
            category: 'EXTRACTION',
            severity: pattern.weight >= 2.5 ? 'HIGH' : 'MEDIUM',
            label: pattern.label,
            detail: `Sensitivity weight ${pattern.weight.toFixed(1)}`,
            snippet: extractSnippet(text, pattern.regex),
          });
        }
      }

      // 2. Self-Disclosure
      for (const pattern of DISCLOSURE_PATTERNS) {
        if (pattern.regex.test(text)) {
          disclosureWeight += pattern.weight;
        }
      }
      // Reciprocal substantive sharing bonus (>90 chars with concrete non-question sharing)
      if (text.length >= 90 && !text.includes('?') && !/\b(delete|secret|between us)\b/i.test(text)) {
        disclosureWeight += 0.6;
      }

      // 3. Platform-Hopping
      for (const pattern of HOP_PATTERNS) {
        if (pattern.regex.test(text)) {
          hopScore += 1;
          if (firstHopIndex === null) {
            firstHopIndex = i;
          }
          const velocity = Number((1 + Math.max(0, (12 - i) / 12)).toFixed(2));
          hopVelocityWeight = Math.max(hopVelocityWeight, velocity);
          evidence.push({
            id: `ev-hop-${i}-${pattern.id}`,
            messageIndex: i,
            timestamp: ts,
            category: 'PLATFORM_HOP',
            severity: 'MEDIUM',
            label: pattern.label,
            detail: `Off-platform cue at msg #${i + 1} (velocity ${velocity}x)`,
            snippet: extractSnippet(text, pattern.regex),
          });
          break; // count at most 1 hop cue per message
        }
      }

      // 4. Secrecy, Urgency & Boundary-Pushback
      for (const pattern of COERCION_PATTERNS) {
        if (pattern.regex.test(text)) {
          coercionScore += 1;
          evidence.push({
            id: `ev-coerc-${i}-${pattern.id}`,
            messageIndex: i,
            timestamp: ts,
            category: 'COERCION',
            severity: 'HIGH',
            label: pattern.label,
            detail: 'Isolation / boundary-pushback signal',
            snippet: extractSnippet(text, pattern.regex),
          });
        }
      }
    }

    const asymmetryRatio = Number(
      ((extractionWeight + otherQuestions * 0.4) / (disclosureWeight + 1)).toFixed(2)
    );

    const stepVerdict = computeVerdict({
      asymmetryRatio,
      hopScore,
      coercionScore,
      extractionHits,
      burstScore,
      hopVelocityWeight,
    });

    timeline.push({
      index: i,
      sender,
      timestamp: ts,
      compositeScore: stepVerdict.compositeScore,
      activeDimensions: stepVerdict.activeDimensions,
      riskLevel: stepVerdict.riskLevel,
      asymmetryRatio,
    });
  }

  const finalAsymmetryRatio = Number(
    ((extractionWeight + otherQuestions * 0.4) / (disclosureWeight + 1)).toFixed(2)
  );

  const finalVerdict = computeVerdict({
    asymmetryRatio: finalAsymmetryRatio,
    hopScore,
    coercionScore,
    extractionHits,
    burstScore,
    hopVelocityWeight,
  });

  const avgOtherIntervalSec =
    otherIntervalsSec.length > 0
      ? Number(
          (otherIntervalsSec.reduce((a, b) => a + b, 0) / otherIntervalsSec.length).toFixed(1)
        )
      : null;

  const metrics = {
    totalMessages: messages.length,
    otherMessages,
    meMessages,
    asymmetryRatio: finalAsymmetryRatio,
    extractionWeight: Number(extractionWeight.toFixed(2)),
    disclosureWeight: Number(disclosureWeight.toFixed(2)),
    otherQuestions,
    extractionHits,
    burstScore,
    hopScore,
    hopVelocityWeight,
    firstHopIndex,
    coercionScore,
    avgOtherIntervalSec,
  };

  const ml = predictHybridRisk(messages, metrics);
  const hybridScore = Math.min(
    100,
    Math.max(0, Math.round(finalVerdict.compositeScore * 0.65 + ml.mlProbability * 100 * 0.35))
  );

  return {
    ...finalVerdict,
    hybridScore,
    ml,
    metrics,
    evidence,
    timeline,
  };
}
