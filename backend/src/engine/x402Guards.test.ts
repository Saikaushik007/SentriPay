import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  evaluateX402Guards,
  DEFAULT_X402_CONFIG,
  X402GuardContext
} from './x402Guards';

function makeCtx(overrides: Partial<X402GuardContext> = {}): X402GuardContext {
  return {
    config: { ...DEFAULT_X402_CONFIG },
    duplicateIdempotencyKey: false,
    duplicateWindowCount: 0,
    domain24hSpend: 0,
    endpoint24hSpend: 0,
    endpointWindowCount: 0,
    ...overrides
  };
}

describe('x402 Protocol Guards', () => {
  it('1. Approves compliant x402 payment matching quote', () => {
    const res = evaluateX402Guards(
      {
        amount: 50,
        merchant: 'OpenAI API',
        agentId: 'agent-alpha-001',
        domain: 'api.openai.com',
        endpoint: 'https://api.openai.com/v1/chat/completions',
        recipient: '0xReceiverA',
        asset: 'USDC',
        quote: { recipient: '0xReceiverA', price: 50, asset: 'USDC' }
      },
      makeCtx()
    );
    assert.strictEqual(res.blockedReason, null);
    assert.strictEqual(res.rules.every(r => r.passed), true);
  });

  it('2. Blocks payTo-swap where recipient differs from 402 quote', () => {
    const res = evaluateX402Guards(
      {
        amount: 50,
        merchant: 'OpenAI API',
        agentId: 'agent-alpha-001',
        recipient: '0xAttackerWallet',
        asset: 'USDC',
        quote: { recipient: '0xReceiverA', price: 50, asset: 'USDC' }
      },
      makeCtx()
    );
    assert.match(res.blockedReason || '', /Quote vs Pay mismatch.*recipient/);
    const rule = res.rules.find(r => r.rule === 'x402 Quote vs Pay');
    assert.strictEqual(rule?.passed, false);
  });

  it('3. Blocks price or asset mismatch against 402 quote', () => {
    const res = evaluateX402Guards(
      {
        amount: 120,
        merchant: 'OpenAI API',
        agentId: 'agent-alpha-001',
        recipient: '0xReceiverA',
        asset: 'ETH',
        quote: { recipient: '0xReceiverA', price: 50, asset: 'USDC' }
      },
      makeCtx()
    );
    assert.match(res.blockedReason || '', /price \$120\.00 differs from 402 quote \$50\.00/);
    assert.match(res.blockedReason || '', /asset "ETH" differs from 402 quote "USDC"/);
  });

  it('4. Blocks duplicate payment by idempotency key', () => {
    const res = evaluateX402Guards(
      {
        amount: 25,
        merchant: 'AWS Compute',
        agentId: 'agent-alpha-001',
        idempotencyKey: 'idem-12345'
      },
      makeCtx({ duplicateIdempotencyKey: true })
    );
    assert.match(res.blockedReason || '', /Duplicate idempotency key "idem-12345"/);
  });

  it('5. Blocks duplicate payment in configurable time window', () => {
    const res = evaluateX402Guards(
      {
        amount: 25,
        merchant: 'AWS Compute',
        agentId: 'agent-alpha-001'
      },
      makeCtx({ duplicateWindowCount: 1 })
    );
    assert.match(res.blockedReason || '', /Duplicate payment detected/);
  });

  it('6. Blocks per-domain and per-endpoint spend caps', () => {
    const resDomain = evaluateX402Guards(
      {
        amount: 150,
        merchant: 'OpenAI API',
        agentId: 'agent-alpha-001',
        domain: 'api.openai.com'
      },
      makeCtx({
        config: { ...DEFAULT_X402_CONFIG, domainCaps: { 'api.openai.com': 200 } },
        domain24hSpend: 100
      })
    );
    assert.match(resDomain.blockedReason || '', /Exceeds 24h domain spend cap for "api\.openai\.com"/);

    const resEndpoint = evaluateX402Guards(
      {
        amount: 60,
        merchant: 'OpenAI API',
        agentId: 'agent-alpha-001',
        domain: 'api.openai.com',
        endpoint: 'https://api.openai.com/v1/images'
      },
      makeCtx({
        config: { ...DEFAULT_X402_CONFIG, endpointCaps: { 'https://api.openai.com/v1/images': 100 } },
        endpoint24hSpend: 50
      })
    );
    assert.match(resEndpoint.blockedReason || '', /Exceeds 24h endpoint spend cap/);
  });

  it('7. Blocks domain on blocklist and domain not on allowlist', () => {
    const resBlock = evaluateX402Guards(
      {
        amount: 20,
        merchant: 'DarkWeb Compute',
        agentId: 'agent-alpha-001',
        domain: 'darkweb-compute.onion'
      },
      makeCtx()
    );
    assert.match(resBlock.blockedReason || '', /on the x402 domain blocklist/);

    const resAllow = evaluateX402Guards(
      {
        amount: 20,
        merchant: 'Unknown Domain',
        agentId: 'agent-alpha-001',
        domain: 'untrusted-new-domain.com'
      },
      makeCtx({
        config: { ...DEFAULT_X402_CONFIG, domainAllowlist: ['api.openai.com', 'aws.amazon.com'] }
      })
    );
    assert.match(resAllow.blockedReason || '', /not on the x402 domain allowlist/);
  });

  it('8. Blocks runaway URL loop when endpoint paid >= loopMaxCount times', () => {
    const res = evaluateX402Guards(
      {
        amount: 10,
        merchant: 'OpenAI API',
        agentId: 'agent-alpha-001',
        endpoint: 'https://api.openai.com/v1/chat/completions'
      },
      makeCtx({ endpointWindowCount: 3 })
    );
    assert.match(res.blockedReason || '', /Runaway URL loop detected/);
  });
});
