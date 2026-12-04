import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  createSettlementAdapter,
  SimulatedSettlementAdapter,
  BaseSepoliaSettlementAdapter,
  usdToTokenUnits,
  getExplorerUrl,
} from './settlement';

describe('Settlement Adapter (Simulated & Base Sepolia Testnet)', () => {
  it('1. Defaults to SimulatedSettlementAdapter when SETTLEMENT_MODE is unset', async () => {
    const adapter = createSettlementAdapter({});
    assert.strictEqual(adapter.mode, 'SIMULATED');
    const receipt = await adapter.settle({ transactionId: 'tx-1', amountUsd: 12.5, asset: 'USDC' });
    assert.strictEqual(receipt.mode, 'SIMULATED');
    assert.strictEqual(receipt.network, 'sentripay-simnet');
    assert.strictEqual(receipt.tokenUnits, '12500000');
    assert.strictEqual(receipt.explorerUrl, null);
    assert.strictEqual(receipt.status, 'SETTLED');
  });

  it('2. Selects BaseSepoliaSettlementAdapter when SETTLEMENT_MODE=testnet and RPC URL is set', async () => {
    const adapter = createSettlementAdapter({
      SETTLEMENT_MODE: 'testnet',
      SETTLEMENT_RPC_URL: 'https://sepolia.base.org',
    });
    assert.ok(adapter instanceof BaseSepoliaSettlementAdapter);
    assert.strictEqual(adapter.network, 'base-sepolia');
  });

  it('3. Converts USD amounts to 6-decimal USDC token units and builds Base Sepolia explorer URLs', () => {
    assert.strictEqual(usdToTokenUnits(45.25), '45250000');
    assert.strictEqual(
      getExplorerUrl('base-sepolia', '0xabc123', 'TESTNET'),
      'https://sepolia.basescan.org/tx/0xabc123'
    );
    assert.strictEqual(getExplorerUrl('sentripay-simnet', '0xsim_1', 'SIMULATED'), null);
  });
});
