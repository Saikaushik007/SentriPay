import { describe, it } from 'node:test';
import assert from 'node:assert';
import { computeAgentBaseline, computeVelocityWindows, evaluateRiskV2 } from './riskScoringV2';

describe('Risk Scoring v2', () => {
  const now = Date.now();
  const history = [
    { amount: 20, merchant: 'OpenAI API', createdAt: new Date(now - 30 * 60_000) },
    { amount: 25, merchant: 'OpenAI API', createdAt: new Date(now - 2 * 3600_000) },
    { amount: 30, merchant: 'AWS Compute', createdAt: new Date(now - 10 * 3600_000) },
    { amount: 22, merchant: 'OpenAI API', createdAt: new Date(now - 2 * 86400_000) },
  ];

  it('1. Computes median, p90, and typical merchants from history', () => {
    const baseline = computeAgentBaseline(history);
    assert.strictEqual(baseline.sampleSize, 4);
    assert.strictEqual(baseline.medianAmount, 23.5);
    assert.ok(baseline.typicalMerchants.includes('OpenAI API'));
  });

  it('2. Computes 1h, 6h, 24h, and 7d velocity windows accurately', () => {
    const vel = computeVelocityWindows(history, now);
    assert.strictEqual(vel.w1h.count, 1);
    assert.strictEqual(vel.w6h.count, 2);
    assert.strictEqual(vel.w24h.count, 3);
    assert.strictEqual(vel.w7d.count, 4);
  });

  it('3. Produces named factor breakdown for anomalous amount and new merchant', () => {
    const baseline = computeAgentBaseline(history);
    const vel = computeVelocityWindows(history, now);
    const res = evaluateRiskV2(
      { amount: 250, merchant: 'Unknown Vendor' },
      baseline,
      vel
    );
    assert.ok(res.score > 40);
    assert.ok(res.breakdown.some(b => b.factor === 'amount_spike'));
    assert.ok(res.breakdown.some(b => b.factor === 'new_merchant'));
  });

  it('4. Keeps score low for normal in-baseline transaction', () => {
    const baseline = computeAgentBaseline(history);
    const vel = computeVelocityWindows(history, now);
    const res = evaluateRiskV2(
      { amount: 24, merchant: 'OpenAI API', timestamp: new Date(now - 30 * 60_000) },
      baseline,
      vel
    );
    assert.ok(res.score <= 25);
    assert.ok(res.breakdown.some(b => b.factor === 'amount_normal'));
  });
});
