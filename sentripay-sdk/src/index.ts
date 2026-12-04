/**
 * sentripay-sdk — x402 Policy Guard SDK for Autonomous AI Agents
 * Intercepts HTTP 402 Payment Required responses, validates spend via SentriPay,
 * and only retries with payment proof when approved.
 */

export interface SentriPayConfig {
  gatewayUrl: string;
  agentId: string;
  apiKey?: string;
  fetchImpl?: typeof fetch;
  pollIntervalMs?: number;
  reviewTimeoutMs?: number;
}

export interface PaymentRequirements {
  amount: number;
  merchant: string;
  recipient?: string;
  asset?: string;
  domain?: string;
  endpoint?: string;
}

export interface SentriPayDecision {
  id: string;
  status: 'APPROVED' | 'BLOCKED' | 'FLAGGED' | string;
  reason: string;
  riskScore?: number;
  settlementId?: string | null;
}

export interface GuardedFetchOptions extends RequestInit {
  idempotencyKey?: string;
  waitForReview?: boolean;
  merchantOverride?: string;
}

export class SentriPayError extends Error {
  constructor(message: string, public readonly decision?: SentriPayDecision) {
    super(message);
    this.name = 'SentriPayError';
  }
}

export class SentriPayBlockedError extends SentriPayError {
  constructor(decision: SentriPayDecision) {
    super(`SentriPay BLOCKED payment: ${decision.reason}`, decision);
    this.name = 'SentriPayBlockedError';
  }
}

export class SentriPayFlaggedError extends SentriPayError {
  constructor(decision: SentriPayDecision) {
    super(`SentriPay FLAGGED payment for human review: ${decision.reason}`, decision);
    this.name = 'SentriPayFlaggedError';
  }
}

export async function parsePaymentRequirements(url: string, res: Response, merchantOverride?: string): Promise<PaymentRequirements> {
  const parsedUrl = new URL(url);
  const headerVal = res.headers.get('x-payment-required') || res.headers.get('payment-required');
  let raw: Record<string, any> = {};

  if (headerVal) {
    try {
      raw = JSON.parse(headerVal);
    } catch {
      raw = {};
    }
  } else {
    try {
      raw = await res.clone().json();
    } catch {
      raw = {};
    }
  }

  const amount = Number(raw.amount ?? raw.price ?? raw.maxAmountRequired ?? 0);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new SentriPayError('HTTP 402 response missing valid payment amount');
  }

  return {
    amount,
    merchant: merchantOverride || raw.merchant || parsedUrl.hostname,
    recipient: raw.recipient || raw.payTo,
    asset: raw.asset || 'USDC',
    domain: parsedUrl.hostname,
    endpoint: url,
  };
}

export function createSentriPayClient(config: SentriPayConfig) {
  const doFetch = config.fetchImpl || globalThis.fetch;
  const baseUrl = config.gatewayUrl.replace(/\/+$/, '');
  const pollIntervalMs = config.pollIntervalMs ?? 500;
  const reviewTimeoutMs = config.reviewTimeoutMs ?? 10_000;

  async function guardedFetch(url: string, options: GuardedFetchOptions = {}): Promise<Response> {
    const { idempotencyKey, waitForReview = false, merchantOverride, ...fetchInit } = options;

    // 1. Perform initial request
    const initialRes = await doFetch(url, fetchInit);
    if (initialRes.status !== 402) {
      return initialRes;
    }

    // 2. Parse HTTP 402 payment requirements
    const reqs = await parsePaymentRequirements(url, initialRes, merchantOverride);
    const idemKey = idempotencyKey || `sp-${config.agentId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    // 3. Submit payment intent to SentriPay policy gateway
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'Idempotency-Key': idemKey,
    };
    if (config.apiKey) {
      headers['X-API-Key'] = config.apiKey;
    }

    const intentRes = await doFetch(`${baseUrl}/api/payment-intent`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        agentId: config.agentId,
        amount: reqs.amount,
        merchant: reqs.merchant,
        domain: reqs.domain,
        endpoint: reqs.endpoint,
        recipient: reqs.recipient,
        asset: reqs.asset,
        idempotencyKey: idemKey,
        quote: reqs.recipient ? { recipient: reqs.recipient, price: reqs.amount, asset: reqs.asset } : undefined,
      }),
    });

    if (!intentRes.ok && intentRes.status !== 403 && intentRes.status !== 202) {
      throw new SentriPayError(`SentriPay gateway error: HTTP ${intentRes.status}`);
    }

    let decision: SentriPayDecision = await intentRes.json();

    // 4. Handle FLAGGED (optional polling for human approval)
    if (decision.status === 'FLAGGED') {
      if (!waitForReview) {
        throw new SentriPayFlaggedError(decision);
      }
      const deadline = Date.now() + reviewTimeoutMs;
      while (Date.now() < deadline && decision.status === 'FLAGGED') {
        await new Promise(r => setTimeout(r, pollIntervalMs));
        const pollRes = await doFetch(`${baseUrl}/api/transactions/${decision.id}`, { headers });
        if (pollRes.ok) {
          decision = await pollRes.json();
        }
      }
      if (decision.status === 'FLAGGED') {
        throw new SentriPayFlaggedError(decision);
      }
    }

    // 5. Handle BLOCKED
    if (decision.status !== 'APPROVED') {
      throw new SentriPayBlockedError(decision);
    }

    // 6. Retry original request with payment proof
    const retryHeaders = new Headers(fetchInit.headers || {});
    retryHeaders.set('X-Payment-Proof', decision.settlementId || decision.id);
    retryHeaders.set('Idempotency-Key', idemKey);
    return doFetch(url, { ...fetchInit, headers: retryHeaders });
  }

  return { guardedFetch };
}
