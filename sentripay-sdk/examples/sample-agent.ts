/**
 * Sample autonomous agent using sentripay-sdk guardedFetch.
 * Run: npx tsx sentripay-sdk/examples/sample-agent.ts
 */
import { createSentriPayClient, SentriPayBlockedError, SentriPayFlaggedError } from '../src/index.ts';

async function main() {
  const client = createSentriPayClient({
    gatewayUrl: process.env.SENTRIDAY_URL || 'http://localhost:3001',
    agentId: 'agent-alpha-001',
  });

  console.log('Calling x402-protected endpoint via guardedFetch...');
  try {
    const res = await client.guardedFetch('http://localhost:3001/health', {
      idempotencyKey: `sample-${Date.now()}`,
      waitForReview: true,
    });
    console.log('Response status:', res.status, await res.text());
  } catch (err) {
    if (err instanceof SentriPayBlockedError) {
      console.error('Blocked by SentriPay:', err.decision?.reason);
    } else if (err instanceof SentriPayFlaggedError) {
      console.warn('Awaiting human review:', err.decision?.id);
    } else {
      throw err;
    }
  }
}

main();
