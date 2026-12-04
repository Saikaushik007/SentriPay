/**
 * SentriPay Payment Endpoint Load Test (Phase T)
 * Runs N concurrent /api/simulate requests and prints throughput + p50/p95/p99 latency.
 * Usage: npx tsx backend/scripts/load-test.ts
 */
const BASE = process.env.LOAD_TEST_URL || 'http://localhost:3001';
const TOTAL = Number(process.env.LOAD_TEST_COUNT || 50);
const CONCURRENCY = Number(process.env.LOAD_TEST_CONCURRENCY || 10);

async function run() {
  const latencies: number[] = [];
  let ok = 0;
  let failed = 0;
  const startAll = Date.now();

  async function worker(count: number) {
    for (let i = 0; i < count; i++) {
      const t0 = Date.now();
      try {
        const res = await fetch(`${BASE}/api/simulate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ amount: 25 + (i % 50), merchant: 'AWS Compute', agentId: 'agent-alpha-001' }),
        });
        if (res.ok) ok++;
        else failed++;
      } catch {
        failed++;
      }
      latencies.push(Date.now() - t0);
    }
  }

  const perWorker = Math.ceil(TOTAL / CONCURRENCY);
  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker(perWorker)));

  latencies.sort((a, b) => a - b);
  const pct = (p: number) => latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * p))] || 0;
  const totalSec = (Date.now() - startAll) / 1000;

  console.log(JSON.stringify({
    endpoint: `${BASE}/api/simulate`,
    totalRequests: ok + failed,
    ok,
    failed,
    durationSeconds: Math.round(totalSec * 100) / 100,
    rps: Math.round(((ok + failed) / totalSec) * 10) / 10,
    p50Ms: pct(0.5),
    p95Ms: pct(0.95),
    p99Ms: pct(0.99),
  }, null, 2));
}

run();
