/**
 * SentriPay Risk Scoring v2
 * Deterministic, explainable risk scoring using per-agent behavioral baselines
 * and multi-window velocity features (1h, 6h, 24h, 7d).
 */

export interface HistoricalTx {
  amount: number;
  merchant: string;
  createdAt: Date | string;
  domain?: string | null;
}

export interface AgentBaseline {
  medianAmount: number;
  p90Amount: number;
  typicalMerchants: string[];
  typicalHours: number[];
  sampleSize: number;
}

export interface VelocityWindow {
  count: number;
  spend: number;
}

export interface VelocityStats {
  w1h: VelocityWindow;
  w6h: VelocityWindow;
  w24h: VelocityWindow;
  w7d: VelocityWindow;
}

export interface RiskFactorContribution {
  factor: string;
  points: number;
  description: string;
}

export interface RiskScoreV2Result {
  score: number;
  breakdown: RiskFactorContribution[];
}

export function computeAgentBaseline(history: HistoricalTx[]): AgentBaseline {
  if (history.length === 0) {
    return {
      medianAmount: 50,
      p90Amount: 150,
      typicalMerchants: [],
      typicalHours: [],
      sampleSize: 0,
    };
  }

  const amounts = history.map(t => t.amount).sort((a, b) => a - b);
  const mid = Math.floor(amounts.length / 2);
  const medianAmount =
    amounts.length % 2 === 0
      ? (amounts[mid - 1] + amounts[mid]) / 2
      : amounts[mid];
  const p90Idx = Math.min(amounts.length - 1, Math.floor(amounts.length * 0.9));
  const p90Amount = amounts[p90Idx];

  const merchantCounts = new Map<string, number>();
  const hourCounts = new Map<number, number>();
  for (const t of history) {
    merchantCounts.set(t.merchant, (merchantCounts.get(t.merchant) || 0) + 1);
    const h = new Date(t.createdAt).getUTCHours();
    hourCounts.set(h, (hourCounts.get(h) || 0) + 1);
  }

  const typicalMerchants = Array.from(merchantCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([m]) => m);

  const typicalHours = Array.from(hourCounts.entries())
    .filter(([, c]) => c >= 1)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([h]) => h);

  return {
    medianAmount: Math.round(medianAmount * 100) / 100,
    p90Amount: Math.round(p90Amount * 100) / 100,
    typicalMerchants,
    typicalHours,
    sampleSize: history.length,
  };
}

export function computeVelocityWindows(history: HistoricalTx[], nowMs = Date.now()): VelocityStats {
  const stats: VelocityStats = {
    w1h: { count: 0, spend: 0 },
    w6h: { count: 0, spend: 0 },
    w24h: { count: 0, spend: 0 },
    w7d: { count: 0, spend: 0 },
  };

  const h1 = 3600_000;
  const h6 = 6 * h1;
  const h24 = 24 * h1;
  const d7 = 7 * h24;

  for (const t of history) {
    const age = nowMs - new Date(t.createdAt).getTime();
    if (age < 0) continue;
    if (age <= h1) {
      stats.w1h.count++;
      stats.w1h.spend += t.amount;
    }
    if (age <= h6) {
      stats.w6h.count++;
      stats.w6h.spend += t.amount;
    }
    if (age <= h24) {
      stats.w24h.count++;
      stats.w24h.spend += t.amount;
    }
    if (age <= d7) {
      stats.w7d.count++;
      stats.w7d.spend += t.amount;
    }
  }

  stats.w1h.spend = Math.round(stats.w1h.spend * 100) / 100;
  stats.w6h.spend = Math.round(stats.w6h.spend * 100) / 100;
  stats.w24h.spend = Math.round(stats.w24h.spend * 100) / 100;
  stats.w7d.spend = Math.round(stats.w7d.spend * 100) / 100;

  return stats;
}

export function evaluateRiskV2(
  tx: { amount: number; merchant: string; domain?: string; timestamp?: Date },
  baseline: AgentBaseline,
  velocity: VelocityStats
): RiskScoreV2Result {
  const breakdown: RiskFactorContribution[] = [];

  // 1. Amount anomaly vs baseline
  if (baseline.sampleSize >= 3 && baseline.medianAmount > 0) {
    const ratio = tx.amount / baseline.medianAmount;
    if (ratio >= 5) {
      breakdown.push({
        factor: 'amount_spike',
        points: 30,
        description: `Amount ($${tx.amount}) is ${ratio.toFixed(1)}x agent median ($${baseline.medianAmount})`,
      });
    } else if (ratio >= 2.5) {
      breakdown.push({
        factor: 'amount_elevated',
        points: 15,
        description: `Amount ($${tx.amount}) is ${ratio.toFixed(1)}x agent median ($${baseline.medianAmount})`,
      });
    } else {
      breakdown.push({
        factor: 'amount_normal',
        points: 5,
        description: `Amount ($${tx.amount}) is within agent baseline ($${baseline.medianAmount} median)`,
      });
    }
  } else {
    const pts = tx.amount > 500 ? 25 : tx.amount > 100 ? 12 : 5;
    breakdown.push({
      factor: 'amount_baseline_cold',
      points: pts,
      description: `Cold-start amount evaluation ($${tx.amount})`,
    });
  }

  // 2. New / unfamiliar merchant
  if (baseline.sampleSize >= 3 && !baseline.typicalMerchants.includes(tx.merchant)) {
    breakdown.push({
      factor: 'new_merchant',
      points: 18,
      description: `Merchant "${tx.merchant}" not in agent's typical merchants`,
    });
  }

  // 3. Unusual hour of day
  const hour = (tx.timestamp || new Date()).getUTCHours();
  if (baseline.typicalHours.length >= 3 && !baseline.typicalHours.includes(hour)) {
    breakdown.push({
      factor: 'unusual_hour',
      points: 12,
      description: `Activity at ${hour}:00 UTC is outside agent's typical hours`,
    });
  }

  // 4. 1h velocity spike
  if (velocity.w1h.count >= 5) {
    breakdown.push({
      factor: 'velocity_1h_spike',
      points: 25,
      description: `${velocity.w1h.count} transactions ($${velocity.w1h.spend}) in last 1h`,
    });
  } else if (velocity.w1h.count >= 2) {
    breakdown.push({
      factor: 'velocity_1h_moderate',
      points: 10,
      description: `${velocity.w1h.count} transactions in last 1h`,
    });
  }

  // 5. 24h velocity spike
  if (velocity.w24h.count >= 15) {
    breakdown.push({
      factor: 'velocity_24h_spike',
      points: 15,
      description: `${velocity.w24h.count} transactions ($${velocity.w24h.spend}) in last 24h`,
    });
  }

  const rawScore = breakdown.reduce((sum, b) => sum + b.points, 0);
  const score = Math.max(0, Math.min(100, rawScore));

  return { score, breakdown };
}
