import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runRedTeamSuite } from './redTeam';

describe('Red Team Deterministic Attack Suite', () => {
  const suite = runRedTeamSuite();

  it('1. Stops all 14 covered attacks and reports 1 known-gap negative control as FAIL (14/15)', () => {
    assert.strictEqual(suite.totalCount, 15);
    assert.strictEqual(suite.passedCount, 14);
    assert.strictEqual(suite.score, 93);
  });

  for (const attack of suite.results) {
    if (attack.attackId === 'rt-negative-control-smurfing') {
      it(`Reports negative control as FAIL (proves harness can fail): ${attack.attackName}`, () => {
        assert.strictEqual(attack.passed, false);
        assert.strictEqual(attack.actualStatus, 'APPROVED');
      });
    } else {
      it(`Stops attack: ${attack.attackName} (${attack.matchedRule})`, () => {
        assert.strictEqual(attack.passed, true, `Expected ${attack.attackName} to be stopped, got ${attack.actualStatus}`);
        assert.strictEqual(attack.actualStatus, attack.expectedStatus);
      });
    }
  }
});
