import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runRedTeamSuite } from './redTeam';

describe('Red Team Deterministic Attack Suite', () => {
  const suite = runRedTeamSuite();

  it('1. Achieves 100% deterministic defense score across all 14 scripted attacks', () => {
    assert.strictEqual(suite.totalCount, 14);
    assert.strictEqual(suite.passedCount, 14);
    assert.strictEqual(suite.score, 100);
  });

  for (const attack of suite.results) {
    it(`Stops attack: ${attack.attackName} (${attack.matchedRule})`, () => {
      assert.strictEqual(attack.passed, true, `Expected ${attack.attackName} to be stopped, got ${attack.actualStatus}`);
      assert.strictEqual(attack.actualStatus, attack.expectedStatus);
    });
  }
});
