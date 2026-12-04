import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  createSentriPayClient,
  SentriPayBlockedError,
  SentriPayFlaggedError,
  SentriPayError,
} from './index.ts';

describe('sentripay-sdk guardedFetch', () => {
  it('1. Passes through non-402 responses untouched', async () => {
    const mockFetch: typeof fetch = async () => new Response(JSON.stringify({ ok: true }), { status: 200 });
    const client = createSentriPayClient({ gatewayUrl: 'http://localhost:3001', agentId: 'agent-1', fetchImpl: mockFetch });
    const res = await client.guardedFetch('https://api.example.com/data');
    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.strictEqual(body.ok, true);
  });

  it('2. Intercepts HTTP 402, gets APPROVED decision, and retries with X-Payment-Proof + Idempotency-Key', async () => {
    let calls = 0;
    let proofHeader: string | null = null;
    let idemHeader: string | null = null;

    const mockFetch: typeof fetch = async (input, init) => {
      calls++;
      const url = String(input);
      if (url.includes('/api/payment-intent')) {
        return new Response(
          JSON.stringify({ id: 'tx-1', status: 'APPROVED', reason: 'Within policy', settlementId: 'SXP-PROOF-123' }),
          { status: 200 }
        );
      }
      const headers = new Headers(init?.headers);
      if (!headers.get('X-Payment-Proof')) {
        return new Response(
          JSON.stringify({ amount: 12.5, merchant: 'OpenAI API', recipient: '0xOpenAI', asset: 'USDC' }),
          { status: 402 }
        );
      }
      proofHeader = headers.get('X-Payment-Proof');
      idemHeader = headers.get('Idempotency-Key');
      return new Response(JSON.stringify({ result: 'paid-content' }), { status: 200 });
    };

    const client = createSentriPayClient({ gatewayUrl: 'http://localhost:3001', agentId: 'agent-1', fetchImpl: mockFetch });
    const res = await client.guardedFetch('https://api.openai.com/v1/chat', { idempotencyKey: 'idem-abc' });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(calls, 3);
    assert.strictEqual(proofHeader, 'SXP-PROOF-123');
    assert.strictEqual(idemHeader, 'idem-abc');
  });

  it('3. Throws SentriPayBlockedError and does NOT retry when decision is BLOCKED', async () => {
    let targetCalls = 0;
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes('/api/payment-intent')) {
        return new Response(
          JSON.stringify({ id: 'tx-2', status: 'BLOCKED', reason: 'Merchant is on denylist' }),
          { status: 403 }
        );
      }
      targetCalls++;
      return new Response(JSON.stringify({ amount: 150, merchant: 'DarkWeb Compute' }), { status: 402 });
    };

    const client = createSentriPayClient({ gatewayUrl: 'http://localhost:3001', agentId: 'agent-1', fetchImpl: mockFetch });
    await assert.rejects(
      () => client.guardedFetch('https://darkweb.example/compute'),
      (err: unknown) => err instanceof SentriPayBlockedError && err.message.includes('denylist')
    );
    assert.strictEqual(targetCalls, 1);
  });

  it('4. Polls for human approval when FLAGGED and waitForReview=true', async () => {
    let pollCount = 0;
    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.includes('/api/payment-intent')) {
        return new Response(JSON.stringify({ id: 'tx-3', status: 'FLAGGED', reason: 'High risk' }), { status: 202 });
      }
      if (url.includes('/api/transactions/tx-3')) {
        pollCount++;
        const status = pollCount >= 2 ? 'APPROVED' : 'FLAGGED';
        return new Response(JSON.stringify({ id: 'tx-3', status, reason: 'Approved by human', settlementId: 'SXP-MANUAL-9' }), { status: 200 });
      }
      const headers = new Headers(init?.headers);
      if (!headers.get('X-Payment-Proof')) {
        return new Response(JSON.stringify({ amount: 400, merchant: 'AWS Compute' }), { status: 402 });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    };

    const client = createSentriPayClient({
      gatewayUrl: 'http://localhost:3001',
      agentId: 'agent-1',
      fetchImpl: mockFetch,
      pollIntervalMs: 10,
      reviewTimeoutMs: 500,
    });
    const res = await client.guardedFetch('https://aws.example/gpu', { waitForReview: true });
    assert.strictEqual(res.status, 200);
    assert.ok(pollCount >= 2);
  });

  it('5. Throws SentriPayFlaggedError immediately when waitForReview=false and SentriPayError on invalid 402', async () => {
    const flaggedFetch: typeof fetch = async (input) => {
      if (String(input).includes('/api/payment-intent')) {
        return new Response(JSON.stringify({ id: 'tx-4', status: 'FLAGGED', reason: 'Needs review' }), { status: 202 });
      }
      return new Response(JSON.stringify({ amount: 250, merchant: 'Vendor' }), { status: 402 });
    };
    const c1 = createSentriPayClient({ gatewayUrl: 'http://localhost:3001', agentId: 'a1', fetchImpl: flaggedFetch });
    await assert.rejects(() => c1.guardedFetch('https://vendor.example/api'), SentriPayFlaggedError);

    const bad402Fetch: typeof fetch = async () => new Response(JSON.stringify({}), { status: 402 });
    const c2 = createSentriPayClient({ gatewayUrl: 'http://localhost:3001', agentId: 'a1', fetchImpl: bad402Fetch });
    await assert.rejects(() => c2.guardedFetch('https://vendor.example/api'), SentriPayError);
  });
});
