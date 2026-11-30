/**
 * SentriPay x402 Protocol Guards
 * Deterministic enforcement for HTTP 402 agentic payment handshakes:
 * 1. Quote vs Pay (payTo-swap, price/asset mismatch)
 * 2. Duplicate payment & idempotency key detection
 * 3. Per-domain and per-endpoint 24h spend caps
 * 4. Domain allowlist and blocklist
 * 5. URL loop detection
 */

import { RuleEvaluation } from './policyEngine';

export interface X402Quote {
  recipient?: string;
  price?: number;
  asset?: string;
}

export interface X402TransactionInput {
  amount: number;
  merchant: string;
  agentId: string;
  domain?: string;
  endpoint?: string;
  recipient?: string;
  asset?: string;
  idempotencyKey?: string;
  quote?: X402Quote;
}

export interface X402GuardConfig {
  duplicateWindowSeconds: number;
  loopMaxCount: number;
  loopWindowSeconds: number;
  domainCaps: Record<string, number>;
  endpointCaps: Record<string, number>;
  domainAllowlist: string[];
  domainBlocklist: string[];
}

export interface X402GuardContext {
  config: X402GuardConfig;
  duplicateIdempotencyKey: boolean;
  duplicateWindowCount: number;
  domain24hSpend: number;
  endpoint24hSpend: number;
  endpointWindowCount: number;
}

export const DEFAULT_X402_CONFIG: X402GuardConfig = {
  duplicateWindowSeconds: 60,
  loopMaxCount: 3,
  loopWindowSeconds: 300,
  domainCaps: {},
  endpointCaps: {},
  domainAllowlist: [],
  domainBlocklist: ['darkweb-compute.onion', 'shady-ai.xyz', 'malicious-pay.xyz'],
};

export function evaluateX402Guards(
  tx: X402TransactionInput,
  ctx: X402GuardContext
): {
  rules: RuleEvaluation[];
  blockedReason: string | null;
} {
  const rules: RuleEvaluation[] = [];
  let blockedReason: string | null = null;
  const { config } = ctx;

  // ── 1. Quote vs Pay Guard ─────────────────────────────────────────────────
  let quoteFailed = false;
  let quoteMsg = 'No 402 quote attached';
  let quoteActual = 'N/A';

  if (tx.quote) {
    const mismatches: string[] = [];
    if (tx.quote.recipient && tx.recipient && tx.quote.recipient.toLowerCase() !== tx.recipient.toLowerCase()) {
      mismatches.push(`recipient "${tx.recipient}" differs from 402 quote "${tx.quote.recipient}"`);
    }
    if (tx.quote.price !== undefined && Math.abs(tx.quote.price - tx.amount) > 0.001) {
      mismatches.push(`price $${tx.amount.toFixed(2)} differs from 402 quote $${tx.quote.price.toFixed(2)}`);
    }
    if (tx.quote.asset && tx.asset && tx.quote.asset.toUpperCase() !== tx.asset.toUpperCase()) {
      mismatches.push(`asset "${tx.asset}" differs from 402 quote "${tx.quote.asset}"`);
    }

    if (mismatches.length > 0) {
      quoteFailed = true;
      quoteMsg = `Quote vs Pay mismatch: ${mismatches.join('; ')}`;
      quoteActual = 'Mismatch detected';
      if (!blockedReason) blockedReason = quoteMsg;
    } else {
      quoteMsg = 'Payment recipient, price, and asset match 402 quote';
      quoteActual = 'Verified match';
    }
  }

  rules.push({
    rule: 'x402 Quote vs Pay',
    passed: !quoteFailed,
    limitValue: 'Exact quote match',
    actualValue: quoteActual,
    message: quoteMsg
  });

  // ── 2. Duplicate Payment & Idempotency Guard ──────────────────────────────
  let dupFailed = false;
  let dupMsg = 'No duplicate payment or idempotency collision detected';
  let dupActual = 'Unique';

  if (ctx.duplicateIdempotencyKey) {
    dupFailed = true;
    dupMsg = `Duplicate idempotency key "${tx.idempotencyKey}" — payment already processed`;
    dupActual = `Key collision (${tx.idempotencyKey})`;
    if (!blockedReason) blockedReason = dupMsg;
  } else if (ctx.duplicateWindowCount > 0) {
    dupFailed = true;
    dupMsg = `Duplicate payment detected: ${tx.agentId} already paid ${tx.merchant} $${tx.amount.toFixed(2)} within ${config.duplicateWindowSeconds}s`;
    dupActual = `${ctx.duplicateWindowCount} prior match(es)`;
    if (!blockedReason) blockedReason = dupMsg;
  }

  rules.push({
    rule: 'x402 Duplicate Payment',
    passed: !dupFailed,
    limitValue: `0 duplicates / ${config.duplicateWindowSeconds}s`,
    actualValue: dupActual,
    message: dupMsg
  });

  // ── 3. Per-Domain & Per-Endpoint Spend Caps ───────────────────────────────
  let capFailed = false;
  let capMsg = 'Within per-domain and per-endpoint spend caps';
  let capLimit = 'No cap';
  let capActual = `$${tx.amount.toFixed(2)}`;

  if (tx.domain && config.domainCaps[tx.domain] !== undefined) {
    const limit = config.domainCaps[tx.domain];
    capLimit = `$${limit.toLocaleString()} / 24h (${tx.domain})`;
    capActual = `$${(ctx.domain24hSpend + tx.amount).toFixed(2)}`;
    if (ctx.domain24hSpend + tx.amount > limit) {
      capFailed = true;
      capMsg = `Exceeds 24h domain spend cap for "${tx.domain}" (Limit: $${limit.toLocaleString()}, Attempted: $${(ctx.domain24hSpend + tx.amount).toFixed(2)})`;
      if (!blockedReason) blockedReason = capMsg;
    }
  }

  if (!capFailed && tx.endpoint && config.endpointCaps[tx.endpoint] !== undefined) {
    const limit = config.endpointCaps[tx.endpoint];
    capLimit = `$${limit.toLocaleString()} / 24h (${tx.endpoint})`;
    capActual = `$${(ctx.endpoint24hSpend + tx.amount).toFixed(2)}`;
    if (ctx.endpoint24hSpend + tx.amount > limit) {
      capFailed = true;
      capMsg = `Exceeds 24h endpoint spend cap for "${tx.endpoint}" (Limit: $${limit.toLocaleString()}, Attempted: $${(ctx.endpoint24hSpend + tx.amount).toFixed(2)})`;
      if (!blockedReason) blockedReason = capMsg;
    }
  }

  rules.push({
    rule: 'x402 Domain/Endpoint Cap',
    passed: !capFailed,
    limitValue: capLimit,
    actualValue: capActual,
    message: capMsg
  });

  // ── 4. Domain Allowlist & Blocklist ───────────────────────────────────────
  let domainListFailed = false;
  let domainListMsg = `Domain "${tx.domain || 'default'}" passed allowlist/blocklist check`;
  let domainListActual = tx.domain || 'N/A';

  if (tx.domain) {
    const lowerDomain = tx.domain.toLowerCase().trim();
    const isBlocked = config.domainBlocklist.some(d => d.toLowerCase().trim() === lowerDomain);
    if (isBlocked) {
      domainListFailed = true;
      domainListMsg = `Domain "${tx.domain}" is on the x402 domain blocklist`;
      domainListActual = `Blocked (${tx.domain})`;
      if (!blockedReason) blockedReason = domainListMsg;
    } else if (config.domainAllowlist.length > 0) {
      const isAllowed = config.domainAllowlist.some(d => d.toLowerCase().trim() === lowerDomain);
      if (!isAllowed) {
        domainListFailed = true;
        domainListMsg = `Domain "${tx.domain}" is not on the x402 domain allowlist`;
        domainListActual = `Not allowlisted (${tx.domain})`;
        if (!blockedReason) blockedReason = domainListMsg;
      }
    }
  }

  rules.push({
    rule: 'x402 Domain Allow/Blocklist',
    passed: !domainListFailed,
    limitValue: config.domainAllowlist.length > 0 ? 'Allowlist enforced' : 'Not on blocklist',
    actualValue: domainListActual,
    message: domainListMsg
  });

  // ── 5. URL Loop Detection ─────────────────────────────────────────────────
  let loopFailed = false;
  let loopMsg = 'No URL payment loop detected';
  let loopActual = `${ctx.endpointWindowCount} / ${config.loopMaxCount}`;

  if (tx.endpoint && ctx.endpointWindowCount >= config.loopMaxCount) {
    loopFailed = true;
    loopMsg = `Runaway URL loop detected: "${tx.endpoint}" paid ${ctx.endpointWindowCount} times in ${config.loopWindowSeconds}s (max ${config.loopMaxCount})`;
    if (!blockedReason) blockedReason = loopMsg;
  }

  rules.push({
    rule: 'x402 URL Loop Detection',
    passed: !loopFailed,
    limitValue: `< ${config.loopMaxCount} / ${config.loopWindowSeconds}s`,
    actualValue: loopActual,
    message: loopMsg
  });

  return { rules, blockedReason };
}
