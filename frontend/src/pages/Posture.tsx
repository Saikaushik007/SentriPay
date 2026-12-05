import { useState, useEffect, useCallback } from 'react';
import { ShieldCheck, CheckCircle2, AlertTriangle, RotateCcw, Lock, Zap, RefreshCw } from 'lucide-react';
import { apiUrl } from '../lib/api';
import { useToast } from '../context/ToastContext';
import PerimeterStatusConsole from '../components/PerimeterStatusConsole';
import { AgentNodeNetwork } from '../components/CyberIllustrations';

interface PostureData {
  coverageScore: number;
  controls: {
    activeRulesets: number;
    totalAgents: number;
    validMandates: number;
    agentsWithoutMandate: { id: string; name: string }[];
    enabledPlaybooks: number;
    totalPlaybooks: number;
    latestRedTeam: { score: number; executedAt: string } | null;
  };
  recommendations: string[];
}

interface Playbook {
  id: string;
  name: string;
  description: string;
  condition: string;
  threshold: number;
  windowMins: number;
  action: string;
  enabled: boolean;
}

interface PlaybookLog {
  id: string;
  playbookName: string;
  agentId: string;
  action: string;
  triggerRule: string;
  reason: string;
  undone: boolean;
  createdAt: string;
}

interface AuditEntry {
  id: string;
  seq: number;
  actor: string;
  action: string;
  target: string;
  details: string;
  prevHash: string;
  hash: string;
  createdAt: string;
}

export default function Posture() {
  const toast = useToast();
  const [posture, setPosture] = useState<PostureData | null>(null);
  const [playbooks, setPlaybooks] = useState<Playbook[]>([]);
  const [logs, setLogs] = useState<PlaybookLog[]>([]);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [verifyResult, setVerifyResult] = useState<{ valid: boolean; checkedCount: number; brokenAt: number | null } | null>(null);
  const [verifying, setVerifying] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const [pRes, pbRes, lRes, aRes] = await Promise.all([
        fetch(apiUrl('/api/posture')),
        fetch(apiUrl('/api/playbooks')),
        fetch(apiUrl('/api/playbooks/logs')),
        fetch(apiUrl('/api/audit-chain')),
      ]);
      if (pRes.ok) setPosture(await pRes.json());
      if (pbRes.ok) { const d = await pbRes.json(); setPlaybooks(d.playbooks || []); }
      if (lRes.ok) { const d = await lRes.json(); setLogs(d.logs || []); }
      if (aRes.ok) { const d = await aRes.json(); setAudit(d.entries || []); }
    } catch { /* ignore */ }
  }, []);

  useEffect(() => { loadAll(); }, [loadAll]);

  const togglePlaybook = async (id: string) => {
    const res = await fetch(apiUrl(`/api/playbooks/${id}/toggle`), { method: 'PATCH' });
    if (res.ok) {
      toast.success('Playbook updated');
      loadAll();
    }
  };

  const undoLog = async (id: string) => {
    const res = await fetch(apiUrl(`/api/playbooks/logs/${id}/undo`), { method: 'POST' });
    if (res.ok) {
      toast.success('Playbook action undone');
      loadAll();
    }
  };

  const verifyChain = async () => {
    setVerifying(true);
    try {
      const res = await fetch(apiUrl('/api/audit-chain/verify'), { method: 'POST' });
      if (res.ok) {
        const data = await res.json();
        setVerifyResult(data);
        if (data.valid) toast.success('Audit chain verified', `${data.checkedCount} entries intact`);
        else toast.error('Audit chain tampered!', `Broken at seq #${data.brokenAt}`);
      }
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-[10px] bg-[#4F46E5]/15 border border-[#4F46E5]/30">
            <ShieldCheck className="w-5 h-5 text-[#4F46E5]" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[#0F172A]">Security Posture &amp; Audit</h1>
            <p className="text-sm text-slate-500">
              Control health, automated response playbooks, and tamper-evident SHA-256 audit log
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <AgentNodeNetwork className="w-24 h-16 hidden sm:block" />
          <button
            onClick={loadAll}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>
      </div>

      <PerimeterStatusConsole />

      {/* Posture Summary */}
      {posture && (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-[12px] p-4">
            <div className="text-xs font-semibold text-slate-500 uppercase">Coverage Score</div>
            <div className={`text-3xl font-bold mt-1 ${posture.coverageScore >= 85 ? 'text-emerald-600' : 'text-amber-600'}`}>
              {posture.coverageScore}%
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-[12px] p-4">
            <div className="text-xs font-semibold text-slate-500 uppercase">Valid Mandates</div>
            <div className="text-3xl font-bold text-[#0F172A] mt-1">
              {posture.controls.validMandates}/{posture.controls.totalAgents}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-[12px] p-4">
            <div className="text-xs font-semibold text-slate-500 uppercase">Playbooks Enabled</div>
            <div className="text-3xl font-bold text-[#0F172A] mt-1">
              {posture.controls.enabledPlaybooks}/{posture.controls.totalPlaybooks}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-[12px] p-4">
            <div className="text-xs font-semibold text-slate-500 uppercase">Latest Red Team</div>
            <div className="text-3xl font-bold text-[#4F46E5] mt-1">
              {posture.controls.latestRedTeam ? `${posture.controls.latestRedTeam.score}%` : '—'}
            </div>
          </div>
        </div>
      )}

      {posture && posture.recommendations.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-[12px] p-4 space-y-1.5">
          <div className="flex items-center gap-2 text-sm font-semibold text-amber-800">
            <AlertTriangle className="w-4 h-4" /> Posture Recommendations
          </div>
          <ul className="list-disc list-inside text-xs text-amber-800 space-y-1">
            {posture.recommendations.map((r, i) => <li key={i}>{r}</li>)}
          </ul>
        </div>
      )}

      {/* Response Playbooks */}
      <div className="bg-white border border-slate-200 rounded-[12px] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center gap-2">
          <Zap className="w-4 h-4 text-[#4F46E5]" />
          <h2 className="text-sm font-semibold text-[#0F172A]">Automated Response Playbooks</h2>
        </div>
        <div className="divide-y divide-slate-100">
          {playbooks.map(pb => (
            <div key={pb.id} className="px-5 py-3.5 flex items-center justify-between gap-4">
              <div>
                <div className="font-medium text-sm text-[#0F172A]">{pb.name}</div>
                <div className="text-xs text-slate-500 mt-0.5">{pb.description}</div>
                <div className="text-[11px] font-mono text-slate-400 mt-1">
                  WHEN {pb.condition} (threshold={pb.threshold}) → {pb.action}
                </div>
              </div>
              <button
                onClick={() => togglePlaybook(pb.id)}
                className={`px-3 py-1 rounded-full text-xs font-semibold border ${
                  pb.enabled
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-slate-100 text-slate-500 border-slate-200'
                }`}
              >
                {pb.enabled ? 'Enabled' : 'Disabled'}
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Playbook Execution Logs with Undo */}
      {logs.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-[12px] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-[#0F172A]">Playbook Action Log</h2>
          </div>
          <div className="divide-y divide-slate-100">
            {logs.slice(0, 10).map(l => (
              <div key={l.id} className="px-5 py-3 flex items-center justify-between gap-4 text-xs">
                <div>
                  <span className="font-semibold text-[#0F172A]">{l.playbookName}</span>
                  <span className="text-slate-500"> · {l.action} on {l.agentId} — {l.reason}</span>
                </div>
                {!l.undone ? (
                  <button
                    onClick={() => undoLog(l.id)}
                    className="flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 hover:bg-slate-50 text-slate-700 font-medium"
                  >
                    <RotateCcw className="w-3 h-3" /> Undo
                  </button>
                ) : (
                  <span className="text-slate-400 italic">Undone</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tamper-Evident Audit Chain */}
      <div className="bg-white border border-slate-200 rounded-[12px] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-[#4F46E5]" />
            <h2 className="text-sm font-semibold text-[#0F172A]">Tamper-Evident Audit Chain (SHA-256)</h2>
          </div>
          <div className="flex items-center gap-3">
            {verifyResult && (
              <span className={`text-xs font-semibold flex items-center gap-1 ${verifyResult.valid ? 'text-emerald-600' : 'text-rose-600'}`}>
                <CheckCircle2 className="w-3.5 h-3.5" />
                {verifyResult.valid ? `Chain Valid (${verifyResult.checkedCount} entries)` : `Broken at #${verifyResult.brokenAt}`}
              </span>
            )}
            <button
              onClick={verifyChain}
              disabled={verifying}
              className="px-3 py-1.5 rounded-[8px] bg-[#4F46E5] hover:bg-[#4338CA] text-white text-xs font-semibold disabled:opacity-60"
            >
              {verifying ? 'Verifying…' : 'Verify Chain'}
            </button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-100 text-left text-slate-500">
                <th className="px-4 py-2.5">Seq</th>
                <th className="px-4 py-2.5">Actor</th>
                <th className="px-4 py-2.5">Action</th>
                <th className="px-4 py-2.5">Details</th>
                <th className="px-4 py-2.5">SHA-256 Hash</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {audit.slice(0, 15).map(e => (
                <tr key={e.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 font-mono text-slate-500">#{e.seq}</td>
                  <td className="px-4 py-2.5 font-medium text-[#0F172A]">{e.actor}</td>
                  <td className="px-4 py-2.5 font-mono text-[#4F46E5]">{e.action}</td>
                  <td className="px-4 py-2.5 text-slate-600">{e.details}</td>
                  <td className="px-4 py-2.5 font-mono text-slate-400">{e.hash.slice(0, 16)}…</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
