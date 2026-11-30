import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  evaluateCondition,
  evaluateConditionGroup,
  evaluateProgrammableRule,
  evaluateAllProgrammableRules,
  inferCategory,
  inferDomain,
  DEFAULT_PROGRAMMABLE_RULES,
  ProgrammableRule,
  RuleEvaluationContext
} from './ruleEngineV2';

describe('Rule Engine v2 - Programmable Policy Rules', () => {
  it('1. Infers categories and domains deterministically', () => {
    assert.strictEqual(inferCategory('AWS Compute'), 'Cloud Infrastructure');
    assert.strictEqual(inferCategory('OpenAI API'), 'AI Compute');
    assert.strictEqual(inferCategory('GitHub Copilot'), 'Developer Tools');
    assert.strictEqual(inferCategory('DarkWeb Compute'), 'High-Risk Vendor');

    assert.strictEqual(inferDomain('AWS Compute'), 'aws.amazon.com');
    assert.strictEqual(inferDomain('DarkWeb Compute'), 'darkweb-compute.onion');
    assert.strictEqual(inferDomain('Custom Merchant', 'custom.domain.io'), 'custom.domain.io');
  });

  it('2. Evaluates simple conditions on numeric, text, and domain fields', () => {
    const ctx: RuleEvaluationContext = {
      tx: {
        amount: 250,
        merchant: 'Vercel Infrastructure',
        agentId: 'agent-alpha-001',
        domain: 'vercel.com'
      },
      velocity1s: 1
    };

    assert.strictEqual(evaluateCondition({ field: 'amount', comparator: '>', value: 200 }, ctx), true);
    assert.strictEqual(evaluateCondition({ field: 'amount', comparator: '<', value: 200 }, ctx), false);
    assert.strictEqual(evaluateCondition({ field: 'merchant', comparator: 'contains', value: 'Vercel' }, ctx), true);
    assert.strictEqual(evaluateCondition({ field: 'category', comparator: 'equals', value: 'Cloud Infrastructure' }, ctx), true);
    assert.strictEqual(evaluateCondition({ field: 'domain', comparator: 'ends_with', value: '.com' }, ctx), true);
  });

  it('3. Evaluates AND condition groups (all must match)', () => {
    const ctx: RuleEvaluationContext = {
      tx: {
        amount: 1500,
        merchant: 'OpenAI API',
        agentId: 'agent-beta-002',
        domain: 'api.openai.com'
      },
      velocity1s: 2
    };

    // Both match -> true
    const group1 = {
      operator: 'AND' as const,
      conditions: [
        { field: 'amount' as const, comparator: '>=' as const, value: 1000 },
        { field: 'category' as const, comparator: 'equals' as const, value: 'AI Compute' }
      ]
    };
    assert.strictEqual(evaluateConditionGroup(group1, ctx), true);

    // One fails -> false
    const group2 = {
      operator: 'AND' as const,
      conditions: [
        { field: 'amount' as const, comparator: '>=' as const, value: 1000 },
        { field: 'agentId' as const, comparator: 'equals' as const, value: 'agent-alpha-001' }
      ]
    };
    assert.strictEqual(evaluateConditionGroup(group2, ctx), false);
  });

  it('4. Evaluates OR condition groups (any must match)', () => {
    const ctx: RuleEvaluationContext = {
      tx: {
        amount: 50,
        merchant: 'Suspicious Provider',
        agentId: 'agent-alpha-001',
        domain: 'shady-tools.xyz'
      },
      velocity1s: 1
    };

    const group = {
      operator: 'OR' as const,
      conditions: [
        { field: 'amount' as const, comparator: '>', value: 1000 },
        { field: 'domain' as const, comparator: 'ends_with' as const, value: '.xyz' }
      ]
    };
    assert.strictEqual(evaluateConditionGroup(group, ctx), true);
  });

  it('5. Evaluates nested AND/OR condition trees', () => {
    const ctx: RuleEvaluationContext = {
      tx: {
        amount: 900,
        merchant: 'CryptoGpuRental.xyz',
        agentId: 'agent-gamma-003',
        domain: 'cryptogpurental.xyz'
      },
      velocity1s: 4
    };

    // (amount > 500 AND agentId == agent-gamma-003) AND (velocity > 3 OR domain ends_with .xyz)
    const complexGroup = {
      operator: 'AND' as const,
      conditions: [
        {
          operator: 'AND' as const,
          conditions: [
            { field: 'amount' as const, comparator: '>', value: 500 },
            { field: 'agentId' as const, comparator: 'equals' as const, value: 'agent-gamma-003' }
          ]
        },
        {
          operator: 'OR' as const,
          conditions: [
            { field: 'velocity' as const, comparator: '>', value: 3 },
            { field: 'domain' as const, comparator: 'ends_with' as const, value: '.xyz' }
          ]
        }
      ]
    };

    assert.strictEqual(evaluateConditionGroup(complexGroup, ctx), true);
  });

  it('6. Blocks payment when a BLOCK rule triggers with a plain-English reason', () => {
    const rule: ProgrammableRule = {
      id: 'rule-test-block',
      name: 'Max Spend Block',
      enabled: true,
      trigger: 'PAYMENT_INTENT',
      conditionGroup: {
        operator: 'AND',
        conditions: [
          { field: 'amount', comparator: '>', value: 1000 }
        ]
      },
      action: 'BLOCK',
      reason: 'Transaction exceeds $1,000 threshold cap'
    };

    const result = evaluateProgrammableRule(rule, {
      tx: { amount: 1500, merchant: 'Test Merchant', agentId: 'agent-alpha-001' }
    });

    assert.strictEqual(result.passed, false);
    assert.strictEqual(result.action, 'BLOCK');
    assert.strictEqual(result.message, 'Transaction exceeds $1,000 threshold cap');
  });

  it('7. Flags payment when a REQUIRE_APPROVAL rule triggers', () => {
    const rule: ProgrammableRule = {
      id: 'rule-test-flag',
      name: 'Unusual Agent Activity Flag',
      enabled: true,
      trigger: 'PAYMENT_INTENT',
      conditionGroup: {
        operator: 'AND',
        conditions: [
          { field: 'agentId', comparator: 'equals', value: 'agent-gamma-003' },
          { field: 'amount', comparator: '>', value: 400 }
        ]
      },
      action: 'REQUIRE_APPROVAL',
      reason: 'Dual signature required for Agent Gamma high spend'
    };

    const result = evaluateProgrammableRule(rule, {
      tx: { amount: 600, merchant: 'Safe Merchant', agentId: 'agent-gamma-003' }
    });

    assert.strictEqual(result.passed, false);
    assert.strictEqual(result.action, 'REQUIRE_APPROVAL');
    assert.strictEqual(result.message, 'Dual signature required for Agent Gamma high spend');
  });

  it('8. Evaluates array of rules and aggregates status and primary reason', () => {
    const rules = DEFAULT_PROGRAMMABLE_RULES;

    // Normal safe transaction
    const safeTx = {
      tx: { amount: 50, merchant: 'AWS Compute', agentId: 'agent-alpha-001', domain: 'aws.amazon.com' },
      velocity1s: 1
    };
    const resSafe = evaluateAllProgrammableRules(rules, safeTx);
    assert.strictEqual(resSafe.overallStatus, 'APPROVED');

    // Suspicious TLD -> BLOCKED
    const shadyTx = {
      tx: { amount: 120, merchant: 'DarkWeb Compute', agentId: 'agent-alpha-001', domain: 'darkweb-compute.onion' },
      velocity1s: 1
    };
    const resShady = evaluateAllProgrammableRules(rules, shadyTx);
    assert.strictEqual(resShady.overallStatus, 'BLOCKED');
    assert.match(resShady.primaryReason || '', /restricted or untrusted top-level domain/i);

    // Over $2,500 cap -> BLOCKED
    const highSpendTx = {
      tx: { amount: 3000, merchant: 'AWS Compute', agentId: 'agent-alpha-001', domain: 'aws.amazon.com' },
      velocity1s: 1
    };
    const resHighSpend = evaluateAllProgrammableRules(rules, highSpendTx);
    assert.strictEqual(resHighSpend.overallStatus, 'BLOCKED');
    assert.match(resHighSpend.primaryReason || '', /exceeds maximum hard threshold cap/i);
  });
});
