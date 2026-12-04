import { describe, it } from 'node:test';
import assert from 'node:assert';
import { hashPassword, verifyPassword, hasRole, generateAgentApiKey, hashToken } from './auth';

describe('Auth, RBAC & Hashed API Keys', () => {
  it('1. Hashes and verifies passwords with scrypt timing-safe comparison', () => {
    const hash = hashPassword('S3ntriPay!2026');
    assert.ok(hash.includes(':'));
    assert.strictEqual(verifyPassword('S3ntriPay!2026', hash), true);
    assert.strictEqual(verifyPassword('wrong-password', hash), false);
  });

  it('2. Enforces hierarchical RBAC roles (Owner > Admin > Reviewer > Viewer)', () => {
    assert.strictEqual(hasRole('Owner', 'Admin'), true);
    assert.strictEqual(hasRole('Admin', 'Reviewer'), true);
    assert.strictEqual(hasRole('Reviewer', 'Admin'), false);
    assert.strictEqual(hasRole('Viewer', 'Reviewer'), false);
    assert.strictEqual(hasRole('Viewer', 'Viewer'), true);
  });

  it('3. Generates prefixed agent API keys stored only as SHA-256 hash', () => {
    const { rawKey, keyPrefix, keyHash } = generateAgentApiKey();
    assert.ok(rawKey.startsWith('sp_live_'));
    assert.ok(keyPrefix.endsWith('…'));
    assert.strictEqual(hashToken(rawKey), keyHash);
    assert.notStrictEqual(rawKey, keyHash);
  });
});
