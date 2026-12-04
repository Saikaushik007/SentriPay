import { describe, it } from 'node:test';
import assert from 'node:assert';
import { LatencyTracker, validateProductionSecrets } from './security';

describe('Security & Latency Metrics', () => {
  it('1. Computes p50, p95, p99, and avg decision latencies accurately', () => {
    const tracker = new LatencyTracker(100);
    for (let i = 1; i <= 100; i++) tracker.record(i);
    const stats = tracker.getStats();
    assert.strictEqual(stats.count, 100);
    assert.strictEqual(stats.p50Ms, 51);
    assert.strictEqual(stats.p95Ms, 96);
    assert.strictEqual(stats.p99Ms, 100);
    assert.strictEqual(stats.avgMs, 50.5);
  });

  it('2. Returns zeros when empty', () => {
    const tracker = new LatencyTracker(10);
    assert.deepStrictEqual(tracker.getStats(), { count: 0, p50Ms: 0, p95Ms: 0, p99Ms: 0, avgMs: 0 });
  });

  it('3. Refuses to start in production without SESSION_SECRET and SIGNING_SECRET (>= 32 chars)', () => {
    assert.throws(
      () => validateProductionSecrets({ NODE_ENV: 'production' }),
      /Refusing to start in production/
    );
    assert.throws(
      () => validateProductionSecrets({ NODE_ENV: 'production', SESSION_SECRET: 'short', SIGNING_SECRET: 'short' }),
      /Refusing to start in production/
    );
    const ok = validateProductionSecrets({
      NODE_ENV: 'production',
      SESSION_SECRET: 'a'.repeat(32),
      SIGNING_SECRET: 'b'.repeat(32),
    });
    assert.strictEqual(ok.ok, true);
  });
});
