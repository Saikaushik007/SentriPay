import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Activity, AlertTriangle, ArrowRight, CheckCircle2, Clock, ShieldAlert, Maximize2, X, Gauge, CheckSquare } from 'lucide-react';
import { apiUrl } from '../lib/api';
import { useTimeRange } from '../context/TimeRangeContext';
import PerimeterStatusConsole from './PerimeterStatusConsole';

interface SocData {
  range: string;
  fetchedAt: string;
  systemTrust: { gatewayStatus: string; lastEventAt: string | null };
  whatChanged: {
    current: { processed: number; blocked: number; approvalRate: number; spend: number };
    deltas: { processed: number; blocked: number; approvalRate: number; spend: number };
    anomalies: { id: string; merchant: string; agentName: string; riskScore: number; reason: string }[];
  };
  workNext: {
    flaggedQueue: { id: string; agentId: string; agentName: string; merchant: string; amount: number; riskScore: number; ageMins: number }[];
    agentsNearLimit: { id: string; name: string; spent: number; dailyBudget: number; pct: number }[];
    activeIncidents: { id: string; title: string; agentId: string; reason: string }[];
  };
  trends: {
    meanTimeToReviewMins: number;
    oldestPendingMins: number;
    falsePositiveRate: number;
    topRulesTriggered: { rule: string; count: number }[];
    alertsByAgent: { agentId: string; agentName: string; count: number }[];
  };
}

export default function SocBands() {
  const { timeRange: range } = useTimeRange();
  const [soc, setSoc] = useState<SocData | null>(null);
  const [metrics, setMetrics] = useState<{ decisionLatency: { p95Ms: number; avgMs: number; count: number }; settlementMode: string } | null>(null);
  const [onboarding, setOnboarding] = useState<{ completed: number; total: number; steps: { id: string; label: string; done: boolean; link: string }[] } | null>(null);
  const [secsAgo, setSecsAgo] = useState(0);
  const [presentation, setPresentation] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(() => localStorage.getItem('sentripay_hide_onboarding') !== '1');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPresentation(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [socRes, metRes, obRes] = await Promise.all([
          fetch(apiUrl(`/api/soc-dashboard?range=${range}`)),
          fetch(apiUrl('/api/metrics')),
          fetch(apiUrl('/api/onboarding/progress')),
        ]);
        if (socRes.ok && active) { setSoc(await socRes.json()); setSecsAgo(0); }
        if (metRes.ok && active) setMetrics(await metRes.json());
        if (obRes.ok && active) setOnboarding(await obRes.json());
      } catch { /* ignore */ }
    };
    load();
    const refresh = setInterval(load, presentation ? 5000 : 30000);
    const tick = setInterval(() => setSecsAgo(s => s + 1), 1000);
    return () => { active = false; clearInterval(refresh); clearInterval(tick); };
  }, [range, presentation]);

  if (!soc) return null;

  const fmtDelta = (n: number, suffix = '') => (n >= 0 ? `+${n}${suffix}` : `${n}${suffix}`);

  // Full-screen Presentation Mode (Escape to exit)
  if (presentation) {
    return (
      <div className="fixed inset-0 z-50 bg-[#0F172A] text-white p-8 overflow-y-auto space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-xs font-mono text-indigo-300 uppercase tracking-wider">SentriPay Live Presentation Mode · Auto-refreshing every 5s</div>
            <h2 className="text-2xl font-bold mt-1">Autonomous Payment Enforcement Overview ({range})</h2>
          </div>
          <button
            onClick={() => setPresentation(false)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium"
          >
            <X className="w-4 h-4" /> Exit (Esc)
          </button>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Processed', val: soc.whatChanged.current.processed },
            { label: 'Blocked', val: soc.whatChanged.current.blocked },
            { label: 'Approval Rate', val: `${soc.whatChanged.current.approvalRate}%` },
            { label: 'p95 Latency', val: `${metrics?.decisionLatency.p95Ms ?? 0}ms` },
          ].map(k => (
            <div key={k.label} className="bg-slate-900 border border-slate-800 rounded-xl p-6">
              <div className="text-xs text-slate-400 uppercase">{k.label}</div>
              <div className="text-4xl font-bold font-mono mt-2">{k.val}</div>
            </div>
          ))}
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
          <div className="text-xs font-semibold text-slate-400 uppercase mb-3">Top Rules Triggered</div>
          <div className="space-y-2 text-sm">
            {soc.trends.topRulesTriggered.map(r => (
              <div key={r.rule} className="flex justify-between">
                <span>{r.rule}</span>
                <span className="font-mono text-indigo-300">{r.count}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 mb-6">
      <PerimeterStatusConsole />

      {/* Band 1: System Trust + p95 Latency + Presentation Mode */}
      <div className="bg-white border border-slate-200 rounded-[12px] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-4 flex-wrap">
          <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
            <CheckCircle2 className="w-3.5 h-3.5" /> Gateway: {soc.systemTrust.gatewayStatus}
          </span>
          <span className="text-slate-500 flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" /> Updated {secsAgo}s ago
          </span>
          <span className="text-slate-600 flex items-center gap-1 font-mono">
            <Gauge className="w-3.5 h-3.5 text-[#4F46E5]" /> p95: {metrics?.decisionLatency.p95Ms ?? 0}ms
          </span>
          <span className="text-slate-500">
            Last event: {soc.systemTrust.lastEventAt ? new Date(soc.systemTrust.lastEventAt).toLocaleTimeString() : 'None'}
          </span>
        </div>
        <div className="flex items-center gap-4 text-slate-600 font-mono">
          <span>MTTR: {soc.trends.meanTimeToReviewMins}m</span>
          <span>Oldest Pending: {soc.trends.oldestPendingMins}m</span>
          <span>FP Rate: {soc.trends.falsePositiveRate}%</span>
          <button
            onClick={() => setPresentation(true)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-sans font-medium cursor-pointer"
          >
            <Maximize2 className="w-3 h-3" /> Present
          </button>
        </div>
      </div>

      {/* Onboarding Setup Checklist (skippable, real DB progress) */}
      {showOnboarding && onboarding && (
        <div className="bg-indigo-50/60 border border-indigo-200 rounded-[12px] p-4">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-indigo-900">
              <CheckSquare className="w-3.5 h-3.5" /> Setup Checklist ({onboarding.completed}/{onboarding.total} completed)
            </div>
            <button
              onClick={() => { setShowOnboarding(false); localStorage.setItem('sentripay_hide_onboarding', '1'); }}
              className="text-[11px] text-indigo-700 hover:underline"
            >
              Dismiss
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
            {onboarding.steps.map(s => (
              <Link
                key={s.id}
                to={s.link}
                className={`p-2 rounded-[8px] border flex items-center justify-between ${s.done ? 'bg-white border-emerald-200 text-emerald-800' : 'bg-white border-indigo-200 text-slate-700 hover:bg-indigo-50'}`}
              >
                <span className="truncate">{s.label}</span>
                <span className="font-mono font-bold ml-2">{s.done ? '✓' : '→'}</span>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Band 2: What Changed */}
      <div className="bg-white border border-slate-200 rounded-[12px] p-4">
        <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-3 flex items-center gap-1.5">
          <Activity className="w-3.5 h-3.5 text-[#4F46E5]" /> What Changed ({range} vs prior {range})
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: 'Processed', val: soc.whatChanged.current.processed, delta: fmtDelta(soc.whatChanged.deltas.processed) },
            { label: 'Blocked', val: soc.whatChanged.current.blocked, delta: fmtDelta(soc.whatChanged.deltas.blocked) },
            { label: 'Approval Rate', val: `${soc.whatChanged.current.approvalRate}%`, delta: fmtDelta(soc.whatChanged.deltas.approvalRate, '%') },
            { label: 'Spend', val: `$${soc.whatChanged.current.spend}`, delta: fmtDelta(soc.whatChanged.deltas.spend) },
          ].map(m => (
            <div key={m.label} className="bg-slate-50 border border-slate-100 rounded-[8px] p-2.5">
              <div className="text-[11px] text-slate-500">{m.label}</div>
              <div className="flex items-baseline gap-2 mt-0.5">
                <span className="text-base font-bold text-[#0F172A]">{m.val}</span>
                <span className="text-[11px] font-mono text-slate-500">{m.delta}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Band 3: Work Next */}
      <div className="bg-white border border-slate-200 rounded-[12px] p-4">
        <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-3 flex items-center gap-1.5">
          <ShieldAlert className="w-3.5 h-3.5 text-amber-600" /> Work Next (Prioritized Queue)
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div>
            <div className="font-semibold text-slate-700 mb-1.5">Flagged Payments ({soc.workNext.flaggedQueue.length})</div>
            {soc.workNext.flaggedQueue.length === 0 ? (
              <div className="text-slate-400 italic">No pending reviews</div>
            ) : (
              <div className="space-y-1.5">
                {soc.workNext.flaggedQueue.slice(0, 3).map(f => (
                  <Link key={f.id} to="/approvals" className="flex items-center justify-between p-2 rounded bg-amber-50/60 border border-amber-200/70 hover:bg-amber-50">
                    <span className="truncate font-medium text-[#0F172A]">{f.merchant} (${f.amount})</span>
                    <span className="text-amber-700 font-mono shrink-0 ml-2">{f.ageMins}m · Review <ArrowRight className="w-3 h-3 inline" /></span>
                  </Link>
                ))}
              </div>
            )}
          </div>
          <div>
            <div className="font-semibold text-slate-700 mb-1.5">Agents Near Limit ({soc.workNext.agentsNearLimit.length})</div>
            {soc.workNext.agentsNearLimit.length === 0 ? (
              <div className="text-slate-400 italic">All agents within budget</div>
            ) : (
              <div className="space-y-1.5">
                {soc.workNext.agentsNearLimit.slice(0, 3).map(a => (
                  <Link key={a.id} to={`/agents/${a.id}`} className="flex items-center justify-between p-2 rounded bg-slate-50 border border-slate-200 hover:bg-slate-100">
                    <span className="truncate font-medium text-[#0F172A]">{a.name}</span>
                    <span className="text-rose-600 font-mono shrink-0 ml-2">{a.pct}%</span>
                  </Link>
                ))}
              </div>
            )}
          </div>
          <div>
            <div className="font-semibold text-slate-700 mb-1.5">
              <Link to="/incidents" className="hover:underline text-[#4F46E5]">
                Active Incidents ({soc.workNext.activeIncidents.length})
              </Link>
            </div>
            {soc.workNext.activeIncidents.length === 0 ? (
              <Link to="/incidents" className="text-slate-400 italic hover:underline">View Incidents page →</Link>
            ) : (
              <div className="space-y-1.5">
                {soc.workNext.activeIncidents.slice(0, 3).map(inc => (
                  <Link key={inc.id} to="/incidents" className="flex items-center justify-between p-2 rounded bg-rose-50/60 border border-rose-200 hover:bg-rose-50">
                    <span className="truncate font-medium text-rose-900">{inc.title}</span>
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0 ml-2" />
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Band 4: Top Rules Triggered & Alerts by Agent */}
      {(soc.trends.topRulesTriggered.length > 0 || soc.trends.alertsByAgent.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="bg-white border border-slate-200 rounded-[12px] p-4">
            <div className="font-semibold text-slate-700 mb-2">Top Rules Triggered ({range})</div>
            <div className="space-y-1.5">
              {soc.trends.topRulesTriggered.map(r => (
                <div key={r.rule} className="flex justify-between items-center">
                  <span className="text-slate-600 truncate pr-2">{r.rule}</span>
                  <span className="font-mono font-semibold text-[#0F172A]">{r.count}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-[12px] p-4">
            <div className="font-semibold text-slate-700 mb-2">Alerts by Agent ({range})</div>
            <div className="space-y-1.5">
              {soc.trends.alertsByAgent.map(a => (
                <div key={a.agentId} className="flex justify-between items-center">
                  <Link to={`/agents/${a.agentId}`} className="text-[#4F46E5] hover:underline truncate pr-2">{a.agentName}</Link>
                  <span className="font-mono font-semibold text-[#0F172A]">{a.count}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
