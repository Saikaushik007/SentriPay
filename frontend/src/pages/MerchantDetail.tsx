import { useState, useEffect, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import { ArrowLeft, Store, ShieldAlert, CheckCircle2, Ban } from 'lucide-react';
import { apiUrl } from '../lib/api';
import { useToast } from '../context/ToastContext';

interface MerchantDetailData {
  name: string;
  isDenylisted: boolean;
  stats: {
    totalCount: number;
    approvedCount: number;
    blockedCount: number;
    flaggedCount: number;
    totalSpend: number;
  };
  ruleHits: { reason: string; count: number }[];
  transactions: {
    id: string;
    agentId: string;
    agent?: { id: string; name: string };
    amount: number;
    status: string;
    reason: string;
    riskScore: number;
    createdAt: string;
  }[];
}

export default function MerchantDetail() {
  const { name } = useParams<{ name: string }>();
  const toast = useToast();
  const [data, setData] = useState<MerchantDetailData | null>(null);
  const [toggling, setToggling] = useState(false);

  const load = useCallback(async () => {
    if (!name) return;
    try {
      const res = await fetch(apiUrl(`/api/merchants/${encodeURIComponent(name)}`));
      if (res.ok) setData(await res.json());
    } catch { /* ignore */ }
  }, [name]);

  useEffect(() => { load(); }, [load]);

  const toggleDenylist = async () => {
    if (!name) return;
    setToggling(true);
    try {
      const res = await fetch(apiUrl(`/api/merchants/${encodeURIComponent(name)}/denylist`), { method: 'POST' });
      if (res.ok) {
        const d = await res.json();
        toast.success(d.isDenylisted ? 'Added to denylist' : 'Removed from denylist');
        load();
      }
    } finally {
      setToggling(false);
    }
  };

  if (!data) {
    return (
      <div className="max-w-5xl mx-auto p-6 text-sm text-slate-500">
        Loading merchant investigation profile…
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <Link to="/merchants" className="p-2 rounded-[8px] border border-slate-200 bg-white hover:bg-slate-50 text-slate-600">
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div className="p-2.5 rounded-[10px] bg-[#4F46E5]/10 border border-[#4F46E5]/20">
            <Store className="w-5 h-5 text-[#4F46E5]" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-[#0F172A]">{data.name}</h1>
              {data.isDenylisted ? (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-100 text-rose-700 border border-rose-200">
                  Denylisted
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-700 border border-emerald-200">
                  Allowed
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500">Merchant investigation profile, rule hits &amp; payment timeline</p>
          </div>
        </div>

        <button
          onClick={toggleDenylist}
          disabled={toggling}
          className={`flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] text-xs font-semibold border transition-colors ${
            data.isDenylisted
              ? 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              : 'bg-rose-600 border-rose-600 text-white hover:bg-rose-700'
          }`}
        >
          {data.isDenylisted ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Ban className="w-3.5 h-3.5" />}
          {data.isDenylisted ? 'Remove from Denylist' : 'Add to Denylist'}
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {[
          { label: 'Approved Spend', val: `$${data.stats.totalSpend}` },
          { label: 'Total Payments', val: data.stats.totalCount },
          { label: 'Blocked', val: data.stats.blockedCount },
          { label: 'Flagged', val: data.stats.flaggedCount },
        ].map(s => (
          <div key={s.label} className="bg-white border border-slate-200 rounded-[12px] p-4">
            <div className="text-xs text-slate-500">{s.label}</div>
            <div className="text-2xl font-bold text-[#0F172A] mt-1">{s.val}</div>
          </div>
        ))}
      </div>

      {/* Rule Hits */}
      {data.ruleHits.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-[12px] p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#0F172A] mb-3">
            <ShieldAlert className="w-4 h-4 text-rose-600" /> Rule Hits
          </div>
          <div className="space-y-2 text-xs">
            {data.ruleHits.map(h => (
              <div key={h.reason} className="flex justify-between items-center p-2 rounded bg-slate-50">
                <span className="text-slate-700">{h.reason}</span>
                <span className="font-mono font-semibold text-[#0F172A]">{h.count}x</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Payment Timeline */}
      <div className="bg-white border border-slate-200 rounded-[12px] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-[#0F172A]">Payment Timeline</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-100 text-left text-slate-500">
                <th className="px-4 py-2.5">Time</th>
                <th className="px-4 py-2.5">Agent</th>
                <th className="px-4 py-2.5">Amount</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Risk</th>
                <th className="px-4 py-2.5">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.transactions.map(t => (
                <tr key={t.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 font-mono text-slate-500">{new Date(t.createdAt).toLocaleString()}</td>
                  <td className="px-4 py-2.5">
                    <Link to={`/agents/${t.agentId}`} className="text-[#4F46E5] hover:underline font-medium">
                      {t.agent?.name || t.agentId}
                    </Link>
                  </td>
                  <td className="px-4 py-2.5 font-mono font-semibold text-[#0F172A]">${t.amount}</td>
                  <td className="px-4 py-2.5 font-mono">{t.status}</td>
                  <td className="px-4 py-2.5 font-mono">{t.riskScore}</td>
                  <td className="px-4 py-2.5 text-slate-600">{t.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
