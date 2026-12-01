import { describe, it } from 'node:test';
import assert from 'node:assert';
import { evaluatePlaybooks, PlaybookDefinition } from './playbooks';

describe('Response Playbooks Engine', () => {
  const playbooks: PlaybookDefinition[] = [
    {
      id: 'pb-1',
      name: 'Auto-Pause on Repeated Blocks',
      description: '',
      condition: 'N_BLOCKS_IN_WINDOW',
      threshold: 3,
      windowMins: 60,
      action: 'PAUSE_AGENT',
      enabled: true,
    },
    {
      id: 'pb-2',
      name: 'Quarantine on PayTo Swap',
      description: '',
      condition: 'PAYTO_SWAP',
      threshold: 1,
      windowMins: 60,
      action: 'PAUSE_AGENT',
      enabled: true,
    },
    {
      id: 'pb-3',
      name: 'Disabled Playbook',
      description: '',
      condition: 'HIGH_RISK_SCORE',
      threshold: 50,
      windowMins: 60,
      action: 'MOVE_TO_REVIEW',
      enabled: false,
    },
  ];

  it('1. Triggers PAUSE_AGENT when N_BLOCKS_IN_WINDOW threshold is met', () => {
    const res = evaluatePlaybooks(
      { agentId: 'a1', status: 'BLOCKED', matchedRules: ['Merchant Denylist'], riskScore: 90, recentBlocksInWindow: 3 },
      playbooks
    );
    assert.strictEqual(res.length, 1);
    assert.strictEqual(res[0].action, 'PAUSE_AGENT');
    assert.strictEqual(res[0].triggerRule, 'N_BLOCKS_IN_WINDOW');
  });

  it('2. Triggers on PAYTO_SWAP rule match', () => {
    const res = evaluatePlaybooks(
      { agentId: 'a1', status: 'BLOCKED', matchedRules: ['x402 Quote vs Pay'], riskScore: 80, recentBlocksInWindow: 1 },
      playbooks
    );
    assert.strictEqual(res.length, 1);
    assert.strictEqual(res[0].playbookId, 'pb-2');
  });

  it('3. Ignores disabled playbooks', () => {
    const res = evaluatePlaybooks(
      { agentId: 'a1', status: 'APPROVED', matchedRules: [], riskScore: 75, recentBlocksInWindow: 0 },
      playbooks
    );
    assert.strictEqual(res.length, 0);
  });
});
