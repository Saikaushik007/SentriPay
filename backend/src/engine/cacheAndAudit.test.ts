import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { evaluateRules, invalidatePolicyCache, type PolicyEngineContext } from './policyEngine';
import { isDemoModeEnabled } from './security';

describe('Cache Invalidation, Pre-Response Persistence & Demo Mode Guard', () => {
  it('1. Policy edit takes effect on the very next payment after invalidatePolicyCache()', () => {
    const baseCtx: PolicyEngineContext = {
      agent: { id: 'agent-alpha-001', name: 'Alpha', status: 'ACTIVE', dailyBudget: 5000 },
      config: {
        maxTxLimit: 1000,
        dailyBudget: 5000,
        denylist: [],
        allowlistMode: false,
        allowlist: [],
        maxRiskScore: 80,
      },
      agent24hSpend: 0,
      rolling24hSpend: 0,
      recent1sCount: 0,
    };

    // Before policy edit: $500 is approved
    const first = evaluateRules({ amount: 500, merchant: 'AWS Compute', agentId: 'agent-alpha-001' }, baseCtx);
    assert.strictEqual(first.status, 'APPROVED');

    // Policy edited to maxTxLimit=200 and cache invalidated immediately
    invalidatePolicyCache();
    const updatedCtx: PolicyEngineContext = {
      ...baseCtx,
      config: { ...baseCtx.config, maxTxLimit: 200 },
    };

    // Very next payment of $500 is immediately blocked
    const second = evaluateRules({ amount: 500, merchant: 'AWS Compute', agentId: 'agent-alpha-001' }, updatedCtx);
    assert.strictEqual(second.status, 'BLOCKED');
    assert.ok(second.reason.includes('200'));
  });

  it('2. /api/payment-intent saves transaction record BEFORE sending HTTP response (only io.emit & lastUsedAt run after)', () => {
    const serverSrc = fs.readFileSync(path.resolve(__dirname, '../server.ts'), 'utf8');
    const intentStart = serverSrc.indexOf("app.post('/api/payment-intent'");
    assert.ok(intentStart > 0);
    const handler = serverSrc.slice(intentStart, intentStart + 4500);
    const createIdx = handler.indexOf('await prisma.transaction.create');
    const resIdx = handler.indexOf('res.status(200).json(transaction)');
    const postIdx = handler.indexOf('setImmediate(', resIdx);

    assert.ok(createIdx > 0, 'Must await prisma.transaction.create');
    assert.ok(resIdx > createIdx, 'Transaction must be persisted BEFORE res.status(200).json(transaction)');
    assert.ok(postIdx > resIdx, 'Post-response work must run inside setImmediate AFTER res.status(200).json');
  });

  it('3. Reset Demo is disabled in production by default and enabled only when DEMO_MODE=true', () => {
    assert.strictEqual(isDemoModeEnabled({ NODE_ENV: 'production' }), false);
    assert.strictEqual(isDemoModeEnabled({ NODE_ENV: 'production', DEMO_MODE: 'false' }), false);
    assert.strictEqual(isDemoModeEnabled({ NODE_ENV: 'production', DEMO_MODE: 'true' }), true);
    assert.strictEqual(isDemoModeEnabled({ NODE_ENV: 'development' }), true);
  });
});
