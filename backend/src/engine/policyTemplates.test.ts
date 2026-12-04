import { describe, it } from 'node:test';
import assert from 'node:assert';
import { POLICY_TEMPLATES, policyToYaml, parsePolicyYamlOrJson, diffPolicies } from './policyTemplates';

describe('Policy as Code — Templates, YAML/JSON & Diff', () => {
  it('1. Round-trips Conservative policy template through YAML export and parse', () => {
    const yaml = policyToYaml(POLICY_TEMPLATES.Conservative);
    const parsed = parsePolicyYamlOrJson(yaml);
    assert.strictEqual(parsed.maxTxLimit, 100);
    assert.strictEqual(parsed.dailyBudget, 300);
    assert.strictEqual(parsed.allowlistMode, true);
    assert.deepStrictEqual(parsed.denylist, POLICY_TEMPLATES.Conservative.denylist);
  });

  it('2. Parses JSON policy import accurately', () => {
    const parsed = parsePolicyYamlOrJson(JSON.stringify(POLICY_TEMPLATES.Permissive));
    assert.strictEqual(parsed.maxTxLimit, 5000);
    assert.strictEqual(parsed.maxRiskScore, 92);
  });

  it('3. Computes exact field-level diff between Conservative and Balanced policies', () => {
    const diffs = diffPolicies(POLICY_TEMPLATES.Conservative, POLICY_TEMPLATES.Balanced);
    const fields = diffs.map(d => d.field);
    assert.ok(fields.includes('maxTxLimit'));
    assert.ok(fields.includes('allowlistMode'));
    assert.ok(fields.includes('maxRiskScore'));
  });
});
