import { describe, it } from 'node:test';
import assert from 'node:assert';
import { createRoleGuard, type ResolvedUser } from './rbac';

function runMiddleware(mw: any, headers: Record<string, string> = {}) {
  return new Promise<{ status: number; body: any; nextCalled: boolean }>((resolve) => {
    let status = 200;
    let body: any = null;
    let nextCalled = false;
    const req: any = { headers };
    const res: any = {
      status(code: number) { status = code; return res; },
      json(data: any) { body = data; resolve({ status, body, nextCalled }); return res; },
    };
    mw(req, res, () => {
      nextCalled = true;
      resolve({ status, body, nextCalled });
    });
  });
}

describe('RBAC Route Enforcement (401 Unauthenticated & 403 Forbidden)', () => {
  const usersByToken: Record<string, ResolvedUser> = {
    'tok-viewer': { id: 'u1', email: 'viewer@org.com', role: 'Viewer', orgId: 'org-1' },
    'tok-reviewer': { id: 'u2', email: 'reviewer@org.com', role: 'Reviewer', orgId: 'org-1' },
    'tok-admin': { id: 'u3', email: 'admin@org.com', role: 'Admin', orgId: 'org-1' },
    'tok-owner': { id: 'u4', email: 'owner@org.com', role: 'Owner', orgId: 'org-1' },
  };

  const requireRole = createRoleGuard(
    async (req) => {
      const auth = String(req.headers.authorization || '');
      const tok = auth.startsWith('Bearer ') ? auth.slice(7) : '';
      return usersByToken[tok] || null;
    },
    () => true // Enforce auth strictly
  );

  it('1. Returns 401 when no login/session is provided on protected mutating routes', async () => {
    for (const role of ['Reviewer', 'Admin', 'Owner'] as const) {
      const res = await runMiddleware(requireRole(role));
      assert.strictEqual(res.status, 401);
      assert.strictEqual(res.nextCalled, false);
    }
  });

  it('2. Returns 403 for Viewer on approvals, policy edits, agent pause, and key rotation', async () => {
    const auth = { authorization: 'Bearer tok-viewer' };
    const approveRes = await runMiddleware(requireRole('Reviewer'), auth);
    const policyRes = await runMiddleware(requireRole('Admin'), auth);
    const pauseRes = await runMiddleware(requireRole('Admin'), auth);
    const keyRotateRes = await runMiddleware(requireRole('Admin'), auth);

    assert.strictEqual(approveRes.status, 403);
    assert.strictEqual(policyRes.status, 403);
    assert.strictEqual(pauseRes.status, 403);
    assert.strictEqual(keyRotateRes.status, 403);
  });

  it('3. Allows Reviewer on approvals (200) but returns 403 on policy edits, agent pause, and key rotation', async () => {
    const auth = { authorization: 'Bearer tok-reviewer' };
    const approveRes = await runMiddleware(requireRole('Reviewer'), auth);
    const policyRes = await runMiddleware(requireRole('Admin'), auth);
    const pauseRes = await runMiddleware(requireRole('Admin'), auth);
    const keyRotateRes = await runMiddleware(requireRole('Admin'), auth);

    assert.strictEqual(approveRes.nextCalled, true);
    assert.strictEqual(policyRes.status, 403);
    assert.strictEqual(pauseRes.status, 403);
    assert.strictEqual(keyRotateRes.status, 403);
  });

  it('4. Allows Admin and Owner on policy edits, agent pause, key rotation, and approvals', async () => {
    for (const tok of ['tok-admin', 'tok-owner']) {
      const auth = { authorization: `Bearer ${tok}` };
      const r1 = await runMiddleware(requireRole('Admin'), auth);
      const r2 = await runMiddleware(requireRole('Reviewer'), auth);
      assert.strictEqual(r1.nextCalled, true);
      assert.strictEqual(r2.nextCalled, true);
    }
  });
});
