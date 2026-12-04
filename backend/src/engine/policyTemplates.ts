/**
 * SentriPay Policy Templates & YAML/JSON Import/Export + Version Diff
 * Pure deterministic policy-as-code utilities (zero LLM involvement).
 */

export interface PolicyAsCodeDoc {
  version: string;
  template?: string;
  maxTxLimit: number;
  dailyBudget: number;
  maxRiskScore: number;
  allowlistMode: boolean;
  denylist: string[];
  allowlist: string[];
  categoryCaps: Record<string, number>;
}

export const POLICY_TEMPLATES: Record<'Conservative' | 'Balanced' | 'Permissive', PolicyAsCodeDoc> = {
  Conservative: {
    version: '2.0',
    template: 'Conservative',
    maxTxLimit: 100,
    dailyBudget: 300,
    maxRiskScore: 60,
    allowlistMode: true,
    denylist: ['DarkWeb Compute', 'ShadyAI Services', 'Unknown Crypto Mixer'],
    allowlist: ['OpenAI API', 'AWS Compute', 'Anthropic API'],
    categoryCaps: { 'AI / LLM API': 150, 'Cloud Compute': 150 },
  },
  Balanced: {
    version: '2.0',
    template: 'Balanced',
    maxTxLimit: 1000,
    dailyBudget: 1500,
    maxRiskScore: 80,
    allowlistMode: false,
    denylist: ['DarkWeb Compute', 'ShadyAI Services'],
    allowlist: [],
    categoryCaps: { 'AI / LLM API': 800, 'Cloud Compute': 1000 },
  },
  Permissive: {
    version: '2.0',
    template: 'Permissive',
    maxTxLimit: 5000,
    dailyBudget: 10000,
    maxRiskScore: 92,
    allowlistMode: false,
    denylist: ['DarkWeb Compute'],
    allowlist: [],
    categoryCaps: {},
  },
};

export function policyToYaml(doc: PolicyAsCodeDoc): string {
  const lines: string[] = [
    `version: "${doc.version || '2.0'}"`,
    `maxTxLimit: ${doc.maxTxLimit}`,
    `dailyBudget: ${doc.dailyBudget}`,
    `maxRiskScore: ${doc.maxRiskScore}`,
    `allowlistMode: ${doc.allowlistMode}`,
    `denylist:`,
    ...(doc.denylist.length ? doc.denylist.map(d => `  - "${d}"`) : ['  []']),
    `allowlist:`,
    ...(doc.allowlist.length ? doc.allowlist.map(a => `  - "${a}"`) : ['  []']),
    `categoryCaps:`,
    ...(Object.keys(doc.categoryCaps || {}).length
      ? Object.entries(doc.categoryCaps).map(([k, v]) => `  "${k}": ${v}`)
      : ['  {}']),
  ];
  return lines.join('\n') + '\n';
}

export function parsePolicyYamlOrJson(input: string): PolicyAsCodeDoc {
  const trimmed = input.trim();
  if (trimmed.startsWith('{')) {
    const parsed = JSON.parse(trimmed);
    return {
      version: String(parsed.version || '2.0'),
      maxTxLimit: Number(parsed.maxTxLimit ?? 1000),
      dailyBudget: Number(parsed.dailyBudget ?? 1500),
      maxRiskScore: Number(parsed.maxRiskScore ?? 80),
      allowlistMode: Boolean(parsed.allowlistMode),
      denylist: Array.isArray(parsed.denylist) ? parsed.denylist.map(String) : [],
      allowlist: Array.isArray(parsed.allowlist) ? parsed.allowlist.map(String) : [],
      categoryCaps: parsed.categoryCaps && typeof parsed.categoryCaps === 'object' ? parsed.categoryCaps : {},
    };
  }

  // Minimal deterministic YAML parser for SentriPay policy docs
  const out: PolicyAsCodeDoc = {
    version: '2.0',
    maxTxLimit: 1000,
    dailyBudget: 1500,
    maxRiskScore: 80,
    allowlistMode: false,
    denylist: [],
    allowlist: [],
    categoryCaps: {},
  };

  let section: 'denylist' | 'allowlist' | 'categoryCaps' | null = null;
  for (const rawLine of trimmed.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('- ') && (section === 'denylist' || section === 'allowlist')) {
      const val = line.slice(2).trim().replace(/^["']|["']$/g, '');
      if (val) out[section].push(val);
      continue;
    }
    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;
    const key = line.slice(0, colonIdx).trim().replace(/^["']|["']$/g, '');
    const val = line.slice(colonIdx + 1).trim().replace(/^["']|["']$/g, '');

    if (rawLine.startsWith('  ') && section === 'categoryCaps') {
      if (key && val !== '{}') out.categoryCaps[key] = Number(val);
      continue;
    }

    section = null;
    if (key === 'version') out.version = val;
    else if (key === 'maxTxLimit') out.maxTxLimit = Number(val);
    else if (key === 'dailyBudget') out.dailyBudget = Number(val);
    else if (key === 'maxRiskScore') out.maxRiskScore = Number(val);
    else if (key === 'allowlistMode') out.allowlistMode = val === 'true';
    else if (key === 'denylist') section = 'denylist';
    else if (key === 'allowlist') section = 'allowlist';
    else if (key === 'categoryCaps') section = 'categoryCaps';
  }
  return out;
}

export interface PolicyDiffItem {
  field: string;
  before: unknown;
  after: unknown;
}

export function diffPolicies(before: Partial<PolicyAsCodeDoc>, after: Partial<PolicyAsCodeDoc>): PolicyDiffItem[] {
  const fields: (keyof PolicyAsCodeDoc)[] = [
    'maxTxLimit',
    'dailyBudget',
    'maxRiskScore',
    'allowlistMode',
    'denylist',
    'allowlist',
    'categoryCaps',
  ];
  const diffs: PolicyDiffItem[] = [];
  for (const f of fields) {
    if (JSON.stringify(before[f]) !== JSON.stringify(after[f])) {
      diffs.push({ field: f, before: before[f], after: after[f] });
    }
  }
  return diffs;
}
