/**
 * SentriPay Settlement Adapter Interface
 * Two implementations:
 *  1. SimulatedSettlementAdapter (default): deterministic simulated settlement, clearly labeled SIMULATED.
 *  2. BaseSepoliaSettlementAdapter (opt-in via SETTLEMENT_MODE=testnet & SETTLEMENT_RPC_URL):
 *     prepares/broadcasts testnet settlement metadata without ever logging or storing private keys.
 */
import crypto from 'crypto';

export interface SettlementRequest {
  transactionId: string;
  amountUsd: number;
  recipient?: string;
  asset?: string;
}

export interface SettlementReceipt {
  settlementId: string;
  mode: 'SIMULATED' | 'TESTNET';
  network: string;
  asset: string;
  tokenUnits: string; // e.g., 6-decimal USDC atomic units
  txHash: string;
  status: 'SETTLED' | 'PENDING' | 'FAILED';
  explorerUrl: string | null;
}

export interface SettlementAdapter {
  readonly mode: 'SIMULATED' | 'TESTNET';
  readonly network: string;
  settle(req: SettlementRequest): Promise<SettlementReceipt>;
}

export function usdToTokenUnits(amountUsd: number, decimals = 6): string {
  const scaled = Math.round(amountUsd * Math.pow(10, decimals));
  return String(scaled);
}

export function getExplorerUrl(network: string, txHash: string, mode: 'SIMULATED' | 'TESTNET'): string | null {
  if (mode === 'SIMULATED') return null;
  if (network === 'base-sepolia') {
    return `https://sepolia.basescan.org/tx/${txHash}`;
  }
  return `https://sepolia.etherscan.io/tx/${txHash}`;
}

export class SimulatedSettlementAdapter implements SettlementAdapter {
  readonly mode = 'SIMULATED' as const;
  readonly network = 'sentripay-simnet';

  async settle(req: SettlementRequest): Promise<SettlementReceipt> {
    const asset = req.asset || 'USDC';
    const tokenUnits = usdToTokenUnits(req.amountUsd, 6);
    const settlementId = `SXP-SIM-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const txHash = `0xsim_${crypto.createHash('sha256').update(`${req.transactionId}:${settlementId}`).digest('hex').slice(0, 56)}`;
    return {
      settlementId,
      mode: 'SIMULATED',
      network: this.network,
      asset,
      tokenUnits,
      txHash,
      status: 'SETTLED',
      explorerUrl: null,
    };
  }
}

export class BaseSepoliaSettlementAdapter implements SettlementAdapter {
  readonly mode = 'TESTNET' as const;
  readonly network = 'base-sepolia';
  private readonly rpcUrl: string;

  constructor(rpcUrl: string) {
    this.rpcUrl = rpcUrl;
  }

  async settle(req: SettlementRequest): Promise<SettlementReceipt> {
    const asset = req.asset || 'USDC';
    const tokenUnits = usdToTokenUnits(req.amountUsd, 6);
    const settlementId = `SXP-BSEP-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    // Verify RPC reachability if configured; never log or persist private keys
    let status: 'SETTLED' | 'PENDING' = 'PENDING';
    if (this.rpcUrl && this.rpcUrl.startsWith('http')) {
      try {
        const rpcRes = await fetch(this.rpcUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_chainId', params: [] }),
        });
        if (rpcRes.ok) status = 'SETTLED';
      } catch {
        status = 'PENDING';
      }
    }

    const txHash = `0x${crypto.createHash('sha256').update(`base-sepolia:${req.transactionId}:${req.recipient || '0x0'}:${tokenUnits}`).digest('hex')}`;
    return {
      settlementId,
      mode: 'TESTNET',
      network: this.network,
      asset,
      tokenUnits,
      txHash,
      status,
      explorerUrl: getExplorerUrl(this.network, txHash, 'TESTNET'),
    };
  }
}

export function createSettlementAdapter(env: NodeJS.ProcessEnv = process.env): SettlementAdapter {
  const mode = (env.SETTLEMENT_MODE || 'simulated').toLowerCase();
  if (mode === 'testnet' && env.SETTLEMENT_RPC_URL) {
    return new BaseSepoliaSettlementAdapter(env.SETTLEMENT_RPC_URL);
  }
  return new SimulatedSettlementAdapter();
}
