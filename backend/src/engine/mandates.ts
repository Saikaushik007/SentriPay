/**
 * SentriPay Signed Intent Mandates (AP2-inspired)
 * Cryptographic spending authority per agent using Ed25519 signatures.
 * Private keys are ephemeral during signing and are NEVER stored in the repo, DB, or logs.
 */

import crypto from 'crypto';
import prisma from '../prismaClient';
import { RuleEvaluation } from './policyEngine';

export interface IntentMandatePayload {
  mandateId: string;
  agentId: string;
  maxTxLimit: number;
  dailyBudget: number;
  allowedMerchants: string[];
  allowedDomains: string[];
  validFrom: string;
  expiresAt: string;
}

export interface StoredMandate {
  id: string;
  agentId: string;
  publicKey: string;
  algorithm: string;
  mandate: IntentMandatePayload | any;
  signature: string;
  status: string;
  issuedAt: Date | string;
  expiresAt: Date | string;
  revokedAt?: Date | string | null;
}

export function canonicalizeMandate(payload: IntentMandatePayload): string {
  const ordered = {
    mandateId: payload.mandateId,
    agentId: payload.agentId,
    maxTxLimit: payload.maxTxLimit,
    dailyBudget: payload.dailyBudget,
    allowedMerchants: [...(payload.allowedMerchants || [])].sort(),
    allowedDomains: [...(payload.allowedDomains || [])].sort(),
    validFrom: payload.validFrom,
    expiresAt: payload.expiresAt,
  };
  return JSON.stringify(ordered);
}

export function signMandatePayload(payload: IntentMandatePayload): {
  publicKey: string;
  signature: string;
  algorithm: 'Ed25519';
} {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const data = Buffer.from(canonicalizeMandate(payload), 'utf8');
  const signature = crypto.sign(null, data, privateKey).toString('base64');

  // privateKey goes out of scope immediately and is never persisted or logged
  return {
    publicKey: publicKeyPem,
    signature,
    algorithm: 'Ed25519',
  };
}

export function verifyMandateRecord(
  record: StoredMandate | null,
  tx: { amount: number; merchant: string; agentId: string; domain?: string },
  now: Date = new Date()
): { valid: boolean; reason: string; evaluation: RuleEvaluation } {
  if (!record) {
    const reason = 'Intent Mandate missing — agent has no active signed mandate';
    return {
      valid: false,
      reason,
      evaluation: {
        rule: 'Signed Intent Mandate',
        passed: false,
        limitValue: 'Valid Ed25519 Mandate',
        actualValue: 'Missing',
        message: reason,
      },
    };
  }

  if (record.status === 'REVOKED' || record.revokedAt) {
    const reason = 'Intent Mandate has been revoked';
    return {
      valid: false,
      reason,
      evaluation: {
        rule: 'Signed Intent Mandate',
        passed: false,
        limitValue: 'ACTIVE Mandate',
        actualValue: 'REVOKED',
        message: reason,
      },
    };
  }

  const payload = record.mandate as IntentMandatePayload;

  // Verify cryptographic signature
  let sigValid = false;
  try {
    const data = Buffer.from(canonicalizeMandate(payload), 'utf8');
    const sigBuf = Buffer.from(record.signature, 'base64');
    sigValid = crypto.verify(null, data, record.publicKey, sigBuf);
  } catch {
    sigValid = false;
  }

  if (!sigValid) {
    const reason = 'Intent Mandate signature verification failed — mandate is tampered or corrupted';
    return {
      valid: false,
      reason,
      evaluation: {
        rule: 'Signed Intent Mandate',
        passed: false,
        limitValue: 'Valid Ed25519 Signature',
        actualValue: 'Invalid Signature',
        message: reason,
      },
    };
  }

  // Verify time window
  const validFrom = new Date(payload.validFrom);
  const expiresAt = new Date(payload.expiresAt);
  if (now < validFrom) {
    const reason = `Intent Mandate is not valid until ${validFrom.toISOString()}`;
    return {
      valid: false,
      reason,
      evaluation: {
        rule: 'Signed Intent Mandate',
        passed: false,
        limitValue: `>= ${validFrom.toISOString()}`,
        actualValue: now.toISOString(),
        message: reason,
      },
    };
  }

  if (now >= expiresAt || record.status === 'EXPIRED') {
    const reason = `Intent Mandate expired on ${expiresAt.toISOString()}`;
    return {
      valid: false,
      reason,
      evaluation: {
        rule: 'Signed Intent Mandate',
        passed: false,
        limitValue: `< ${expiresAt.toISOString()}`,
        actualValue: 'EXPIRED',
        message: reason,
      },
    };
  }

  // Verify mandate limits
  if (payload.maxTxLimit > 0 && tx.amount > payload.maxTxLimit) {
    const reason = `Payment $${tx.amount.toFixed(2)} exceeds Intent Mandate maxTxLimit ($${payload.maxTxLimit.toLocaleString()})`;
    return {
      valid: false,
      reason,
      evaluation: {
        rule: 'Signed Intent Mandate',
        passed: false,
        limitValue: `<= $${payload.maxTxLimit.toLocaleString()}`,
        actualValue: `$${tx.amount.toFixed(2)}`,
        message: reason,
      },
    };
  }

  // Verify allowed merchants if scoped
  if (Array.isArray(payload.allowedMerchants) && payload.allowedMerchants.length > 0) {
    const allowed = payload.allowedMerchants.some(
      m => m.toLowerCase().trim() === tx.merchant.toLowerCase().trim()
    );
    if (!allowed) {
      const reason = `Merchant "${tx.merchant}" is not authorized in agent Intent Mandate`;
      return {
        valid: false,
        reason,
        evaluation: {
          rule: 'Signed Intent Mandate',
          passed: false,
          limitValue: 'Authorized Merchant',
          actualValue: tx.merchant,
          message: reason,
        },
      };
    }
  }

  // Verify allowed domains if scoped
  if (tx.domain && Array.isArray(payload.allowedDomains) && payload.allowedDomains.length > 0) {
    const allowed = payload.allowedDomains.some(
      d => d.toLowerCase().trim() === tx.domain!.toLowerCase().trim()
    );
    if (!allowed) {
      const reason = `Domain "${tx.domain}" is not authorized in agent Intent Mandate`;
      return {
        valid: false,
        reason,
        evaluation: {
          rule: 'Signed Intent Mandate',
          passed: false,
          limitValue: 'Authorized Domain',
          actualValue: tx.domain,
          message: reason,
        },
      };
    }
  }

  const okReason = `Ed25519 Intent Mandate verified (expires ${expiresAt.toLocaleDateString()})`;
  return {
    valid: true,
    reason: okReason,
    evaluation: {
      rule: 'Signed Intent Mandate',
      passed: true,
      limitValue: 'Valid Ed25519 Mandate',
      actualValue: 'Verified',
      message: okReason,
    },
  };
}

export async function issueAgentMandate(params: {
  agentId: string;
  maxTxLimit?: number;
  dailyBudget?: number;
  allowedMerchants?: string[];
  allowedDomains?: string[];
  validDays?: number;
}) {
  const mandateId = `mnd_${crypto.randomBytes(6).toString('hex')}`;
  const now = new Date();
  const validDays = params.validDays ?? 30;
  const expiresAt = new Date(now.getTime() + validDays * 24 * 60 * 60 * 1000);

  // Revoke any prior active mandates for this agent
  await prisma.agentMandate.updateMany({
    where: { agentId: params.agentId, status: 'ACTIVE' },
    data: { status: 'REVOKED', revokedAt: now },
  });

  const payload: IntentMandatePayload = {
    mandateId,
    agentId: params.agentId,
    maxTxLimit: params.maxTxLimit ?? 1500,
    dailyBudget: params.dailyBudget ?? 2000,
    allowedMerchants: params.allowedMerchants ?? [],
    allowedDomains: params.allowedDomains ?? [],
    validFrom: now.toISOString(),
    expiresAt: expiresAt.toISOString(),
  };

  const { publicKey, signature, algorithm } = signMandatePayload(payload);

  return prisma.agentMandate.create({
    data: {
      id: mandateId,
      agentId: params.agentId,
      publicKey,
      algorithm,
      mandate: payload as any,
      signature,
      status: 'ACTIVE',
      issuedAt: now,
      expiresAt,
    },
  });
}

export async function getActiveAgentMandate(agentId: string) {
  let mandate = await prisma.agentMandate.findFirst({
    where: { agentId, status: 'ACTIVE' },
    orderBy: { issuedAt: 'desc' },
  });

  if (!mandate) {
    // Check if there's a revoked/expired one; only auto-issue if agent has never had a mandate
    const anyPrior = await prisma.agentMandate.findFirst({ where: { agentId } });
    if (!anyPrior) {
      mandate = await issueAgentMandate({ agentId });
    }
  }

  return mandate;
}
