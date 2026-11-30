import prisma from '../prismaClient';
import {
  DEFAULT_PROGRAMMABLE_RULES,
  ProgrammableRule,
  evaluateAllProgrammableRules,
  RuleEvaluationContext
} from './ruleEngineV2';

export async function getActiveRuleset(): Promise<{
  id: string;
  version: number;
  status: string;
  name: string;
  description: string | null;
  rules: ProgrammableRule[];
  publishedAt: Date | null;
  publishedBy: string | null;
}> {
  let active = await prisma.policyRuleVersion.findFirst({
    where: { status: 'ACTIVE' },
    orderBy: { version: 'desc' }
  });

  if (!active) {
    // Bootstrap initial version 1 if none exists
    active = await prisma.policyRuleVersion.create({
      data: {
        version: 1,
        status: 'ACTIVE',
        name: 'Sentinel Guard v2 Standard Ruleset',
        description: 'Base deterministic programmable rules for autonomous agent payment governance',
        rules: DEFAULT_PROGRAMMABLE_RULES as any,
        publishedAt: new Date(),
        publishedBy: 'system-bootstrap'
      }
    });

    await prisma.ruleAuditLog.create({
      data: {
        action: 'BOOTSTRAP',
        version: 1,
        detail: 'Initialized Sentinel Guard v2 Standard Ruleset with 5 programmable rules',
        actor: 'system'
      }
    });
  }

  return {
    ...active,
    rules: (active.rules as unknown as ProgrammableRule[]) || []
  };
}

export async function getDraftRuleset(): Promise<{
  id: string;
  version: number;
  status: string;
  name: string;
  description: string | null;
  rules: ProgrammableRule[];
  updatedAt: Date;
} | null> {
  const draft = await prisma.policyRuleVersion.findFirst({
    where: { status: 'DRAFT' },
    orderBy: { updatedAt: 'desc' }
  });

  if (!draft) return null;

  return {
    ...draft,
    rules: (draft.rules as unknown as ProgrammableRule[]) || []
  };
}

export async function saveDraftRuleset(data: {
  name?: string;
  description?: string;
  rules: ProgrammableRule[];
  actor?: string;
}) {
  const active = await getActiveRuleset();
  const nextVersionNumber = active.version + 1;

  let draft = await prisma.policyRuleVersion.findFirst({
    where: { status: 'DRAFT' }
  });

  if (draft) {
    draft = await prisma.policyRuleVersion.update({
      where: { id: draft.id },
      data: {
        name: data.name || draft.name,
        description: data.description ?? draft.description,
        rules: data.rules as any,
        updatedAt: new Date()
      }
    });
  } else {
    draft = await prisma.policyRuleVersion.create({
      data: {
        version: nextVersionNumber,
        status: 'DRAFT',
        name: data.name || `Sentinel Ruleset v${nextVersionNumber} (Draft)`,
        description: data.description || 'Draft ruleset pending verification and publish',
        rules: data.rules as any
      }
    });
  }

  await prisma.ruleAuditLog.create({
    data: {
      action: 'UPDATE_DRAFT',
      version: draft.version,
      previousVersion: active.version,
      detail: `Saved draft ruleset with ${data.rules.length} programmable rules`,
      actor: data.actor || 'security-admin'
    }
  });

  return {
    ...draft,
    rules: (draft.rules as unknown as ProgrammableRule[]) || []
  };
}

export async function publishRuleset(data: {
  rules?: ProgrammableRule[];
  name?: string;
  description?: string;
  actor?: string;
}) {
  const active = await getActiveRuleset();
  const rulesToPublish = data.rules || active.rules;
  const newVersion = active.version + 1;

  // 1. Archive current active
  await prisma.policyRuleVersion.update({
    where: { id: active.id },
    data: { status: 'ARCHIVED' }
  });

  // 2. Delete any existing DRAFT that was pending
  await prisma.policyRuleVersion.deleteMany({
    where: { status: 'DRAFT' }
  });

  // 3. Create new ACTIVE version
  const published = await prisma.policyRuleVersion.create({
    data: {
      version: newVersion,
      status: 'ACTIVE',
      name: data.name || `Sentinel Guard v2 Ruleset (v${newVersion})`,
      description: data.description || `Published ruleset v${newVersion}`,
      rules: rulesToPublish as any,
      publishedAt: new Date(),
      publishedBy: data.actor || 'security-admin'
    }
  });

  // 4. Log in Audit Trail
  await prisma.ruleAuditLog.create({
    data: {
      action: 'PUBLISH',
      version: newVersion,
      previousVersion: active.version,
      detail: `Published ruleset v${newVersion} with ${rulesToPublish.length} rules`,
      actor: data.actor || 'security-admin'
    }
  });

  return {
    ...published,
    rules: rulesToPublish
  };
}

export async function rollbackToVersion(targetVersion: number, actor: string = 'security-admin') {
  const target = await prisma.policyRuleVersion.findUnique({
    where: { version: targetVersion }
  });

  if (!target) {
    throw new Error(`Ruleset version ${targetVersion} not found in version history`);
  }

  const currentActive = await getActiveRuleset();

  // Create a new version representing the rollback state
  const nextVersion = currentActive.version + 1;

  await prisma.policyRuleVersion.update({
    where: { id: currentActive.id },
    data: { status: 'ARCHIVED' }
  });

  const rolledBack = await prisma.policyRuleVersion.create({
    data: {
      version: nextVersion,
      status: 'ACTIVE',
      name: `Rollback to v${targetVersion} (v${nextVersion})`,
      description: `Restored rules configuration from version ${targetVersion}`,
      rules: target.rules as any,
      publishedAt: new Date(),
      publishedBy: actor
    }
  });

  await prisma.ruleAuditLog.create({
    data: {
      action: 'ROLLBACK',
      version: nextVersion,
      previousVersion: currentActive.version,
      detail: `Rolled back policy rules from v${currentActive.version} to match historical v${targetVersion}`,
      actor
    }
  });

  return {
    ...rolledBack,
    rules: (rolledBack.rules as unknown as ProgrammableRule[]) || []
  };
}

export async function testRulesOnHistory(rules: ProgrammableRule[], days: number = 7) {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const txs = await prisma.transaction.findMany({
    where: { createdAt: { gte: since } },
    orderBy: { createdAt: 'desc' },
    take: 300
  });

  let blockedCount = 0;
  let flaggedCount = 0;
  let approvedCount = 0;
  const affected: any[] = [];

  for (const t of txs) {
    const ctx: RuleEvaluationContext = {
      tx: {
        amount: t.amount,
        merchant: t.merchant,
        agentId: t.agentId,
        domain: (t as any).domain || undefined,
        endpoint: (t as any).endpoint || undefined,
        createdAt: t.createdAt
      },
      velocity1s: 1
    };

    const res = evaluateAllProgrammableRules(rules, ctx);

    if (res.overallStatus === 'BLOCKED') {
      blockedCount++;
      if (affected.length < 20) {
        affected.push({
          id: t.id,
          amount: t.amount,
          merchant: t.merchant,
          agentId: t.agentId,
          status: 'BLOCKED',
          reason: res.primaryReason,
          originalStatus: t.status,
          createdAt: t.createdAt
        });
      }
    } else if (res.overallStatus === 'FLAGGED') {
      flaggedCount++;
      if (affected.length < 20) {
        affected.push({
          id: t.id,
          amount: t.amount,
          merchant: t.merchant,
          agentId: t.agentId,
          status: 'FLAGGED',
          reason: res.primaryReason,
          originalStatus: t.status,
          createdAt: t.createdAt
        });
      }
    } else {
      approvedCount++;
    }
  }

  return {
    total: txs.length,
    windowDays: days,
    blocked: blockedCount,
    flagged: flaggedCount,
    approved: approvedCount,
    affected
  };
}
