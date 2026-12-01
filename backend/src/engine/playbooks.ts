/**
 * SentriPay Automated Response Playbooks
 * Deterministic SOAR-style playbooks that trigger on enforcement events
 * (N blocks in window, payTo swap, mandate violation, high risk score)
 * and execute reversible actions (PAUSE_AGENT, MOVE_TO_REVIEW, SEND_WEBHOOK).
 */

export type PlaybookCondition =
  | 'N_BLOCKS_IN_WINDOW'
  | 'PAYTO_SWAP'
  | 'MANDATE_VIOLATION'
  | 'HIGH_RISK_SCORE';

export type PlaybookAction = 'PAUSE_AGENT' | 'MOVE_TO_REVIEW' | 'SEND_WEBHOOK';

export interface PlaybookDefinition {
  id: string;
  name: string;
  description: string;
  condition: PlaybookCondition | string;
  threshold: number;
  windowMins: number;
  action: PlaybookAction | string;
  enabled: boolean;
}

export interface PlaybookEvent {
  agentId: string;
  status: string;
  matchedRules: string[];
  riskScore: number;
  recentBlocksInWindow: number;
}

export interface PlaybookTriggerResult {
  playbookId: string;
  playbookName: string;
  action: string;
  triggerRule: string;
  reason: string;
}

export const DEFAULT_PLAYBOOKS: Omit<PlaybookDefinition, 'id'>[] = [
  {
    name: 'Auto-Pause on Repeated Blocks',
    description: 'Pauses agent if 3 or more payments are blocked within 60 minutes',
    condition: 'N_BLOCKS_IN_WINDOW',
    threshold: 3,
    windowMins: 60,
    action: 'PAUSE_AGENT',
    enabled: true,
  },
  {
    name: 'Quarantine on PayTo Swap',
    description: 'Pauses agent immediately if an x402 Quote vs Pay recipient swap is detected',
    condition: 'PAYTO_SWAP',
    threshold: 1,
    windowMins: 60,
    action: 'PAUSE_AGENT',
    enabled: true,
  },
  {
    name: 'Webhook on Mandate Violation',
    description: 'Sends security webhook when an Ed25519 Intent Mandate fails verification',
    condition: 'MANDATE_VIOLATION',
    threshold: 1,
    windowMins: 60,
    action: 'SEND_WEBHOOK',
    enabled: true,
  },
];

export function evaluatePlaybooks(
  event: PlaybookEvent,
  playbooks: PlaybookDefinition[]
): PlaybookTriggerResult[] {
  const triggered: PlaybookTriggerResult[] = [];

  for (const pb of playbooks) {
    if (!pb.enabled) continue;

    if (pb.condition === 'N_BLOCKS_IN_WINDOW') {
      if (event.status === 'BLOCKED' && event.recentBlocksInWindow >= pb.threshold) {
        triggered.push({
          playbookId: pb.id,
          playbookName: pb.name,
          action: pb.action,
          triggerRule: 'N_BLOCKS_IN_WINDOW',
          reason: `${event.recentBlocksInWindow} blocked payments in ${pb.windowMins}m (threshold: ${pb.threshold})`,
        });
      }
    } else if (pb.condition === 'PAYTO_SWAP') {
      if (event.matchedRules.some(r => r.includes('Quote vs Pay'))) {
        triggered.push({
          playbookId: pb.id,
          playbookName: pb.name,
          action: pb.action,
          triggerRule: 'x402 Quote vs Pay',
          reason: 'x402 recipient/price/asset mismatch detected against 402 quote',
        });
      }
    } else if (pb.condition === 'MANDATE_VIOLATION') {
      if (event.matchedRules.some(r => r.includes('Intent Mandate'))) {
        triggered.push({
          playbookId: pb.id,
          playbookName: pb.name,
          action: pb.action,
          triggerRule: 'Signed Intent Mandate',
          reason: 'Ed25519 Intent Mandate verification failed',
        });
      }
    } else if (pb.condition === 'HIGH_RISK_SCORE') {
      if (event.riskScore >= pb.threshold) {
        triggered.push({
          playbookId: pb.id,
          playbookName: pb.name,
          action: pb.action,
          triggerRule: 'Risk Score Threshold',
          reason: `Risk score ${event.riskScore} >= ${pb.threshold}`,
        });
      }
    }
  }

  return triggered;
}
