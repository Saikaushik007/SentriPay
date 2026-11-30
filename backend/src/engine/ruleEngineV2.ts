/**
 * SentriPay Rule Engine v2
 * Programmable, deterministic rule language with AND/OR condition trees,
 * rich field evaluators (amount, merchant, category, agent, timeOfDay, velocity, domain, x402),
 * and deterministic enforcement actions (BLOCK, FLAG, REQUIRE_APPROVAL, NOTIFY).
 */

export type RuleAction = 'BLOCK' | 'FLAG' | 'REQUIRE_APPROVAL' | 'NOTIFY';

export type FieldComparator =
  | '>' | '>=' | '<' | '<=' | '==' | '!='
  | 'equals' | 'not_equals' | 'contains' | 'not_contains'
  | 'in' | 'not_in' | 'starts_with' | 'ends_with'
  | 'between' | 'outside';

export type ConditionField =
  | 'amount'
  | 'merchant'
  | 'category'
  | 'agent'
  | 'agentId'
  | 'timeOfDay'
  | 'velocity'
  | 'domain'
  | 'endpoint'
  | 'quoteMismatch'
  | 'duplicatePayment'
  | 'loopDetected'
  | 'mandateInvalid';

export interface SimpleCondition {
  field: ConditionField;
  comparator: FieldComparator;
  value: string | number | boolean | (string | number)[];
}

export interface ConditionGroup {
  operator: 'AND' | 'OR';
  conditions: (SimpleCondition | ConditionGroup)[];
}

export interface ProgrammableRule {
  id: string;
  name: string;
  description?: string;
  enabled: boolean;
  priority?: number;
  trigger: 'PAYMENT_INTENT' | 'X402_QUOTE' | 'SETTLEMENT';
  conditionGroup: ConditionGroup;
  action: RuleAction;
  reason: string;
}

export interface RuleEvaluationItem {
  rule: string;
  passed: boolean;
  limitValue: string;
  actualValue: string;
  message: string;
  action?: RuleAction;
}

export interface RuleEvaluationContext {
  tx: {
    amount: number;
    merchant: string;
    agentId: string;
    category?: string;
    domain?: string;
    endpoint?: string;
    quote?: {
      recipient?: string;
      price?: number;
      asset?: string;
    };
    idempotencyKey?: string;
    createdAt?: Date | string;
  };
  agent?: {
    id: string;
    name?: string;
    status: string;
    dailyBudget: number;
  } | null;
  velocity1s?: number;
  velocity1h?: number;
  isQuoteMismatch?: boolean;
  isDuplicate?: boolean;
  isLoopDetected?: boolean;
  isMandateInvalid?: boolean;
  mandateReason?: string;
}

// Helper to infer or resolve category
export function inferCategory(merchant: string, explicitCategory?: string): string {
  if (explicitCategory && explicitCategory.trim()) return explicitCategory.trim();
  const lower = merchant.toLowerCase();
  if (lower.includes('aws') || lower.includes('google cloud') || lower.includes('azure') || lower.includes('vercel') || lower.includes('cloudflare')) {
    return 'Cloud Infrastructure';
  }
  if (lower.includes('openai') || lower.includes('anthropic') || lower.includes('hugging') || lower.includes('replicate') || lower.includes('together')) {
    return 'AI Compute';
  }
  if (lower.includes('github') || lower.includes('gitlab') || lower.includes('datadog') || lower.includes('sentry') || lower.includes('slack')) {
    return 'Developer Tools';
  }
  if (lower.includes('darkweb') || lower.includes('shady') || lower.includes('crypto') || lower.includes('torrent')) {
    return 'High-Risk Vendor';
  }
  return 'General SaaS';
}

// Helper to infer domain
export function inferDomain(merchant: string, explicitDomain?: string): string {
  if (explicitDomain && explicitDomain.trim()) return explicitDomain.trim();
  const lower = merchant.toLowerCase().trim();
  if (lower.includes('aws')) return 'aws.amazon.com';
  if (lower.includes('vercel')) return 'vercel.com';
  if (lower.includes('openai')) return 'api.openai.com';
  if (lower.includes('anthropic')) return 'api.anthropic.com';
  if (lower.includes('github')) return 'github.com';
  if (lower.includes('darkweb')) return 'darkweb-compute.onion';
  if (lower.includes('shady')) return 'shady-ai.xyz';
  if (lower.includes('cryptogpu')) return 'cryptogpurental.xyz';
  return `${lower.replace(/[^a-z0-9]/g, '')}.com`;
}

// Evaluate a single condition against the context
export function evaluateCondition(cond: SimpleCondition, ctx: RuleEvaluationContext): boolean {
  const { tx, agent } = ctx;
  const merchant = tx.merchant || '';
  const category = inferCategory(merchant, tx.category);
  const domain = inferDomain(merchant, tx.domain);

  let actual: any;
  switch (cond.field) {
    case 'amount':
      actual = Number(tx.amount);
      break;
    case 'merchant':
      actual = merchant;
      break;
    case 'category':
      actual = category;
      break;
    case 'agent':
    case 'agentId':
      actual = tx.agentId;
      break;
    case 'velocity':
      actual = Number(ctx.velocity1s ?? 1);
      break;
    case 'domain':
      actual = domain;
      break;
    case 'endpoint':
      actual = tx.endpoint || '';
      break;
    case 'timeOfDay': {
      const d = tx.createdAt ? new Date(tx.createdAt) : new Date();
      const hours = d.getUTCHours();
      const minutes = d.getUTCMinutes();
      actual = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
      break;
    }
    case 'quoteMismatch':
      actual = Boolean(ctx.isQuoteMismatch);
      break;
    case 'duplicatePayment':
      actual = Boolean(ctx.isDuplicate);
      break;
    case 'loopDetected':
      actual = Boolean(ctx.isLoopDetected);
      break;
    case 'mandateInvalid':
      actual = Boolean(ctx.isMandateInvalid);
      break;
    default:
      actual = (tx as any)[cond.field];
  }

  const target = cond.value;

  switch (cond.comparator) {
    case '>':
      return Number(actual) > Number(target);
    case '>=':
      return Number(actual) >= Number(target);
    case '<':
      return Number(actual) < Number(target);
    case '<=':
      return Number(actual) <= Number(target);
    case '==':
    case 'equals':
      if (typeof actual === 'string' && typeof target === 'string') {
        return actual.toLowerCase().trim() === target.toLowerCase().trim();
      }
      return actual == target;
    case '!=':
    case 'not_equals':
      if (typeof actual === 'string' && typeof target === 'string') {
        return actual.toLowerCase().trim() !== target.toLowerCase().trim();
      }
      return actual != target;
    case 'contains':
      if (typeof actual === 'string') {
        return actual.toLowerCase().includes(String(target).toLowerCase().trim());
      }
      if (Array.isArray(actual)) {
        return actual.includes(target);
      }
      return false;
    case 'not_contains':
      if (typeof actual === 'string') {
        return !actual.toLowerCase().includes(String(target).toLowerCase().trim());
      }
      return true;
    case 'in':
      if (Array.isArray(target)) {
        const lowerTarget = target.map(t => String(t).toLowerCase().trim());
        return lowerTarget.includes(String(actual).toLowerCase().trim());
      }
      return String(target).toLowerCase().includes(String(actual).toLowerCase());
    case 'not_in':
      if (Array.isArray(target)) {
        const lowerTarget = target.map(t => String(t).toLowerCase().trim());
        return !lowerTarget.includes(String(actual).toLowerCase().trim());
      }
      return !String(target).toLowerCase().includes(String(actual).toLowerCase());
    case 'starts_with':
      return String(actual).toLowerCase().startsWith(String(target).toLowerCase());
    case 'ends_with':
      return String(actual).toLowerCase().endsWith(String(target).toLowerCase());
    case 'between': {
      // Example target: "09:00-17:00" or [100, 500]
      if (Array.isArray(target) && target.length === 2) {
        return Number(actual) >= Number(target[0]) && Number(actual) <= Number(target[1]);
      }
      if (typeof target === 'string' && target.includes('-')) {
        const [start, end] = target.split('-');
        return String(actual) >= start.trim() && String(actual) <= end.trim();
      }
      return false;
    }
    case 'outside': {
      if (Array.isArray(target) && target.length === 2) {
        return Number(actual) < Number(target[0]) || Number(actual) > Number(target[1]);
      }
      if (typeof target === 'string' && target.includes('-')) {
        const [start, end] = target.split('-');
        return String(actual) < start.trim() || String(actual) > end.trim();
      }
      return false;
    }
    default:
      return false;
  }
}

// Evaluate a ConditionGroup (handles nested AND / OR groups)
export function evaluateConditionGroup(group: ConditionGroup, ctx: RuleEvaluationContext): boolean {
  if (!group || !Array.isArray(group.conditions) || group.conditions.length === 0) {
    return false;
  }

  if (group.operator === 'OR') {
    return group.conditions.some(child => {
      if ('operator' in child) {
        return evaluateConditionGroup(child as ConditionGroup, ctx);
      }
      return evaluateCondition(child as SimpleCondition, ctx);
    });
  }

  // Default is 'AND'
  return group.conditions.every(child => {
    if ('operator' in child) {
      return evaluateConditionGroup(child as ConditionGroup, ctx);
    }
    return evaluateCondition(child as SimpleCondition, ctx);
  });
}

// Evaluate a single programmable rule
export function evaluateProgrammableRule(rule: ProgrammableRule, ctx: RuleEvaluationContext): RuleEvaluationItem {
  if (!rule.enabled) {
    return {
      rule: rule.name,
      passed: true,
      limitValue: 'Rule Disabled',
      actualValue: 'Skipped',
      message: `${rule.name} is currently disabled`,
      action: rule.action
    };
  }

  const triggered = evaluateConditionGroup(rule.conditionGroup, ctx);

  if (triggered) {
    // Condition matched: enforcement action takes effect!
    const isPassing = rule.action === 'NOTIFY';
    return {
      rule: rule.name,
      passed: isPassing,
      limitValue: `Enforce ${rule.action}`,
      actualValue: 'Condition Triggered',
      message: rule.reason || `Triggered rule: ${rule.name} (${rule.action})`,
      action: rule.action
    };
  }

  return {
    rule: rule.name,
    passed: true,
    limitValue: `Guarded (${rule.action})`,
    actualValue: 'Compliant',
    message: `${rule.name} evaluation passed`,
    action: rule.action
  };
}

// Evaluate an array of programmable rules
export function evaluateAllProgrammableRules(rules: ProgrammableRule[], ctx: RuleEvaluationContext): {
  evaluations: RuleEvaluationItem[];
  overallStatus: 'APPROVED' | 'BLOCKED' | 'FLAGGED';
  primaryReason: string | null;
} {
  const evaluations: RuleEvaluationItem[] = [];
  let overallStatus: 'APPROVED' | 'BLOCKED' | 'FLAGGED' = 'APPROVED';
  let primaryReason: string | null = null;

  // Sort by priority (higher priority evaluated first)
  const sorted = [...rules].sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));

  for (const rule of sorted) {
    const item = evaluateProgrammableRule(rule, ctx);
    evaluations.push(item);

    if (!item.passed) {
      if (item.action === 'BLOCK') {
        overallStatus = 'BLOCKED';
        if (!primaryReason) primaryReason = item.message;
      } else if (item.action === 'FLAG' || item.action === 'REQUIRE_APPROVAL') {
        if (overallStatus !== 'BLOCKED') {
          overallStatus = 'FLAGGED';
          if (!primaryReason) primaryReason = item.message;
        }
      }
    }
  }

  return { evaluations, overallStatus, primaryReason };
}

// Seed default programmable rules for Sentinel Guard v2
export const DEFAULT_PROGRAMMABLE_RULES: ProgrammableRule[] = [
  {
    id: 'rule-high-amount-cap',
    name: 'High Amount Single Transaction Cap',
    description: 'Enforces hard limit for single transaction values over $2,500 across all agents',
    enabled: true,
    priority: 100,
    trigger: 'PAYMENT_INTENT',
    conditionGroup: {
      operator: 'AND',
      conditions: [
        { field: 'amount', comparator: '>', value: 2500 }
      ]
    },
    action: 'BLOCK',
    reason: 'Single payment exceeds maximum hard threshold cap of $2,500.00'
  },
  {
    id: 'rule-high-risk-tld',
    name: 'Suspicious TLD & Darkweb Domain Interceptor',
    description: 'Immediately blocks payment intents pointing to untrusted or high-risk TLDs',
    enabled: true,
    priority: 95,
    trigger: 'PAYMENT_INTENT',
    conditionGroup: {
      operator: 'OR',
      conditions: [
        { field: 'domain', comparator: 'ends_with', value: '.onion' },
        { field: 'domain', comparator: 'ends_with', value: '.xyz' },
        { field: 'domain', comparator: 'ends_with', value: '.top' },
        { field: 'category', comparator: 'equals', value: 'High-Risk Vendor' }
      ]
    },
    action: 'BLOCK',
    reason: 'Merchant domain matches restricted or untrusted top-level domain list'
  },
  {
    id: 'rule-off-hours-high-spend',
    name: 'Off-Hours High Compute Spend Guard',
    description: 'Flags payments exceeding $800 during anomalous off-peak hours (01:00-05:00 UTC) for human dual-signature approval',
    enabled: true,
    priority: 85,
    trigger: 'PAYMENT_INTENT',
    conditionGroup: {
      operator: 'AND',
      conditions: [
        { field: 'amount', comparator: '>=', value: 800 },
        { field: 'timeOfDay', comparator: 'between', value: '01:00-05:00' }
      ]
    },
    action: 'REQUIRE_APPROVAL',
    reason: 'High-value compute payment submitted during anomalous off-hours window requires dual approval'
  },
  {
    id: 'rule-burst-velocity',
    name: 'Runaway Agent Velocity Burst Breaker',
    description: 'Halts payment bursts exceeding 3 transactions per second to stop runaway agent loops',
    enabled: true,
    priority: 90,
    trigger: 'PAYMENT_INTENT',
    conditionGroup: {
      operator: 'AND',
      conditions: [
        { field: 'velocity', comparator: '>', value: 3 }
      ]
    },
    action: 'BLOCK',
    reason: 'Agent exceeded velocity frequency cap (>3 tx/sec), indicating a runaway execution loop'
  },
  {
    id: 'rule-agent-gamma-guard',
    name: 'Agent Gamma Pipeline Review Threshold',
    description: 'Directs data pipeline agent transactions above $500 into human review queue',
    enabled: true,
    priority: 70,
    trigger: 'PAYMENT_INTENT',
    conditionGroup: {
      operator: 'AND',
      conditions: [
        { field: 'agentId', comparator: 'equals', value: 'agent-gamma-003' },
        { field: 'amount', comparator: '>', value: 500 }
      ]
    },
    action: 'FLAG',
    reason: 'Data Pipeline agent transaction above $500.00 flagged for compliance review'
  }
];
