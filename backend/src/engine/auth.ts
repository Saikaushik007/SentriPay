/**
 * SentriPay Auth, RBAC & Hashed Agent API Keys
 * Uses Node.js native scrypt password hashing (no weak hashes, no plaintext secrets)
 * and SHA-256 hashed session/API tokens.
 */
import crypto from 'crypto';

export type UserRole = 'Owner' | 'Admin' | 'Reviewer' | 'Viewer';

export const ROLE_RANK: Record<UserRole, number> = {
  Viewer: 1,
  Reviewer: 2,
  Admin: 3,
  Owner: 4,
};

export function hasRole(userRole: string | undefined, required: UserRole): boolean {
  const rank = ROLE_RANK[(userRole as UserRole) || 'Viewer'] || 0;
  return rank >= ROLE_RANK[required];
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, expectedHex] = stored.split(':');
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function generateSessionToken(): { rawToken: string; tokenHash: string } {
  const rawToken = `sps_${crypto.randomBytes(32).toString('hex')}`;
  return { rawToken, tokenHash: hashToken(rawToken) };
}

export function generateAgentApiKey(): { rawKey: string; keyPrefix: string; keyHash: string } {
  const rawKey = `sp_live_${crypto.randomBytes(24).toString('hex')}`;
  return {
    rawKey,
    keyPrefix: rawKey.slice(0, 14) + '…',
    keyHash: hashToken(rawKey),
  };
}
