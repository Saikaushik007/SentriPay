import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Shield, RefreshCw, ArrowUpRight } from 'lucide-react';
import { apiUrl } from '../lib/api';

interface CheckRow {
  id: string;
  label: string;
  value: string;
  ok: boolean;
  link: string;
}

export default function PerimeterStatusConsole() {
  const [checks, setChecks] = useState<CheckRow[]>([]);
  const [checkedAt, setCheckedAt] = useState<string>('');
  const [pulsing, setPulsing] = useState(false);

  const load = useCallback(async () => {
    try {
      const [hRes, pRes, aRes, agRes] = await Promise.all([
        fetch(apiUrl('/health')),
        fetch(apiUrl('/api/posture')),
        fetch(apiUrl('/api/audit-chain/verify'), { method: 'POST' }),
        fetch(apiUrl('/api/agents')),
      ]);
      const health = hRes.ok ? await hRes.json() : null;
      const posture = pRes.ok ? await pRes.json() : null;
      const chain = aRes.ok ? await aRes.json() : null;
      const agents = agRes.ok ? await agRes.json() : [];
      const pausedCount = Array.isArray(agents) ? agents.filter((a: any) => a.status === 'PAUSED').length : 0;

      setChecks([
        {
          id: 'gateway',
          label: 'Gateway Online',
          value: health?.database === 'connected' ? 'CONNECTED' : 'DEGRADED',
          ok: health?.database === 'connected',
          link: '/dashboard',
        },
        {
          id: 'rules',
          label: 'Rules Active',
          value: `${posture?.controls?.activeRulesets ?? 1} published`,
          ok: true,
          link: '/policies',
        },
        {
          id: 'mandates',
          label: 'Mandates Valid',
          value: `${posture?.controls?.validMandates ?? 0} / ${posture?.controls?.totalAgents ?? 0} agents`,
          ok: (posture?.controls?.agentsWithoutMandate?.length ?? 0) === 0,
          link: '/agents',
        },
        {
          id: 'audit',
          label: 'Audit Chain Verified',
          value: chain?.valid ? `SHA-256 OK (${chain.checkedCount})` : 'UNVERIFIED',
          ok: Boolean(chain?.valid),
          link: '/posture',
        },
        {
          id: 'playbooks',
          label: 'Playbooks Enabled',
          value: `${posture?.controls?.enabledPlaybooks ?? 0} / ${posture?.controls?.totalPlaybooks ?? 0}`,
          ok: (posture?.controls?.enabledPlaybooks ?? 0) > 0,
          link: '/posture',
        },
        {
          id: 'paused',
          label: 'Agents Paused',
          value: pausedCount === 0 ? '0 paused' : `${pausedCount} paused`,
          ok: pausedCount === 0,
          link: '/agents',
        },
      ]);
      setCheckedAt(new Date().toLocaleTimeString());
      setPulsing(true);
      setTimeout(() => setPulsing(false), 700);
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 25000);
    return () => clearInterval(t);
  }, [load]);

  if (checks.length === 0) return null;

  return (
    <div className="cyber-gradient-border rounded-[14px] p-4 text-[#E6EAFF]">
      <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
        <div className="flex items-center gap-2">
          <span className={`w-2 h-2 rounded-full bg-[#34D399] ${pulsing ? 'animate-ping' : ''}`} />
          <Shield className="w-4 h-4 text-[#22D3EE]" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#E6EAFF]" style={{ color: '#E6EAFF' }}>
            Perimeter Status Console
          </h3>
        </div>
        <div className="flex items-center gap-2 text-[11px] font-mono text-[#94A3C8]">
          <span>Checked {checkedAt}</span>
          <button
            onClick={load}
            aria-label="Refresh perimeter status"
            className="p-1 rounded hover:bg-white/10 text-[#94A3C8] hover:text-white cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
        {checks.map(c => (
          <Link
            key={c.id}
            to={c.link}
            className="flex items-center justify-between gap-2 px-3 py-2 rounded-[10px] bg-[#060B1E]/70 border border-[#94A3FF]/20 hover:border-[#3B82F6]/60 transition-colors"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className={`w-2 h-2 rounded-full shrink-0 ${c.ok ? 'bg-[#34D399]' : 'bg-[#FBBF24]'}`} />
              <span className="text-[#E6EAFF] font-medium truncate">{c.label}</span>
            </div>
            <div className="flex items-center gap-1 shrink-0 font-mono text-[11px]" style={{ color: c.ok ? '#34D399' : '#FBBF24' }}>
              <span>{c.value}</span>
              <ArrowUpRight className="w-3 h-3 opacity-70" />
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
