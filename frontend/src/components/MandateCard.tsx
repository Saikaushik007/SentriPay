import { useEffect, useState } from 'react';
import { KeyRound, RefreshCw, ShieldAlert, ShieldCheck, PlusCircle } from 'lucide-react';
import { apiUrl } from '../lib/api';

export default function MandateCard({ agentId }: { agentId: string }) {
  const [active, setActive] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const loadMandate = async () => {
    try {
      setLoading(true);
      const res = await fetch(apiUrl(`/api/agents/${agentId}/mandate`));
      if (res.ok) {
        const json = await res.json();
        setActive(json.active || null);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMandate();
  }, [agentId]);

  const handleIssue = async () => {
    setBusy(true);
    try {
      await fetch(apiUrl(`/api/agents/${agentId}/mandate/issue`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ maxTxLimit: 1500, dailyBudget: 2000, validDays: 30 }),
      });
      await loadMandate();
    } finally {
      setBusy(false);
    }
  };

  const handleRotate = async () => {
    setBusy(true);
    try {
      await fetch(apiUrl(`/api/agents/${agentId}/mandate/rotate`), { method: 'POST' });
      await loadMandate();
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async () => {
    setBusy(true);
    try {
      await fetch(apiUrl(`/api/agents/${agentId}/mandate/revoke`), { method: 'POST' });
      await loadMandate();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-white border border-[#E5E7EB] rounded-[12px] p-5 shadow-sm space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#E5E7EB]">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-[8px] bg-[#4F46E5]/10 text-[#4F46E5] flex items-center justify-center">
            <KeyRound className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[#0F172A]">Signed Intent Mandate (Ed25519)</h3>
            <p className="text-xs text-[#64748B]">Cryptographic spending authority verified on every payment</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleIssue}
            disabled={busy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] text-xs font-medium text-white bg-[#4F46E5] hover:bg-[#4338CA] disabled:opacity-50"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            Issue
          </button>
          {active && (
            <>
              <button
                onClick={handleRotate}
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] text-xs font-medium text-[#0F172A] bg-white border border-[#E5E7EB] hover:bg-[#F8FAFC] disabled:opacity-50"
              >
                <RefreshCw className="w-3.5 h-3.5 text-[#64748B]" />
                Rotate
              </button>
              <button
                onClick={handleRevoke}
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] text-xs font-medium text-[#E11D48] bg-white border border-[#FECDD3] hover:bg-[#FFF1F2] disabled:opacity-50"
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                Revoke
              </button>
            </>
          )}
        </div>
      </div>

      {loading ? (
        <div className="text-xs text-[#64748B] py-4">Loading cryptographic mandate...</div>
      ) : !active ? (
        <div className="p-4 rounded-[8px] bg-[#FFF1F2] border border-[#FECDD3] text-xs text-[#E11D48] flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>No active Intent Mandate. All payments from this agent will be blocked until a mandate is issued.</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="p-3 rounded-[8px] bg-[#F8FAFC] border border-[#E5E7EB]">
            <div className="text-[#64748B]">Status & Algorithm</div>
            <div className="mt-1 flex items-center gap-1.5 font-semibold text-[#059669]">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{active.status} ({active.algorithm})</span>
            </div>
          </div>
          <div className="p-3 rounded-[8px] bg-[#F8FAFC] border border-[#E5E7EB]">
            <div className="text-[#64748B]">Mandate Limits</div>
            <div className="mt-1 font-mono font-semibold text-[#0F172A]">
              ${Number(active.mandate?.maxTxLimit ?? 0).toLocaleString()} / tx · ${Number(active.mandate?.dailyBudget ?? 0).toLocaleString()} / 24h
            </div>
          </div>
          <div className="p-3 rounded-[8px] bg-[#F8FAFC] border border-[#E5E7EB]">
            <div className="text-[#64748B]">Expires At</div>
            <div className="mt-1 font-mono text-[#0F172A]">
              {new Date(active.expiresAt).toLocaleDateString()}
            </div>
          </div>
          <div className="p-3 rounded-[8px] bg-[#F8FAFC] border border-[#E5E7EB]">
            <div className="text-[#64748B]">Signature</div>
            <div className="mt-1 font-mono text-[#475569] truncate" title={active.signature}>
              {active.signature?.slice(0, 22)}…
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
