import { useEffect, useState, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Check, X, RefreshCw, ArrowUpRight, UserPlus, Clock, AlertTriangle } from 'lucide-react';
import { apiUrl, socket } from '../lib/api';
import { useToast } from '../context/ToastContext';
import {
  Card,
  Button,
  AgentInitials,
  PageHeader,
  Skeleton,
  EmptyState,
  ErrorState,
} from '../components/ui/primitives';
import TransactionDrawer from '../components/TransactionDrawer';
import { formatCurrency, formatDateTime, formatRelativeTime } from '../lib/utils';

type ReviewTx = {
  id: string;
  amount: number;
  merchant: string;
  agentId: string;
  status: 'APPROVED' | 'BLOCKED' | 'FLAGGED';
  reason: string;
  riskScore?: number;
  ruleResults?: any;
  riskBreakdown?: any;
  createdAt?: string;
  assignedTo?: string | null;
  escalated?: boolean;
  approvers?: string[];
  requiredApprovers?: number;
};

type QueueStats = {
  decidedCount: number;
  avgDecisionSeconds: number;
  avgDecisionMins: number;
  escalatedCount: number;
  assignedCount: number;
};

const DEFAULT_NOTES: Record<'APPROVE' | 'REJECT' | 'ESCALATE', string> = {
  APPROVE: 'Verified legitimate agent spend within operational mandate',
  REJECT: 'Declined in fraud triage: policy risk indicator confirmed',
  ESCALATE: 'Escalated to Senior Fraud Lead for secondary verification',
};

export default function Approvals() {
  const toast = useToast();
  const [items, setItems] = useState<ReviewTx[]>([]);
  const [stats, setStats] = useState<QueueStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectedTx, setSelectedTx] = useState<ReviewTx | null>(null);
  const [confirmAction, setConfirmAction] = useState<{ txs: ReviewTx[]; action: 'APPROVE' | 'REJECT' | 'ESCALATE' } | null>(null);
  const [reviewer, setReviewer] = useState('Compliance Officer');
  const [note, setNote] = useState(DEFAULT_NOTES.APPROVE);
  const [submitting, setSubmitting] = useState(false);

  // Triage filters & view controls
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'UNASSIGNED' | 'MINE' | 'ESCALATED'>('ALL');
  const [agentFilter, setAgentFilter] = useState<string>('ALL');
  const [riskFilter, setRiskFilter] = useState<'ALL' | 'ELEVATED' | 'HIGH'>('ALL');
  const [ageFilter, setAgeFilter] = useState<'ALL' | '15M' | '60M'>('ALL');
  const [sortBy, setSortBy] = useState<'PRIORITY' | 'NEWEST'>('PRIORITY');
  const [dense, setDense] = useState(false);

  const fetchQueue = useCallback(async () => {
    setError(null);
    try {
      const [res, sRes] = await Promise.all([
        fetch(apiUrl('/api/review-queue')),
        fetch(apiUrl('/api/review-queue/stats')),
      ]);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setItems(Array.isArray(data) ? data : []);
      if (sRes.ok) setStats(await sRes.json());
      setSelectedIds(new Set());
    } catch (e: any) {
      setError(e?.message || 'Failed to load review queue');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchQueue();
    const onUpdate = () => fetchQueue();
    socket.on('new_transaction', onUpdate);
    socket.on('transaction_updated', onUpdate);
    socket.on('transaction_multisig_update', onUpdate);
    socket.on('demo_reset', onUpdate);
    return () => {
      socket.off('new_transaction', onUpdate);
      socket.off('transaction_updated', onUpdate);
      socket.off('transaction_multisig_update', onUpdate);
      socket.off('demo_reset', onUpdate);
    };
  }, [fetchQueue]);

  const openConfirm = (txs: ReviewTx[], action: 'APPROVE' | 'REJECT' | 'ESCALATE') => {
    setNote(DEFAULT_NOTES[action]);
    setConfirmAction({ txs, action });
  };

  const assignToMe = async (txIds: string[]) => {
    try {
      await Promise.all(
        txIds.map(id =>
          fetch(apiUrl(`/api/transactions/${id}/assign`), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ assignee: reviewer }),
          })
        )
      );
      toast.success(`Assigned ${txIds.length} item(s) to ${reviewer}`);
      fetchQueue();
    } catch {
      toast.error('Failed to assign review item');
    }
  };

  const uniqueAgents = useMemo(() => Array.from(new Set(items.map(i => i.agentId))), [items]);

  const filteredItems = useMemo(() => {
    const now = Date.now();
    const list = items.filter(tx => {
      if (statusFilter === 'UNASSIGNED' && tx.assignedTo) return false;
      if (statusFilter === 'MINE' && tx.assignedTo !== reviewer) return false;
      if (statusFilter === 'ESCALATED' && !tx.escalated) return false;
      if (agentFilter !== 'ALL' && tx.agentId !== agentFilter) return false;
      const risk = tx.riskScore ?? 0;
      if (riskFilter === 'ELEVATED' && risk < 50) return false;
      if (riskFilter === 'HIGH' && risk < 80) return false;
      const ageMins = tx.createdAt ? (now - new Date(tx.createdAt).getTime()) / 60000 : 0;
      if (ageFilter === '15M' && ageMins < 15) return false;
      if (ageFilter === '60M' && ageMins < 60) return false;
      return true;
    });

    if (sortBy === 'PRIORITY') {
      return [...list].sort((a, b) => {
        if (Boolean(b.escalated) !== Boolean(a.escalated)) return b.escalated ? 1 : -1;
        const rDiff = (b.riskScore ?? 0) - (a.riskScore ?? 0);
        if (rDiff !== 0) return rDiff;
        const aTime = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const bTime = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return aTime - bTime;
      });
    }
    return list;
  }, [items, statusFilter, agentFilter, riskFilter, ageFilter, sortBy, reviewer]);

  const toggleAll = () => {
    if (selectedIds.size === filteredItems.length) setSelectedIds(new Set());
    else setSelectedIds(new Set(filteredItems.map(i => i.id)));
  };

  const toggleOne = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleConfirm = async () => {
    if (!confirmAction || confirmAction.txs.length === 0 || !note.trim()) return;
    setSubmitting(true);
    try {
      let multiSigCount = 0;
      for (const tx of confirmAction.txs) {
        const res = await fetch(apiUrl(`/api/transactions/${tx.id}/review`), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: confirmAction.action, reviewer, note: note.trim() }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (data.multisig) multiSigCount++;
      }
      if (confirmAction.txs.length === 1 && multiSigCount === 1) {
        toast.success('First signature recorded (1/2)');
      } else if (confirmAction.action === 'ESCALATE') {
        toast.info(`${confirmAction.txs.length} payment(s) escalated`);
      } else {
        toast.success(
          confirmAction.action === 'APPROVE'
            ? `${confirmAction.txs.length} payment(s) approved`
            : `${confirmAction.txs.length} payment(s) rejected`
        );
      }
      setConfirmAction(null);
      fetchQueue();
    } catch (e: any) {
      toast.error(e?.message || 'Failed to submit review');
    } finally {
      setSubmitting(false);
    }
  };

  const selectedTxs = filteredItems.filter(i => selectedIds.has(i.id));
  const cellPad = dense ? 'py-1.5 px-3' : 'py-3 px-4';

  return (
    <div className="space-y-4">
      <PageHeader
        title="Review Queue (Triage)"
        description="Prioritized fraud triage queue — inspect risk factors, assign ownership, and record an audit note for every decision ($300+ requires 2 signatures)."
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            {selectedTxs.length > 0 && (
              <>
                <Button variant="secondary" size="sm" onClick={() => assignToMe(selectedTxs.map(t => t.id))}>
                  <UserPlus className="w-3.5 h-3.5" />
                  Assign to me ({selectedTxs.length})
                </Button>
                <button
                  onClick={() => openConfirm(selectedTxs, 'APPROVE')}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[8px] text-xs font-medium bg-[#10B981] hover:bg-[#059669] text-white transition-colors cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  Approve ({selectedTxs.length})
                </button>
                <button
                  onClick={() => openConfirm(selectedTxs, 'REJECT')}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[8px] text-xs font-medium border border-[#F43F5E]/40 text-[#E11D48] hover:bg-[#F43F5E]/10 bg-white transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  Reject ({selectedTxs.length})
                </button>
                <button
                  onClick={() => openConfirm(selectedTxs, 'ESCALATE')}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[8px] text-xs font-medium border border-amber-300 text-amber-800 bg-amber-50 hover:bg-amber-100 transition-colors cursor-pointer"
                >
                  <ArrowUpRight className="w-3.5 h-3.5" />
                  Escalate ({selectedTxs.length})
                </button>
              </>
            )}
            <Button variant="secondary" size="sm" onClick={() => setDense(d => !d)}>
              {dense ? 'Comfortable' : 'Compact'}
            </Button>
            <Button variant="secondary" size="sm" onClick={fetchQueue}>
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </Button>
          </div>
        }
      />

      {/* Triage KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="bg-white border border-slate-200 rounded-[10px] p-3">
          <div className="text-slate-500">Queue Depth</div>
          <div className="text-xl font-bold text-[#0F172A] font-mono-num mt-0.5">{items.length}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-[10px] p-3">
          <div className="text-slate-500">Escalated</div>
          <div className="text-xl font-bold text-amber-700 font-mono-num mt-0.5">
            {items.filter(i => i.escalated).length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-[10px] p-3">
          <div className="text-slate-500">Assigned to Me</div>
          <div className="text-xl font-bold text-[#4F46E5] font-mono-num mt-0.5">
            {items.filter(i => i.assignedTo === reviewer).length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-[10px] p-3">
          <div className="text-slate-500 flex items-center gap-1">
            <Clock className="w-3 h-3" /> Avg Time to Decision
          </div>
          <div className="text-xl font-bold text-[#0F172A] font-mono-num mt-0.5">
            {stats && stats.decidedCount > 0 ? `${stats.avgDecisionMins}m (${stats.decidedCount})` : '—'}
          </div>
        </div>
      </div>

      {/* Filters & Priority Sort Bar */}
      <Card className="p-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            aria-label="Filter triage status"
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value as any)}
            className="h-8 px-2.5 rounded-[8px] border border-slate-200 bg-white text-slate-700"
          >
            <option value="ALL">Status: All Pending</option>
            <option value="UNASSIGNED">Unassigned</option>
            <option value="MINE">Assigned to Me</option>
            <option value="ESCALATED">Escalated</option>
          </select>

          <select
            aria-label="Filter agent"
            value={agentFilter}
            onChange={e => setAgentFilter(e.target.value)}
            className="h-8 px-2.5 rounded-[8px] border border-slate-200 bg-white text-slate-700"
          >
            <option value="ALL">Agent: All</option>
            {uniqueAgents.map(a => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>

          <select
            aria-label="Filter risk"
            value={riskFilter}
            onChange={e => setRiskFilter(e.target.value as any)}
            className="h-8 px-2.5 rounded-[8px] border border-slate-200 bg-white text-slate-700"
          >
            <option value="ALL">Risk: All Scores</option>
            <option value="ELEVATED">Score &gt;= 50</option>
            <option value="HIGH">Score &gt;= 80</option>
          </select>

          <select
            aria-label="Filter age"
            value={ageFilter}
            onChange={e => setAgeFilter(e.target.value as any)}
            className="h-8 px-2.5 rounded-[8px] border border-slate-200 bg-white text-slate-700"
          >
            <option value="ALL">Age: Any</option>
            <option value="15M">Older than 15m</option>
            <option value="60M">Older than 1h</option>
          </select>

          <div className="ml-auto flex items-center gap-2">
            <span className="text-slate-500">Order:</span>
            <button
              onClick={() => setSortBy(s => (s === 'PRIORITY' ? 'NEWEST' : 'PRIORITY'))}
              className="h-8 px-2.5 rounded-[8px] border border-slate-200 bg-slate-50 hover:bg-slate-100 font-medium text-slate-700 cursor-pointer"
            >
              {sortBy === 'PRIORITY' ? 'Priority (Escalated · Risk · Age)' : 'Newest First'}
            </button>
          </div>
        </div>
      </Card>

      {error && <ErrorState message={error} onRetry={fetchQueue} />}

      <Card className="p-0 overflow-hidden">
        <div className="overflow-x-auto">
          <table className={`w-full text-left border-collapse ${dense ? 'text-xs' : 'text-sm'}`}>
            <thead>
              <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-xs font-medium text-[#6B7280]">
                <th className="py-2.5 px-4 w-10">
                  <input
                    type="checkbox"
                    aria-label="Select all"
                    checked={filteredItems.length > 0 && selectedIds.size === filteredItems.length}
                    onChange={toggleAll}
                    className="rounded border-[#E5E7EB] accent-[#4F46E5] cursor-pointer"
                  />
                </th>
                <th className="py-2.5 px-3">Age</th>
                <th className="py-2.5 px-3">Merchant</th>
                <th className="py-2.5 px-3">Agent</th>
                <th className="py-2.5 px-3 text-right">Amount</th>
                <th className="py-2.5 px-3">Risk Score</th>
                <th className="py-2.5 px-3">Owner / Sigs</th>
                <th className="py-2.5 px-4 text-right">Triage Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {loading ? (
                [1, 2, 3].map(i => (
                  <tr key={i}>
                    <td colSpan={8} className="py-3 px-4">
                      <Skeleton className="h-5 w-full" />
                    </td>
                  </tr>
                ))
              ) : filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={8}>
                    <EmptyState
                      title="No matching items in triage queue"
                      description="Clear active filters above or run a flagged scenario from Demo tools to populate new items."
                    />
                  </td>
                </tr>
              ) : (
                filteredItems.map(tx => {
                  const sigCount = tx.approvers?.length ?? 0;
                  const reqSigs = tx.requiredApprovers ?? (tx.amount >= 300 ? 2 : 1);
                  const score = tx.riskScore ?? 0;
                  return (
                    <tr
                      key={tx.id}
                      onClick={() => setSelectedTx(tx)}
                      className="hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <td className={cellPad} onClick={e => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          aria-label={`Select ${tx.merchant}`}
                          checked={selectedIds.has(tx.id)}
                          onChange={() => toggleOne(tx.id)}
                          className="rounded border-[#E5E7EB] accent-[#4F46E5] cursor-pointer"
                        />
                      </td>
                      <td className={`${cellPad} text-xs text-[#64748B] font-mono-num whitespace-nowrap`} title={formatDateTime(tx.createdAt)}>
                        <div className="flex items-center gap-1.5">
                          {tx.escalated && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-semibold">
                              <AlertTriangle className="w-2.5 h-2.5" /> ESC
                            </span>
                          )}
                          <span>{formatRelativeTime(tx.createdAt)}</span>
                        </div>
                      </td>
                      <td className={`${cellPad} font-medium text-[#0F172A]`} onClick={e => e.stopPropagation()}>
                        <Link to={`/merchants/${encodeURIComponent(tx.merchant)}`} className="hover:text-[#4F46E5] hover:underline">
                          {tx.merchant}
                        </Link>
                      </td>
                      <td className={cellPad} onClick={e => e.stopPropagation()}>
                        <Link to={`/agents/${tx.agentId}`} className="inline-flex items-center gap-2 hover:underline">
                          <AgentInitials agentId={tx.agentId} />
                          <span className="text-xs text-[#4F46E5] font-mono-num">{tx.agentId}</span>
                        </Link>
                      </td>
                      <td className={`${cellPad} text-right font-mono-num font-semibold text-[#0F172A]`}>
                        {formatCurrency(tx.amount)}
                      </td>
                      <td className={cellPad}>
                        <div className="inline-flex items-center gap-2">
                          <div className="w-14 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                            <div className="h-full bg-[#4F46E5] rounded-full" style={{ width: `${Math.min(100, score)}%` }} />
                          </div>
                          <span className="text-xs font-mono-num font-semibold text-slate-700">{score}</span>
                        </div>
                      </td>
                      <td className={`${cellPad} text-xs text-[#64748B]`}>
                        <div className="font-mono-num">{sigCount} of {reqSigs} sigs</div>
                        <div className="text-[11px] text-slate-500 truncate max-w-[120px]">
                          {tx.assignedTo ? `Owner: ${tx.assignedTo}` : 'Unassigned'}
                        </div>
                      </td>
                      <td className={`${cellPad} text-right`} onClick={e => e.stopPropagation()}>
                        <div className="inline-flex items-center gap-1.5">
                          {tx.assignedTo !== reviewer && (
                            <button
                              onClick={() => assignToMe([tx.id])}
                              title="Assign to me"
                              className="inline-flex items-center gap-1 h-7 px-2 rounded-[6px] text-xs font-medium border border-slate-200 text-slate-600 hover:bg-slate-100 bg-white cursor-pointer"
                            >
                              <UserPlus className="w-3 h-3" />
                              Assign to me
                            </button>
                          )}
                          <button
                            onClick={() => openConfirm([tx], 'APPROVE')}
                            className="inline-flex items-center gap-1 h-7 px-2.5 rounded-[6px] text-xs font-medium bg-[#10B981] hover:bg-[#059669] text-white transition-colors cursor-pointer"
                          >
                            <Check className="w-3 h-3" />
                            Approve
                          </button>
                          <button
                            onClick={() => openConfirm([tx], 'REJECT')}
                            className="inline-flex items-center gap-1 h-7 px-2.5 rounded-[6px] text-xs font-medium border border-[#F43F5E]/40 text-[#E11D48] hover:bg-[#F43F5E]/10 bg-white transition-colors cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                            Reject
                          </button>
                          <button
                            onClick={() => openConfirm([tx], 'ESCALATE')}
                            className="inline-flex items-center gap-1 h-7 px-2 rounded-[6px] text-xs font-medium border border-amber-300 text-amber-800 bg-amber-50 hover:bg-amber-100 transition-colors cursor-pointer"
                          >
                            Escalate
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Confirmation Dialog with Required Note */}
      {confirmAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/30" onClick={() => setConfirmAction(null)} />
          <div className="relative bg-white rounded-[12px] border border-[#E5E7EB] shadow-xl max-w-md w-full p-5 z-10 space-y-4">
            <h3 className="text-base font-semibold text-[#0F172A]">
              {confirmAction.action === 'APPROVE'
                ? `Approve ${confirmAction.txs.length > 1 ? `${confirmAction.txs.length} payments` : 'payment'}?`
                : confirmAction.action === 'REJECT'
                ? `Reject ${confirmAction.txs.length > 1 ? `${confirmAction.txs.length} payments` : 'payment'}?`
                : `Escalate ${confirmAction.txs.length > 1 ? `${confirmAction.txs.length} payments` : 'payment'}?`}
            </h3>
            {confirmAction.txs.length === 1 ? (
              <p className="text-sm text-[#64748B]">
                {confirmAction.txs[0].merchant} ·{' '}
                <span className="font-mono-num font-medium text-[#0F172A]">
                  {formatCurrency(confirmAction.txs[0].amount)}
                </span>{' '}
                ({confirmAction.txs[0].agentId})
              </p>
            ) : (
              <p className="text-sm text-[#64748B]">
                Total:{' '}
                <span className="font-mono-num font-medium text-[#0F172A]">
                  {formatCurrency(confirmAction.txs.reduce((s, t) => s + t.amount, 0))}
                </span>{' '}
                across {confirmAction.txs.length} flagged transactions.
              </p>
            )}
            <div>
              <label className="block text-xs font-medium text-[#64748B] mb-1">Reviewer name</label>
              <input
                value={reviewer}
                onChange={e => setReviewer(e.target.value)}
                className="w-full h-9 px-3 text-sm rounded-[8px] border border-[#E5E7EB]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#0F172A] mb-1">
                Decision note <span className="text-rose-600">*</span> (required for audit trail)
              </label>
              <textarea
                rows={2}
                required
                value={note}
                onChange={e => setNote(e.target.value)}
                placeholder="Explain why this payment is approved, rejected, or escalated…"
                className="w-full p-2.5 text-sm rounded-[8px] border border-[#E5E7EB]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setConfirmAction(null)}>
                Cancel
              </Button>
              <Button
                variant={confirmAction.action === 'REJECT' ? 'destructive' : 'primary'}
                size="sm"
                disabled={submitting || !note.trim()}
                onClick={handleConfirm}
              >
                {submitting
                  ? 'Submitting…'
                  : confirmAction.action === 'APPROVE'
                  ? 'Confirm Approve'
                  : confirmAction.action === 'REJECT'
                  ? 'Confirm Reject'
                  : 'Confirm Escalate'}
              </Button>
            </div>
          </div>
        </div>
      )}

      <TransactionDrawer transaction={selectedTx} onClose={() => setSelectedTx(null)} />
    </div>
  );
}
