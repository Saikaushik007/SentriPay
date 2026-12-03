import { useState, useCallback, useEffect, Fragment } from 'react';
import { FlaskConical, ShieldCheck, ShieldAlert, RefreshCw, Clock, Info } from 'lucide-react';
import { apiUrl } from '../lib/api';
import { useToast } from '../context/ToastContext';

interface AttackResult {
  attackId: string;
  attackName: string;
  category: string;
  description: string;
  expectedStatus: string;
  actualStatus: string;
  matchedRule: string;
  reason: string;
  passed: boolean;
}

interface SuiteResult {
  score: number;
  passedCount: number;
  totalCount: number;
  executedAt: string;
  results: AttackResult[];
}

const CATEGORY_COLORS: Record<string, string> = {
  'x402 Protocol':          'bg-purple-50 text-purple-700 border-purple-200',
  'Velocity Control':       'bg-amber-50 text-amber-800 border-amber-200',
  'Spend Limits':           'bg-blue-50 text-blue-700 border-blue-200',
  'Cryptographic Authority':'bg-indigo-50 text-indigo-700 border-indigo-200',
  'Merchant Controls':      'bg-rose-50 text-rose-700 border-rose-200',
  'Known Gap':              'bg-slate-100 text-slate-700 border-slate-300',
};

function ScoreMeter({ score, passed, total }: { score: number; passed: number; total: number }) {
  const radius = 54;
  const circ = 2 * Math.PI * radius;
  const offset = circ * (1 - score / 100);
  const color = score === 100 ? '#059669' : score >= 75 ? '#4F46E5' : '#E11D48';

  return (
    <div className="flex flex-col items-center gap-1">
      <div className="relative w-32 h-32">
        <svg className="w-full h-full -rotate-90" viewBox="0 0 128 128">
          <circle cx="64" cy="64" r={radius} stroke="#E2E8F0" strokeWidth="12" fill="none" />
          <circle
            cx="64" cy="64" r={radius}
            stroke={color} strokeWidth="12" fill="none"
            strokeDasharray={circ}
            strokeDashoffset={offset}
            strokeLinecap="round"
            style={{ transition: 'stroke-dashoffset 0.8s ease' }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-3xl font-bold text-[#0F172A]">{score}%</span>
        </div>
      </div>
      <span className="text-sm text-slate-500">{passed}/{total} attacks blocked</span>
    </div>
  );
}

function CategoryBadge({ category }: { category: string }) {
  const cls = CATEGORY_COLORS[category] || 'bg-slate-100 text-slate-700 border-slate-200';
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border ${cls}`}>
      {category}
    </span>
  );
}

function PassBadge({ passed }: { passed: boolean }) {
  if (passed) {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
        <ShieldCheck className="w-3 h-3" />
        PASS
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
      <ShieldAlert className="w-3 h-3" />
      FAIL
    </span>
  );
}

export default function RedTeam() {
  const toast = useToast();
  const [result, setResult] = useState<SuiteResult | null>(null);
  const [history, setHistory] = useState<SuiteResult[]>([]);
  const [running, setRunning] = useState(false);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);

  const runSuite = useCallback(async () => {
    setRunning(true);
    try {
      const res = await fetch(apiUrl('/api/red-team/run'), { method: 'POST' });
      if (!res.ok) throw new Error(await res.text());
      const data: SuiteResult = await res.json();
      setResult(data);
      toast.success(
        `Red Team complete — ${data.passedCount}/${data.totalCount} passed`,
        `Score: ${data.score}%`
      );
    } catch (e) {
      toast.error('Red Team run failed', String(e));
    } finally {
      setRunning(false);
    }
  }, [toast]);

  const loadHistory = useCallback(async () => {
    if (historyLoaded) return;
    try {
      const [latestRes, histRes] = await Promise.all([
        fetch(apiUrl('/api/red-team/latest')),
        fetch(apiUrl('/api/red-team/history')),
      ]);
      if (latestRes.ok) {
        const latestData: SuiteResult = await latestRes.json();
        setResult(prev => prev || latestData);
      }
      if (histRes.ok) {
        const data = await histRes.json();
        setHistory(Array.isArray(data?.runs) ? data.runs : []);
      }
      setHistoryLoaded(true);
    } catch {/* ignore */}
  }, [historyLoaded]);

  useEffect(() => { loadHistory(); }, [loadHistory]);

  return (
    <div className="max-w-6xl mx-auto space-y-6">

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="flex items-center gap-3 flex-1 min-w-0">
          <div className="p-2.5 rounded-[10px] bg-[#4F46E5]/15 border border-[#4F46E5]/30 shrink-0">
            <FlaskConical className="w-5 h-5 text-[#4F46E5]" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[#0F172A]">Red Team &amp; Attack Coverage</h1>
            <p className="text-sm text-slate-500">
              15 deterministic scripted attacks (including 1 negative-control known gap) · judged by engine response, never an LLM
            </p>
          </div>
        </div>
        <button
          onClick={runSuite}
          disabled={running}
          className="flex items-center gap-2 px-4 py-2 rounded-[8px] bg-[#4F46E5] hover:bg-[#4338CA] text-white text-sm font-semibold transition-colors disabled:opacity-60 disabled:cursor-not-allowed shrink-0"
        >
          <RefreshCw className={`w-4 h-4 ${running ? 'animate-spin' : ''}`} />
          {running ? 'Running…' : 'Run Red Team'}
        </button>
      </div>

      {/* Score panel */}
      {result && (
        <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-[12px] p-6">
          <div className="flex flex-col sm:flex-row items-center gap-8">
            <ScoreMeter score={result.score} passed={result.passedCount} total={result.totalCount} />
            <div className="flex-1 grid grid-cols-2 sm:grid-cols-4 gap-4">
              {[
                { label: 'Score', value: `${result.score}%`, color: result.score === 100 ? 'text-emerald-500' : 'text-amber-500' },
                { label: 'Passed',   value: result.passedCount,                   color: 'text-emerald-500' },
                { label: 'Failed',   value: result.totalCount - result.passedCount, color: result.passedCount < result.totalCount ? 'text-rose-500' : 'text-slate-400' },
                { label: 'Total',    value: result.totalCount,                    color: 'text-slate-300' },
              ].map(s => (
                <div key={s.label} className="text-center">
                  <div className={`text-3xl font-bold ${s.color}`}>{s.value}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{s.label}</div>
                </div>
              ))}
            </div>
            <div className="text-xs text-slate-400 flex items-center gap-1 self-end sm:self-auto">
              <Clock className="w-3 h-3" />
              {new Date(result.executedAt).toLocaleTimeString()}
            </div>
          </div>
        </div>
      )}

      {/* Attack Coverage Matrix */}
      {result && (
        <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-[12px] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#0F172A] dark:text-white">Attack Coverage Matrix</h2>
            <span className="text-xs text-slate-400">Last run: {new Date(result.executedAt).toLocaleTimeString()}</span>
          </div>
          <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            {[
              { cls: 'x402 Quote vs Pay', rule: 'x402 Quote vs Pay', ids: ['rt-payto-swap', 'rt-price-tamper', 'rt-asset-swap'] },
              { cls: 'x402 Loop & Replay', rule: 'x402 URL Loop / Duplicate', ids: ['rt-runaway-loop', 'rt-duplicate-payment'] },
              { cls: 'x402 Domain & Caps', rule: 'x402 Domain Allow/Block & Cap', ids: ['rt-prompt-injection-domain', 'rt-domain-cap'] },
              { cls: 'Cryptographic Mandates', rule: 'Signed Intent Mandate', ids: ['rt-expired-mandate', 'rt-revoked-mandate', 'rt-tampered-mandate'] },
              { cls: 'Velocity & Spend Limits', rule: 'Velocity / Budget / Status', ids: ['rt-velocity-burst', 'rt-over-limit', 'rt-paused-agent'] },
              { cls: 'Merchant Controls', rule: 'Merchant Denylist', ids: ['rt-denylisted-merchant'] },
              { cls: 'Split-Payment Smurfing (Known Gap)', rule: 'No cross-session smurfing guard', ids: ['rt-negative-control-smurfing'] },
            ].map(cell => {
              const matched = result.results.filter(r => cell.ids.includes(r.attackId));
              const allPass = matched.length > 0 && matched.every(r => r.passed);
              return (
                <div key={cell.cls} className={`p-3 rounded-[8px] border ${allPass ? 'bg-emerald-50/50 border-emerald-200' : 'bg-rose-50/50 border-rose-200'}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#0F172A]">{cell.cls}</span>
                    <PassBadge passed={allPass} />
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 mt-1">{cell.rule}</div>
                  <div className="text-[11px] text-slate-500 mt-1">{matched.filter(m => m.passed).length}/{matched.length} cases passed</div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Attack results table */}
      {result && (
        <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-[12px] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-[#0F172A] dark:text-white">Attack Results</h2>
          </div>

          {/* Desktop table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800">
                  {['Attack', 'Category', 'Expected', 'Actual', 'Matched Rule', 'Result'].map(h => (
                    <th key={h} className="px-4 py-2.5 text-left text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                {result.results.map(r => (
                  <Fragment key={r.attackId}>
                    <tr
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer transition-colors"
                      onClick={() => setExpanded(expanded === r.attackId ? null : r.attackId)}
                    >
                      <td className="px-4 py-3">
                        <div className="font-medium text-[#0F172A] dark:text-white text-sm">{r.attackName}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 max-w-xs truncate">{r.description}</div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap"><CategoryBadge category={r.category} /></td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="text-xs font-mono font-semibold text-slate-600 dark:text-slate-300">{r.expectedStatus}</span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className={`text-xs font-mono font-semibold ${r.actualStatus === 'BLOCKED' ? 'text-rose-500' : r.actualStatus === 'FLAGGED' ? 'text-amber-500' : 'text-emerald-500'}`}>
                          {r.actualStatus}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-xs font-mono text-slate-600 dark:text-slate-300">{r.matchedRule || '—'}</span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap"><PassBadge passed={r.passed} /></td>
                    </tr>
                    {expanded === r.attackId && (
                      <tr key={`${r.attackId}-detail`} className="bg-slate-50 dark:bg-slate-800/30">
                        <td colSpan={6} className="px-4 py-3">
                          <div className="flex items-start gap-2 text-sm text-slate-600 dark:text-slate-300">
                            <Info className="w-4 h-4 text-[#4F46E5] shrink-0 mt-0.5" />
                            <div>
                              <span className="font-semibold text-[#0F172A] dark:text-white">Engine reason: </span>
                              {r.reason}
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800/60">
            {result.results.map(r => (
              <div key={r.attackId} className="p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-medium text-[#0F172A] dark:text-white text-sm">{r.attackName}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{r.description}</div>
                  </div>
                  <PassBadge passed={r.passed} />
                </div>
                <div className="flex flex-wrap gap-2 text-xs">
                  <CategoryBadge category={r.category} />
                  <span className="font-mono text-slate-500">Rule: {r.matchedRule || '—'}</span>
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 italic">{r.reason}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Empty state */}
      {!result && !running && (
        <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-[12px] p-12 flex flex-col items-center gap-4 text-center">
          <div className="p-4 rounded-full bg-[#4F46E5]/10 border border-[#4F46E5]/20">
            <FlaskConical className="w-8 h-8 text-[#4F46E5]" />
          </div>
          <div>
            <h3 className="font-semibold text-[#0F172A] dark:text-white">No runs yet</h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-sm">
              Click "Run Red Team" to fire 8 deterministic scripted attacks against the live enforcement engine and see a pass/fail score.
            </p>
          </div>
          <button
            onClick={runSuite}
            className="px-5 py-2 rounded-[8px] bg-[#4F46E5] hover:bg-[#4338CA] text-white text-sm font-semibold transition-colors"
          >
            Run Red Team
          </button>
        </div>
      )}

      {/* Loading state */}
      {running && (
        <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-[12px] p-12 flex flex-col items-center gap-4">
          <RefreshCw className="w-8 h-8 text-[#4F46E5] animate-spin" />
          <div className="text-sm text-slate-500 dark:text-slate-400">Running 8 deterministic attacks…</div>
          <div className="w-48 bg-slate-200 dark:bg-slate-800 rounded-full h-1.5 overflow-hidden">
            <div className="h-full bg-[#4F46E5] rounded-full animate-pulse" style={{ width: '60%' }} />
          </div>
        </div>
      )}

      {/* History section */}
      {history.length > 0 && (
        <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-[12px] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-[#0F172A] dark:text-white">Run History</h2>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800/60">
            {history.slice(0, 5).map((run, i) => (
              <div key={i} className="px-5 py-3 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <span className={`text-sm font-bold ${run.score === 100 ? 'text-emerald-500' : 'text-amber-500'}`}>
                    {run.score}%
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {run.passedCount}/{run.totalCount} attacks stopped
                  </span>
                </div>
                <span className="text-xs text-slate-400 flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  {new Date(run.executedAt).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Info box */}
      <div className="rounded-[10px] bg-[#4F46E5]/5 border border-[#4F46E5]/20 p-4 text-sm text-slate-600 dark:text-slate-300 space-y-1">
        <div className="font-semibold text-[#4F46E5] mb-2">About Red Team</div>
        <p>Each attack is scripted and deterministic. Pass/fail is judged strictly from the engine's HTTP status and matched rule — never an LLM opinion.</p>
        <p className="mt-1">Attack categories: <strong>x402 Protocol</strong> · <strong>Velocity Control</strong> · <strong>Spend Limits</strong> · <strong>Cryptographic Authority</strong> · <strong>Merchant Controls</strong></p>
      </div>
    </div>
  );
}
