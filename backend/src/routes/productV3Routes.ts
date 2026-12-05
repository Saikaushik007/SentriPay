import { Router } from 'express';
import crypto from 'crypto';
import type { PrismaClient } from '@prisma/client';
import {
  hashPassword,
  verifyPassword,
  generateSessionToken,
  hashToken,
  generateAgentApiKey,
} from '../engine/auth';
import { createRoleGuard } from '../engine/rbac';
import { createSettlementAdapter } from '../engine/settlement';
import {
  POLICY_TEMPLATES,
  policyToYaml,
  parsePolicyYamlOrJson,
  diffPolicies,
} from '../engine/policyTemplates';
import { decisionLatencyTracker } from '../engine/security';
import { invalidatePolicyCache } from '../engine/policyEngine';

export function createProductV3Router(
  prisma: PrismaClient,
  appendAuditChain: (actor: string, action: string, target: string, details: string) => Promise<any>
) {
  const router = Router();
  const settlementAdapter = createSettlementAdapter();

  async function getSessionUser(req: any) {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : (req.headers['x-session-token'] as string);
    if (!token) return null;
    const session = await prisma.session.findUnique({ where: { tokenHash: hashToken(token) } });
    if (!session || new Date(session.expiresAt) < new Date()) return null;
    const user = await prisma.user.findUnique({ where: { id: session.userId } });
    return user ? { id: user.id, email: user.email, name: user.name, role: user.role, orgId: user.orgId } : null;
  }

  const requireRole = createRoleGuard(getSessionUser);

  // ─── Phase N: Settlement Adapter Info ──────────────────────────────────────
  router.get('/api/settlement/config', (_req, res) => {
    res.json({
      mode: settlementAdapter.mode,
      network: settlementAdapter.network,
      testnetEnabled: settlementAdapter.mode === 'TESTNET',
    });
  });

  // ─── Phase O: Auth, Orgs, RBAC & Hashed Agent API Keys ─────────────────────
  router.post('/api/auth/signup', async (req, res, next) => {
    try {
      const { email, password, name, orgName, role } = req.body || {};
      if (!email || !password || String(password).length < 8) {
        return res.status(400).json({ error: 'Valid email and password (min 8 chars) required' });
      }
      const existing = await prisma.user.findUnique({ where: { email: String(email).toLowerCase() } });
      if (existing) return res.status(409).json({ error: 'Email already registered' });

      const orgSlug = (orgName || 'default-org').toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + crypto.randomBytes(2).toString('hex');
      const org = await prisma.organization.create({
        data: { name: orgName || 'SentriPay Workspace', slug: orgSlug },
      });

      const allowedRoles = ['Owner', 'Admin', 'Reviewer', 'Viewer'];
      const assignedRole = allowedRoles.includes(role) ? role : 'Owner';
      const user = await prisma.user.create({
        data: {
          email: String(email).toLowerCase(),
          name: name || String(email).split('@')[0],
          passwordHash: hashPassword(String(password)),
          role: assignedRole,
          orgId: org.id,
        },
      });

      const { rawToken, tokenHash } = generateSessionToken();
      await prisma.session.create({
        data: {
          tokenHash,
          userId: user.id,
          orgId: org.id,
          role: user.role,
          expiresAt: new Date(Date.now() + 7 * 86400_000),
        },
      });

      await appendAuditChain(user.email, 'USER_SIGNUP', user.id, `Registered ${user.role} in org ${org.name}`);
      return res.status(201).json({
        token: rawToken,
        user: { id: user.id, email: user.email, name: user.name, role: user.role, orgId: user.orgId, orgName: org.name },
      });
    } catch (err) { next(err); }
  });

  router.post('/api/auth/login', async (req, res, next) => {
    try {
      const { email, password } = req.body || {};
      if (!email || !password) return res.status(400).json({ error: 'Email and password required' });
      const user = await prisma.user.findUnique({ where: { email: String(email).toLowerCase() } });
      if (!user || !verifyPassword(String(password), user.passwordHash)) {
        return res.status(401).json({ error: 'Invalid credentials' });
      }
      const { rawToken, tokenHash } = generateSessionToken();
      await prisma.session.create({
        data: {
          tokenHash,
          userId: user.id,
          orgId: user.orgId,
          role: user.role,
          expiresAt: new Date(Date.now() + 7 * 86400_000),
        },
      });
      await appendAuditChain(user.email, 'USER_LOGIN', user.id, `Session created (${user.role})`);
      return res.json({
        token: rawToken,
        user: { id: user.id, email: user.email, name: user.name, role: user.role, orgId: user.orgId },
      });
    } catch (err) { next(err); }
  });

  router.post('/api/auth/logout', async (req, res, next) => {
    try {
      const authHeader = req.headers.authorization || '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      if (token) {
        await prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
      }
      return res.json({ ok: true });
    } catch (err) { next(err); }
  });

  router.get('/api/auth/me', async (req, res, next) => {
    try {
      const user = await getSessionUser(req);
      if (!user) {
        return res.json({
          authenticated: false,
          user: { id: 'local-owner', email: 'operator@sentripay.local', name: 'Local Operator', role: 'Owner', orgId: 'org-default' },
        });
      }
      return res.json({ authenticated: true, user });
    } catch (err) { next(err); }
  });

  // Hashed Agent API Keys (shown once at creation, rotate & revoke, lastUsedAt)
  router.get('/api/agents/:id/keys', async (req, res, next) => {
    try {
      const keys = await prisma.agentApiKey.findMany({
        where: { agentId: req.params.id },
        orderBy: { createdAt: 'desc' },
        select: { id: true, agentId: true, name: true, keyPrefix: true, status: true, lastUsedAt: true, createdAt: true, revokedAt: true },
      });
      return res.json({ keys });
    } catch (err) { next(err); }
  });

  router.post('/api/agents/:id/keys', requireRole('Admin'), async (req, res, next) => {
    try {
      const sessionUser = await getSessionUser(req);
      const { rawKey, keyPrefix, keyHash } = generateAgentApiKey();
      const created = await prisma.agentApiKey.create({
        data: {
          agentId: req.params.id,
          name: req.body?.name || 'Agent Key',
          keyPrefix,
          keyHash,
          status: 'ACTIVE',
        },
      });
      await appendAuditChain(sessionUser?.email || 'operator', 'AGENT_KEY_CREATED', req.params.id, `Created hashed key ${keyPrefix}`);
      return res.status(201).json({
        id: created.id,
        keyPrefix: created.keyPrefix,
        rawKey, // Shown once only!
        warning: 'Store this key securely now — it will never be shown again.',
      });
    } catch (err) { next(err); }
  });

  router.post('/api/agents/:id/keys/:keyId/revoke', requireRole('Admin'), async (req, res, next) => {
    try {
      const updated = await prisma.agentApiKey.update({
        where: { id: req.params.keyId },
        data: { status: 'REVOKED', revokedAt: new Date() },
      });
      await appendAuditChain('operator', 'AGENT_KEY_REVOKED', req.params.id, `Revoked key ${updated.keyPrefix}`);
      return res.json({ id: updated.id, status: updated.status });
    } catch (err) { next(err); }
  });

  router.post('/api/agents/:id/keys/:keyId/rotate', requireRole('Admin'), async (req, res, next) => {
    try {
      await prisma.agentApiKey.update({
        where: { id: req.params.keyId },
        data: { status: 'REVOKED', revokedAt: new Date() },
      });
      const { rawKey, keyPrefix, keyHash } = generateAgentApiKey();
      const created = await prisma.agentApiKey.create({
        data: { agentId: req.params.id, name: 'Rotated Key', keyPrefix, keyHash, status: 'ACTIVE' },
      });
      await appendAuditChain('operator', 'AGENT_KEY_ROTATED', req.params.id, `Rotated key to ${keyPrefix}`);
      return res.json({ id: created.id, keyPrefix, rawKey });
    } catch (err) { next(err); }
  });

  // ─── Phase P: Incident Management ──────────────────────────────────────────
  router.get('/api/incidents', async (_req, res, next) => {
    try {
      let incidents = await prisma.incident.findMany({ orderBy: { createdAt: 'desc' }, take: 50 });
      if (incidents.length === 0) {
        const recentBlocked = await prisma.transaction.findMany({
          where: { status: 'BLOCKED' },
          orderBy: { createdAt: 'desc' },
          take: 3,
        });
        if (recentBlocked.length > 0) {
          await prisma.incident.create({
            data: {
              title: `Repeated policy blocks on ${recentBlocked[0].merchant}`,
              severity: 'HIGH',
              status: 'OPEN',
              owner: 'Compliance Officer',
              agentId: recentBlocked[0].agentId,
              transactionIds: recentBlocked.map(t => t.id),
              sourceRule: recentBlocked[0].reason,
              notes: [{ author: 'System', text: 'Auto-grouped from blocked payment telemetry', at: new Date().toISOString() }] as any,
              timeline: [{ event: 'Incident created automatically from blocked payments', at: new Date().toISOString() }] as any,
            },
          });
          incidents = await prisma.incident.findMany({ orderBy: { createdAt: 'desc' }, take: 50 });
        }
      }
      return res.json({ incidents });
    } catch (err) { next(err); }
  });

  router.post('/api/incidents', requireRole('Reviewer'), async (req, res, next) => {
    try {
      const { title, severity, agentId, transactionIds, sourceRule } = req.body || {};
      if (!title) return res.status(400).json({ error: 'title required' });
      const inc = await prisma.incident.create({
        data: {
          title: String(title),
          severity: severity || 'MEDIUM',
          status: 'OPEN',
          agentId: agentId || null,
          transactionIds: Array.isArray(transactionIds) ? transactionIds : [],
          sourceRule: sourceRule || null,
          notes: [] as any,
          timeline: [{ event: 'Incident opened manually', at: new Date().toISOString() }] as any,
        },
      });
      await appendAuditChain('operator', 'INCIDENT_CREATED', inc.id, `Opened ${inc.severity} incident: ${inc.title}`);
      return res.status(201).json(inc);
    } catch (err) { next(err); }
  });

  router.patch('/api/incidents/:id', requireRole('Reviewer'), async (req, res, next) => {
    try {
      const existing = await prisma.incident.findUnique({ where: { id: req.params.id } });
      if (!existing) return res.status(404).json({ error: 'Incident not found' });
      const { status, owner, severity } = req.body || {};
      const timeline = Array.isArray(existing.timeline) ? [...(existing.timeline as any[])] : [];
      if (status && status !== existing.status) {
        timeline.push({ event: `Status changed to ${status}`, at: new Date().toISOString() });
      }
      if (owner && owner !== existing.owner) {
        timeline.push({ event: `Assigned owner: ${owner}`, at: new Date().toISOString() });
      }
      const updated = await prisma.incident.update({
        where: { id: existing.id },
        data: {
          status: status || existing.status,
          owner: owner !== undefined ? owner : existing.owner,
          severity: severity || existing.severity,
          timeline: timeline as any,
        },
      });
      return res.json(updated);
    } catch (err) { next(err); }
  });

  router.post('/api/incidents/:id/notes', requireRole('Reviewer'), async (req, res, next) => {
    try {
      const existing = await prisma.incident.findUnique({ where: { id: req.params.id } });
      if (!existing) return res.status(404).json({ error: 'Incident not found' });
      const text = String(req.body?.text || '').trim();
      if (!text) return res.status(400).json({ error: 'Note text required' });
      const notes = Array.isArray(existing.notes) ? [...(existing.notes as any[])] : [];
      const timeline = Array.isArray(existing.timeline) ? [...(existing.timeline as any[])] : [];
      const at = new Date().toISOString();
      notes.push({ author: req.body?.author || 'Compliance Officer', text, at });
      timeline.push({ event: `Note added: ${text}`, at });
      const updated = await prisma.incident.update({
        where: { id: existing.id },
        data: { notes: notes as any, timeline: timeline as any },
      });
      return res.json(updated);
    } catch (err) { next(err); }
  });

  // ─── Phase Q: Policy as Code Templates, YAML/JSON Import/Export & Diff ─────
  router.get('/api/policies/templates', (_req, res) => {
    res.json({ templates: POLICY_TEMPLATES });
  });

  router.post('/api/policies/templates/:name/apply', requireRole('Admin'), async (req, res, next) => {
    try {
      const tpl = (POLICY_TEMPLATES as any)[req.params.name];
      if (!tpl) return res.status(404).json({ error: 'Template not found' });
      const current = await prisma.policyConfig.findFirst();
      const diff = current ? diffPolicies(current as any, tpl) : [];
      if (current) {
        await prisma.policyConfig.update({
          where: { id: current.id },
          data: {
            maxTxLimit: tpl.maxTxLimit,
            dailyBudget: tpl.dailyBudget,
            maxRiskScore: tpl.maxRiskScore,
            allowlistMode: tpl.allowlistMode,
            denylist: tpl.denylist,
            allowlist: tpl.allowlist,
            categoryCaps: tpl.categoryCaps,
          },
        });
        invalidatePolicyCache();
      }
      await appendAuditChain('operator', 'APPLY_POLICY_TEMPLATE', req.params.name, `Applied ${req.params.name} policy template (${diff.length} field changes)`);
      return res.json({ applied: req.params.name, diff });
    } catch (err) { next(err); }
  });

  router.get('/api/policies/export', async (req, res, next) => {
    try {
      const pol = await prisma.policyConfig.findFirst();
      const doc = {
        version: '2.0',
        maxTxLimit: pol?.maxTxLimit ?? 1000,
        dailyBudget: pol?.dailyBudget ?? 1500,
        maxRiskScore: pol?.maxRiskScore ?? 80,
        allowlistMode: pol?.allowlistMode ?? false,
        denylist: Array.isArray(pol?.denylist) ? pol.denylist : [],
        allowlist: Array.isArray(pol?.allowlist) ? pol.allowlist : [],
        categoryCaps: (pol?.categoryCaps as Record<string, number>) || {},
      };
      if (req.query.format === 'yaml') {
        res.setHeader('Content-Type', 'text/yaml; charset=utf-8');
        return res.send(policyToYaml(doc));
      }
      return res.json(doc);
    } catch (err) { next(err); }
  });

  router.post('/api/policies/import', requireRole('Admin'), async (req, res, next) => {
    try {
      const raw = typeof req.body === 'string' ? req.body : (req.body?.content || JSON.stringify(req.body));
      const parsed = parsePolicyYamlOrJson(raw);
      const current = await prisma.policyConfig.findFirst();
      const diff = current ? diffPolicies(current as any, parsed) : [];
      if (req.body?.dryRun) {
        return res.json({ dryRun: true, parsed, diff });
      }
      if (current) {
        await prisma.policyConfig.update({
          where: { id: current.id },
          data: {
            maxTxLimit: parsed.maxTxLimit,
            dailyBudget: parsed.dailyBudget,
            maxRiskScore: parsed.maxRiskScore,
            allowlistMode: parsed.allowlistMode,
            denylist: parsed.denylist,
            allowlist: parsed.allowlist,
            categoryCaps: parsed.categoryCaps,
          },
        });
        invalidatePolicyCache();
      }
      await appendAuditChain('operator', 'IMPORT_POLICY_AS_CODE', 'policy-config', `Imported policy-as-code (${diff.length} changes)`);
      return res.json({ applied: true, parsed, diff });
    } catch (err) { next(err); }
  });

  // ─── Phase R: Notifications & Scheduled Reports ────────────────────────────
  router.get('/api/notifications', async (_req, res, next) => {
    try {
      let list = await prisma.notification.findMany({ orderBy: { createdAt: 'desc' }, take: 30 });
      if (list.length === 0) {
        await prisma.notification.create({
          data: {
            title: 'SentriPay Guard v3 Active',
            message: 'Rule engine v2, x402 guards, Ed25519 mandates, and incident grouping are online.',
            severity: 'INFO',
            category: 'SYSTEM',
            link: '/posture',
          },
        });
        list = await prisma.notification.findMany({ orderBy: { createdAt: 'desc' }, take: 30 });
      }
      return res.json({ notifications: list, unreadCount: list.filter(n => !n.read).length });
    } catch (err) { next(err); }
  });

  router.post('/api/notifications/:id/read', async (req, res, next) => {
    try {
      const n = await prisma.notification.update({ where: { id: req.params.id }, data: { read: true } });
      return res.json(n);
    } catch (err) { next(err); }
  });

  router.post('/api/notifications/read-all', async (_req, res, next) => {
    try {
      await prisma.notification.updateMany({ where: { read: false }, data: { read: true } });
      return res.json({ ok: true });
    } catch (err) { next(err); }
  });

  router.get('/api/reports/scheduled', async (_req, res, next) => {
    try {
      let reports = await prisma.scheduledReport.findMany({ orderBy: { createdAt: 'desc' } });
      if (reports.length === 0) {
        await prisma.scheduledReport.create({
          data: { name: 'Daily Policy Compliance Digest', cadence: 'DAILY', format: 'PDF', enabled: true, lastRunAt: new Date() },
        });
        reports = await prisma.scheduledReport.findMany({ orderBy: { createdAt: 'desc' } });
      }
      return res.json({ reports });
    } catch (err) { next(err); }
  });

  router.post('/api/reports/scheduled', requireRole('Admin'), async (req, res, next) => {
    try {
      const { name, cadence } = req.body || {};
      const rep = await prisma.scheduledReport.create({
        data: { name: name || 'Weekly Compliance Report', cadence: cadence === 'WEEKLY' ? 'WEEKLY' : 'DAILY', format: 'PDF', enabled: true },
      });
      return res.status(201).json(rep);
    } catch (err) { next(err); }
  });

  // ─── Phase S & T: Onboarding Progress, Metrics (p95) & OpenAPI Spec ────────
  router.get('/api/onboarding/progress', async (_req, res, next) => {
    try {
      const [agentCount, mandateCount, txCount, playbookCount] = await Promise.all([
        prisma.agent.count(),
        prisma.agentMandate.count({ where: { status: 'ACTIVE' } }),
        prisma.transaction.count(),
        prisma.playbook.count({ where: { enabled: true } }),
      ]);
      const steps = [
        { id: 'agent', label: 'Create an AI agent', done: agentCount > 0, link: '/agents' },
        { id: 'mandate', label: 'Issue a signed Intent Mandate', done: mandateCount > 0, link: '/agents/agent-alpha-001' },
        { id: 'payment', label: 'Send a test payment intent', done: txCount > 0, link: '/policies' },
        { id: 'playbook', label: 'Enable a response playbook', done: playbookCount > 0, link: '/posture' },
      ];
      const completed = steps.filter(s => s.done).length;
      return res.json({ completed, total: steps.length, steps });
    } catch (err) { next(err); }
  });

  router.get('/api/metrics', (_req, res) => {
    res.json({
      uptimeSeconds: Math.round(process.uptime()),
      decisionLatency: decisionLatencyTracker.getStats(),
      settlementMode: settlementAdapter.mode,
      timestamp: new Date().toISOString(),
    });
  });

  // ─── Consolidated Single-Call Dashboard Summary ────────────────────────────
  router.get('/api/dashboard-summary', async (req, res, next) => {
    try {
      const rangeParam = (req.query.range as string) || '24h';
      const rangeMap: Record<string, number> = { '1h': 1, '24h': 24, '7d': 168 };
      const hours = rangeMap[rangeParam] || 24;
      const now = Date.now();
      const since = new Date(now - hours * 3600_000);
      const since24h = new Date(now - 24 * 3600_000);

      const [txs, reviewQueueCount, agents, policy] = await Promise.all([
        prisma.transaction.findMany({
          where: { createdAt: { gte: since } },
          orderBy: { createdAt: 'desc' },
          take: 200,
        }),
        prisma.transaction.count({ where: { status: { in: ['FLAGGED', 'PENDING_REVIEW'] } } }),
        prisma.agent.findMany({ orderBy: { createdAt: 'asc' } }),
        prisma.policyConfig.findFirst(),
      ]);

      const approvedTxs = txs.filter(t => t.status === 'APPROVED');
      const blockedTxs = txs.filter(t => t.status === 'BLOCKED');
      const flaggedTxs = txs.filter(t => t.status === 'FLAGGED');
      const total = txs.length;
      const totalSpend = Math.round(approvedTxs.reduce((s, t) => s + t.amount, 0) * 100) / 100;
      const approvalRate = total > 0 ? Math.round((approvedTxs.length / total) * 1000) / 10 : 0;

      // Hourly / bucketed chart series
      const buckets = new Map<string, { time: string; approved: number; blocked: number; flagged: number; approvedAmount: number; blockedAmount: number; flaggedAmount: number }>();
      for (const t of [...txs].reverse()) {
        const d = new Date(t.createdAt);
        const key = `${String(d.getHours()).padStart(2, '0')}:00`;
        const b = buckets.get(key) || { time: key, approved: 0, blocked: 0, flagged: 0, approvedAmount: 0, blockedAmount: 0, flaggedAmount: 0 };
        if (t.status === 'APPROVED') { b.approved++; b.approvedAmount = Math.round((b.approvedAmount + t.amount) * 100) / 100; }
        else if (t.status === 'BLOCKED') { b.blocked++; b.blockedAmount = Math.round((b.blockedAmount + t.amount) * 100) / 100; }
        else { b.flagged++; b.flaggedAmount = Math.round((b.flaggedAmount + t.amount) * 100) / 100; }
        buckets.set(key, b);
      }

      const spent24h = Math.round(
        approvedTxs.filter(t => new Date(t.createdAt) >= since24h).reduce((s, t) => s + t.amount, 0) * 100
      ) / 100;
      const dailyBudget = policy?.dailyBudget ?? 2000;

      const spendByAgent = new Map<string, { spend: number; txCount: number }>();
      for (const t of txs) {
        const cur = spendByAgent.get(t.agentId) || { spend: 0, txCount: 0 };
        cur.txCount++;
        if (t.status === 'APPROVED') cur.spend = Math.round((cur.spend + t.amount) * 100) / 100;
        spendByAgent.set(t.agentId, cur);
      }

      return res.json({
        range: rangeParam,
        stats: {
          total,
          approved: approvedTxs.length,
          blocked: blockedTxs.length,
          flagged: flaggedTxs.length,
          approvalRate,
          totalSpend,
        },
        budget: {
          spent: spent24h,
          limit: dailyBudget,
          remaining: Math.max(0, Math.round((dailyBudget - spent24h) * 100) / 100),
          utilization: dailyBudget > 0 ? Math.round((spent24h / dailyBudget) * 1000) / 10 : 0,
        },
        chart: Array.from(buckets.values()),
        agents: agents.map(a => ({
          ...a,
          spend24h: spendByAgent.get(a.id)?.spend || 0,
          txCount: spendByAgent.get(a.id)?.txCount || 0,
        })),
        reviewQueueCount,
        transactions: txs.slice(0, 50),
      });
    } catch (err) { next(err); }
  });

  router.get('/api/openapi.json', (_req, res) => {
    res.json({
      openapi: '3.0.3',
      info: {
        title: 'SentriPay Policy Enforcement API',
        version: '3.0.0',
        description: 'Deterministic x402 payment policy guard, Ed25519 mandates, Red Team, incidents, and audit chain API.',
      },
      paths: {
        '/health': { get: { summary: 'Database & gateway health check' } },
        '/api/payment-intent': { post: { summary: 'Evaluate and optionally settle an autonomous agent payment intent' } },
        '/api/simulate': { post: { summary: 'Dry-run policy evaluation without saving or settling' } },
        '/api/transactions': { get: { summary: 'List transactions with range, status, agent, merchant filters' } },
        '/api/review-queue': { get: { summary: 'List flagged payments awaiting human triage' } },
        '/api/incidents': { get: { summary: 'List grouped security incidents' }, post: { summary: 'Create an incident' } },
        '/api/red-team/run': { post: { summary: 'Run all 15 deterministic Red Team attacks' } },
        '/api/posture': { get: { summary: 'Get control health, mandate coverage, and recommendations' } },
        '/api/audit-chain/verify': { post: { summary: 'Verify SHA-256 tamper-evident audit chain integrity' } },
        '/api/policies/export': { get: { summary: 'Export full policy-as-code in JSON or YAML' } },
        '/api/metrics': { get: { summary: 'Gateway uptime and p50/p95/p99 decision latency metrics' } },
      },
    });
  });

  return router;
}
