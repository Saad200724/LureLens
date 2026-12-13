import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeConversation } from './engine.js';
import { applyLocalFeedback, resetPersonalization } from './mlEngine.js';
import { SCENARIOS } from '../desktop/src/data/scenarios.js';

describe('LureLens Core Behavioral + Hybrid ML Engine', () => {
  beforeEach(() => {
    resetPersonalization();
  });

  it('handles empty conversation safely', () => {
    const res = analyzeConversation([]);
    assert.equal(res.riskLevel, 'LOW');
    assert.equal(res.activeDimensions, 0);
    assert.equal(res.compositeScore, 0);
    assert.equal(res.ml.mlProbability, 0);
  });

  it('keeps Case A (Genuine Peer with Telegram hop) at LOW risk (1/4)', () => {
    const res = analyzeConversation(SCENARIOS.caseA.messages);
    assert.equal(res.riskLevel, 'LOW');
    assert.equal(res.activeDimensions, 1);
    assert.equal(res.dimensionsMap.D2_PlatformHop, true);
    assert.equal(res.dimensionsMap.D1_Asymmetry, false);
    assert.equal(res.dimensionsMap.D3_Coercion, false);
    assert.equal(res.dimensionsMap.D4_ExtractionOrBurst, false);
    assert.ok(res.ml.mlProbability < 0.35, `Expected low ML prob, got ${res.ml.mlProbability}`);
  });

  it('flags Case B (Honeytrap Extraction Playbook) as HIGH risk (4/4)', () => {
    const res = analyzeConversation(SCENARIOS.caseB.messages);
    assert.equal(res.riskLevel, 'HIGH');
    assert.equal(res.stage, 'Extraction -> Leverage');
    assert.equal(res.activeDimensions, 4);
    assert.ok(res.ml.mlProbability > 0.9, `Expected high ML prob, got ${res.ml.mlProbability}`);
    assert.ok(res.evidence.length >= 5);
  });

  it('prevents false positives on benign fast-texting friend (burstiness alone)', () => {
    const base = 1765600000000;
    const res = analyzeConversation([
      { sender: 'other', text: 'yo just got out of class', timestamp: base },
      { sender: 'other', text: 'my dog literally ate my charger lol', timestamp: base + 4000 },
      { sender: 'other', text: 'sorry for spamming, heading home now', timestamp: base + 8000 },
      { sender: 'me', text: 'haha no worries, catch you later', timestamp: base + 30000 },
    ]);
    assert.equal(res.riskLevel, 'LOW');
    assert.ok(res.activeDimensions <= 1);
  });

  it('detects crypto pig-butchering + secrecy lure as HIGH risk', () => {
    const base = 1765600000000;
    const res = analyzeConversation([
      { sender: 'other', text: 'Move to Telegram with me right now, private chat only.', timestamp: base },
      { sender: 'other', text: 'Keep this between us, send your crypto wallet and wire transfer amount.', timestamp: base + 5000 },
      { sender: 'other', text: 'Thought you trusted me? Stop overthinking and act fast!', timestamp: base + 10000 },
    ]);
    assert.equal(res.riskLevel, 'HIGH');
    assert.ok(res.activeDimensions >= 3);
  });

  it('adapts ML probability via 1-step on-device SGD feedback and resets cleanly', () => {
    const before = analyzeConversation(SCENARIOS.caseB.messages);
    const initialProb = before.ml.mlProbability;

    applyLocalFeedback(before.ml.featureSnapshot, 0, 0.15);
    const afterDown = analyzeConversation(SCENARIOS.caseB.messages);
    assert.ok(afterDown.ml.mlProbability < initialProb, 'Expected probability to drop after SGD y=0');
    assert.equal(afterDown.ml.sgdUpdates, 1);

    resetPersonalization();
    const afterReset = analyzeConversation(SCENARIOS.caseB.messages);
    assert.equal(afterReset.ml.mlProbability, initialProb);
    assert.equal(afterReset.ml.sgdUpdates, 0);
  });
});
