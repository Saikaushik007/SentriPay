import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  signMandatePayload,
  verifyMandateRecord,
  IntentMandatePayload,
  StoredMandate
} from './mandates';

function createTestMandate(overrides: Partial<IntentMandatePayload> = {}): StoredMandate {
  const now = new Date();
  const payload: IntentMandatePayload = {
    mandateId: 'mnd_test_001',
    agentId: 'agent-alpha-001',
    maxTxLimit: 1000,
    dailyBudget: 2000,
    allowedMerchants: [],
    allowedDomains: [],
    validFrom: new Date(now.getTime() - 60_000).toISOString(),
    expiresAt: new Date(now.getTime() + 3600_000).toISOString(),
    ...overrides
  };
  const { publicKey, signature, algorithm } = signMandatePayload(payload);
  return {
    id: payload.mandateId,
    agentId: payload.agentId,
    publicKey,
    algorithm,
    mandate: payload,
    signature,
    status: 'ACTIVE',
    issuedAt: now,
    expiresAt: payload.expiresAt,
    revokedAt: null
  };
}

describe('Signed Intent Mandates (Ed25519)', () => {
  it('1. Verifies valid Ed25519 signed mandate', () => {
    const record = createTestMandate();
    const res = verifyMandateRecord(record, {
      amount: 250,
      merchant: 'AWS Compute',
      agentId: 'agent-alpha-001'
    });
    assert.strictEqual(res.valid, true);
    assert.strictEqual(res.evaluation.passed, true);
  });

  it('2. Blocks when mandate is missing', () => {
    const res = verifyMandateRecord(null, {
      amount: 50,
      merchant: 'AWS Compute',
      agentId: 'agent-alpha-001'
    });
    assert.strictEqual(res.valid, false);
    assert.match(res.reason, /Intent Mandate missing/);
  });

  it('3. Blocks when mandate is revoked', () => {
    const record = createTestMandate();
    record.status = 'REVOKED';
    const res = verifyMandateRecord(record, {
      amount: 50,
      merchant: 'AWS Compute',
      agentId: 'agent-alpha-001'
    });
    assert.strictEqual(res.valid, false);
    assert.match(res.reason, /revoked/);
  });

  it('4. Blocks when mandate is expired', () => {
    const past = new Date(Date.now() - 3600_000).toISOString();
    const record = createTestMandate({ expiresAt: past });
    const res = verifyMandateRecord(record, {
      amount: 50,
      merchant: 'AWS Compute',
      agentId: 'agent-alpha-001'
    });
    assert.strictEqual(res.valid, false);
    assert.match(res.reason, /expired/);
  });

  it('5. Blocks when mandate payload is tampered after signing', () => {
    const record = createTestMandate({ maxTxLimit: 500 });
    // Attacker tampers with maxTxLimit without valid private key
    record.mandate = { ...record.mandate, maxTxLimit: 999999 };
    const res = verifyMandateRecord(record, {
      amount: 50,
      merchant: 'AWS Compute',
      agentId: 'agent-alpha-001'
    });
    assert.strictEqual(res.valid, false);
    assert.match(res.reason, /tampered or corrupted/);
  });

  it('6. Blocks when payment violates mandate allowedMerchants or allowedDomains', () => {
    const record = createTestMandate({
      allowedMerchants: ['AWS Compute'],
      allowedDomains: ['aws.amazon.com']
    });
    const res = verifyMandateRecord(record, {
      amount: 50,
      merchant: 'Unapproved Vendor',
      agentId: 'agent-alpha-001',
      domain: 'unapproved.com'
    });
    assert.strictEqual(res.valid, false);
    assert.match(res.reason, /not authorized in agent Intent Mandate/);
  });
});
