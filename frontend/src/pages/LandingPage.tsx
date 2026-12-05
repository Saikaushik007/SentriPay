import { useEffect, useState, lazy, Suspense } from 'react';
import { Link } from 'react-router-dom';
import {
  ShieldCheck,
  Lock,
  Activity,
  FileCheck2,
  Sliders,
  Ban,
  ArrowRight,
  BookOpen,
  FlaskConical,
  CheckCircle2,
  ShieldAlert,
} from 'lucide-react';
import { apiUrl } from '../lib/api';

const IsometricShieldLock = lazy(() =>
  import('../components/CyberIllustrations').then(m => ({ default: m.IsometricShieldLock }))
);
const GatewayPerimeterDiagram = lazy(() =>
  import('../components/CyberIllustrations').then(m => ({ default: m.GatewayPerimeterDiagram }))
);

interface LandingLiveData {
  gatewayOnline: boolean;
  processed: number;
  blocked: number;
  approvalRate: number;
  spend: number;
  threatLevel: 'LOW' | 'ELEVATED' | 'HIGH';
  recentBlocks: { id: string; merchant: string; reason: string; riskScore: number }[];
  redTeam: { passedCount: number; totalCount: number; score: number } | null;
}

const FEATURES = [
  {
    icon: Sliders,
    title: 'Spend Limits & Rolling Budgets',
    desc: 'Per-transaction caps, per-agent daily budgets, global 24h limits, and category caps evaluated deterministically before settlement.',
  },
  {
    icon: Ban,
    title: 'Merchant Controls & Allowlists',
    desc: 'Instant global denylists, strict allowlist mode, and entity investigation profiles with one-click merchant containment.',
  },
  {
    icon: ShieldCheck,
    title: 'x402 Protocol Guards',
    desc: 'Quote-vs-pay recipient/price/asset verification, duplicate & idempotency protection, per-domain caps, and URL loop detection.',
  },
  {
    icon: Lock,
    title: 'Signed Ed25519 Mandates',
    desc: 'Cryptographically signed Intent Mandates per agent verified on every payment, with issue, revoke, and key rotation.',
  },
  {
    icon: Activity,
    title: 'Explainable Risk Scoring v2',
    desc: '30-day behavioral baselines and 1h/6h/24h/7d velocity windows with named factor contributions — no black-box scoring.',
  },
  {
    icon: FileCheck2,
    title: 'Tamper-Evident Audit Chain',
    desc: 'SHA-256 hash-chained audit trail with one-click cryptographic chain verification and reversible response playbooks.',
  },
];

const DEPLOY_OPTIONS = [
  {
    name: 'Self-Host',
    badge: 'Free in beta',
    desc: 'Run the Express + Prisma gateway and React Sentinel UI in your own cloud or VPC with your own PostgreSQL.',
    cta: 'Read the docs',
    to: '/docs',
  },
  {
    name: 'Hosted Cloud',
    badge: 'Free in beta',
    desc: 'Managed policy gateway, isolated PostgreSQL branch, real-time WebSocket stream, and automated Red Team runs.',
    cta: 'Open dashboard',
    to: '/dashboard',
  },
  {
    name: 'Enterprise',
    badge: 'Contact',
    desc: 'Dedicated VPC deployment, custom settlement adapters, multi-organization RBAC, and SLA-backed security reviews.',
    cta: 'Contact',
    to: '/login',
  },
];

export default function LandingPage() {
  const [live, setLive] = useState<LandingLiveData>({
    gatewayOnline: false,
    processed: 0,
    blocked: 0,
    approvalRate: 0,
    spend: 0,
    threatLevel: 'LOW',
    recentBlocks: [],
    redTeam: null,
  });

  useEffect(() => {
    document.documentElement.dataset.theme = 'night';
    let active = true;
    async function fetchLive() {
      try {
        const [hRes, socRes, rtRes] = await Promise.all([
          fetch(apiUrl('/health')),
          fetch(apiUrl('/api/soc-dashboard?range=24h')),
          fetch(apiUrl('/api/red-team/latest')),
        ]);
        const health = hRes.ok ? await hRes.json() : null;
        const soc = socRes.ok ? await socRes.json() : null;
        const rt = rtRes.ok ? await rtRes.json() : null;

        if (!active) return;
        const cur = soc?.whatChanged?.current || { processed: 0, blocked: 0, approvalRate: 0, spend: 0 };
        const blockRatio = cur.processed > 0 ? cur.blocked / cur.processed : 0;
        const threatLevel: 'LOW' | 'ELEVATED' | 'HIGH' =
          blockRatio >= 0.35 ? 'HIGH' : blockRatio >= 0.15 ? 'ELEVATED' : 'LOW';

        setLive({
          gatewayOnline: health?.database === 'connected',
          processed: cur.processed,
          blocked: cur.blocked,
          approvalRate: cur.approvalRate,
          spend: cur.spend,
          threatLevel,
          recentBlocks: (soc?.whatChanged?.anomalies || []).slice(0, 4),
          redTeam: rt ? { passedCount: rt.passedCount, totalCount: rt.totalCount, score: rt.score } : null,
        });
      } catch {
        /* graceful fallback */
      }
    }
    fetchLive();
    return () => { active = false; };
  }, []);

  const threatColor =
    live.threatLevel === 'HIGH' ? '#FB7185' : live.threatLevel === 'ELEVATED' ? '#FBBF24' : '#34D399';

  return (
    <div className="min-h-screen cyber-grid-bg text-[#E6EAFF] overflow-x-hidden">
      {/* Top Navbar */}
      <nav className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 border-b border-[#94A3FF]/15">
        <Link to="/" className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-[10px] bg-gradient-to-br from-[#3B82F6] to-[#8B5CF6] flex items-center justify-center shadow-lg">
            <ShieldCheck className="w-4 h-4 text-white" />
          </div>
          <span className="font-display-sora font-bold text-base tracking-tight text-[#E6EAFF]">SentriPay</span>
        </Link>
        <div className="flex items-center gap-3 sm:gap-5 text-xs sm:text-sm">
          <Link to="/docs" className="text-[#94A3C8] hover:text-[#E6EAFF] transition-colors">Docs</Link>
          <Link to="/red-team" className="text-[#94A3C8] hover:text-[#E6EAFF] transition-colors hidden sm:inline">Red Team</Link>
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] bg-gradient-to-r from-[#3B82F6] to-[#8B5CF6] hover:opacity-95 text-white font-semibold text-xs shadow-lg"
          >
            Open dashboard <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-12 pb-14 lg:pt-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7 space-y-6">
            {/* Live Gateway Status Pill */}
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#0B1330]/90 border border-[#94A3FF]/25 text-xs font-mono">
              <span className={`w-2 h-2 rounded-full ${live.gatewayOnline ? 'bg-[#34D399]' : 'bg-[#FBBF24]'}`} />
              <span className="text-[#E6EAFF]">
                {live.gatewayOnline ? 'Gateway live · PostgreSQL connected' : 'Gateway checking…'}
              </span>
            </div>

            <h1 className="font-display-sora text-3xl sm:text-5xl font-extrabold tracking-tight leading-[1.1] text-[#E6EAFF]" style={{ color: '#E6EAFF' }}>
              Deterministic policy perimeter for{' '}
              <span className="bg-gradient-to-r from-[#3B82F6] via-[#8B5CF6] to-[#22D3EE] bg-clip-text text-transparent">
                autonomous AI payments
              </span>
            </h1>

            <p className="text-base sm:text-lg text-[#94A3C8] max-w-xl leading-relaxed">
              Validate every x402 payment intent against programmable rules, cryptographic Ed25519 mandates, and behavioral risk baselines before settlement.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                to="/dashboard"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-[12px] bg-gradient-to-r from-[#3B82F6] to-[#8B5CF6] text-white font-semibold text-sm shadow-lg shadow-blue-600/25 hover:opacity-95"
              >
                Open dashboard <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/docs"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-[12px] bg-[#0B1330] border border-[#94A3FF]/25 text-[#E6EAFF] font-semibold text-sm hover:border-[#3B82F6]/60"
              >
                <BookOpen className="w-4 h-4 text-[#22D3EE]" /> Read the docs
              </Link>
            </div>
          </div>

          {/* Right Hero: Isometric Shield + Floating Real-Data Preview */}
          <div className="lg:col-span-5 flex flex-col items-center gap-4">
            <Suspense fallback={<div className="w-56 h-56 rounded-full bg-[#0B1330]/60 animate-pulse" />}>
              <IsometricShieldLock className="w-52 h-52 sm:w-60 sm:h-60" />
            </Suspense>

            <div className="w-full cyber-gradient-border rounded-[16px] p-4 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-mono text-[#94A3C8]">LIVE PERIMETER TELEMETRY (24H)</span>
                <span className="font-mono font-semibold px-2 py-0.5 rounded-full bg-[#060B1E] border border-[#94A3FF]/20" style={{ color: threatColor }}>
                  Threat: {live.threatLevel}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2.5 text-center">
                <div className="p-2.5 rounded-[10px] bg-[#060B1E]/75 border border-[#94A3FF]/15">
                  <div className="text-[11px] text-[#94A3C8]">Checked</div>
                  <div className="text-lg font-bold font-mono text-[#E6EAFF] cyber-glow-kpi">{live.processed}</div>
                </div>
                <div className="p-2.5 rounded-[10px] bg-[#060B1E]/75 border border-[#94A3FF]/15">
                  <div className="text-[11px] text-[#94A3C8]">Blocked</div>
                  <div className="text-lg font-bold font-mono text-[#FB7185]">{live.blocked}</div>
                </div>
                <div className="p-2.5 rounded-[10px] bg-[#060B1E]/75 border border-[#94A3FF]/15">
                  <div className="text-[11px] text-[#94A3C8]">Approval</div>
                  <div className="text-lg font-bold font-mono text-[#34D399]">{live.approvalRate}%</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Real Stats Row */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 pb-12">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Payments Checked (24h)', value: String(live.processed), color: '#E6EAFF' },
            { label: 'Threats Blocked (24h)', value: String(live.blocked), color: '#FB7185' },
            { label: 'Approved Spend (24h)', value: `$${live.spend.toLocaleString()}`, color: '#34D399' },
            {
              label: 'Red Team Coverage',
              value: live.redTeam ? `${live.redTeam.passedCount}/${live.redTeam.totalCount} (${live.redTeam.score}%)` : '—',
              color: '#22D3EE',
            },
          ].map(s => (
            <div key={s.label} className="cyber-glass rounded-[14px] p-4">
              <div className="text-xs text-[#94A3C8]">{s.label}</div>
              <div className="text-2xl font-bold font-mono mt-1" style={{ color: s.color }}>{s.value}</div>
            </div>
          ))}
        </div>
      </section>

      {/* How It Works Strip */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-10 border-t border-[#94A3FF]/12">
        <div className="text-center mb-6">
          <h2 className="font-display-sora text-2xl font-bold text-[#E6EAFF]" style={{ color: '#E6EAFF' }}>
            How SentriPay enforces every x402 call
          </h2>
          <p className="text-sm text-[#94A3C8] mt-1">
            Deterministic policy enforcement independent of LLM reasoning
          </p>
        </div>
        <div className="flex justify-center">
          <Suspense fallback={<div className="h-28 w-full max-w-2xl rounded-xl bg-[#0B1330]/60 animate-pulse" />}>
            <GatewayPerimeterDiagram />
          </Suspense>
        </div>
      </section>

      {/* 6 Feature Cards */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-10">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {FEATURES.map(f => {
            const Icon = f.icon;
            return (
              <div key={f.title} className="cyber-glass rounded-[14px] p-5 space-y-2.5 hover:border-[#3B82F6]/45 transition-colors">
                <div className="w-9 h-9 rounded-[10px] bg-[#3B82F6]/15 border border-[#3B82F6]/30 flex items-center justify-center">
                  <Icon className="w-4 h-4 text-[#22D3EE]" />
                </div>
                <h3 className="font-semibold text-sm text-[#E6EAFF]" style={{ color: '#E6EAFF' }}>{f.title}</h3>
                <p className="text-xs text-[#94A3C8] leading-relaxed">{f.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Live Recent Blocks + Red Team Results */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-10">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Anonymized Recent Blocks */}
          <div className="cyber-glass rounded-[14px] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#E6EAFF]">
                <ShieldAlert className="w-4 h-4 text-[#FB7185]" /> Live Recent Blocks (Anonymized)
              </div>
              <Link to="/transactions" className="text-xs text-[#22D3EE] hover:underline">View ledger →</Link>
            </div>
            {live.recentBlocks.length === 0 ? (
              <p className="text-xs text-[#94A3C8]">No recent blocks in the current 24h window. Run a scenario from Demo tools.</p>
            ) : (
              <div className="divide-y divide-[#94A3FF]/12 text-xs">
                {live.recentBlocks.map((b, i) => (
                  <div key={b.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-medium text-[#E6EAFF] truncate">
                        Agent #{i + 1} → {b.merchant}
                      </div>
                      <div className="text-[#94A3C8] truncate mt-0.5">{b.reason}</div>
                    </div>
                    <span className="font-mono text-[#FB7185] shrink-0">Risk {b.riskScore}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Red Team Results Card */}
          <div className="cyber-gradient-border rounded-[14px] p-5 flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#E6EAFF]">
                <FlaskConical className="w-4 h-4 text-[#8B5CF6]" /> Deterministic Red Team Suite
              </div>
              <p className="text-xs text-[#94A3C8] leading-relaxed">
                15 scripted protocol &amp; policy attacks — including payTo-swap, price tampering, URL loops, expired/tampered Ed25519 mandates, and 1 negative-control known gap.
              </p>
            </div>
            <div className="flex items-center justify-between flex-wrap gap-3 pt-2 border-t border-[#94A3FF]/15">
              <div className="flex items-center gap-2 text-sm font-mono font-bold text-[#34D399]">
                <CheckCircle2 className="w-4 h-4" />
                {live.redTeam ? `${live.redTeam.passedCount} / ${live.redTeam.totalCount} Blocked (${live.redTeam.score}%)` : 'Run live suite'}
              </div>
              <Link to="/red-team" className="text-xs font-semibold text-[#22D3EE] hover:underline">
                Open Attack Coverage Matrix →
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Deployment Options (No invented prices) */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-10 border-t border-[#94A3FF]/12">
        <div className="text-center mb-6">
          <h2 className="font-display-sora text-2xl font-bold text-[#E6EAFF]" style={{ color: '#E6EAFF' }}>
            Deployment Options
          </h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {DEPLOY_OPTIONS.map(opt => (
            <div key={opt.name} className="cyber-glass rounded-[14px] p-5 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-base text-[#E6EAFF]" style={{ color: '#E6EAFF' }}>{opt.name}</h3>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono bg-[#3B82F6]/15 text-[#22D3EE] border border-[#3B82F6]/30">
                    {opt.badge}
                  </span>
                </div>
                <p className="text-xs text-[#94A3C8] leading-relaxed">{opt.desc}</p>
              </div>
              <Link
                to={opt.to}
                className="inline-flex items-center justify-center gap-1.5 py-2 rounded-[10px] bg-[#060B1E] border border-[#94A3FF]/25 hover:border-[#3B82F6] text-xs font-semibold text-[#E6EAFF]"
              >
                {opt.cta} <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          ))}
        </div>
      </section>

      {/* Footer */}
      <footer className="max-w-6xl mx-auto px-4 sm:px-6 py-8 border-t border-[#94A3FF]/12 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#94A3C8]">
        <div>SentriPay · Autonomous AI Agent Payment Policy Enforcement Gateway</div>
        <div className="flex items-center gap-4">
          <Link to="/dashboard" className="hover:text-[#E6EAFF]">Dashboard</Link>
          <Link to="/docs" className="hover:text-[#E6EAFF]">API &amp; SDK Docs</Link>
          <Link to="/red-team" className="hover:text-[#E6EAFF]">Red Team</Link>
          <Link to="/posture" className="hover:text-[#E6EAFF]">Posture</Link>
        </div>
      </footer>
    </div>
  );
}
