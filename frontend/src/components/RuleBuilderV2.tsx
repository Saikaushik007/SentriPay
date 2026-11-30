import { useState, useEffect } from 'react';
import {
  Plus, Play, RotateCcw, Download, Upload, Trash2, Edit3,
  XCircle, History, Save, Copy, ArrowRight
} from 'lucide-react';
import { apiUrl } from '../lib/api';
import { useToast } from '../context/ToastContext';

export interface SimpleCondition {
  field: string;
  comparator: string;
  value: any;
}

export interface ConditionGroup {
  operator: 'AND' | 'OR';
  conditions: (SimpleCondition | ConditionGroup)[];
}

export interface ProgrammableRule {
  id: string;
  name: string;
  description?: string;
  enabled: boolean;
  priority?: number;
  trigger: 'PAYMENT_INTENT' | 'X402_QUOTE' | 'SETTLEMENT';
  conditionGroup: ConditionGroup;
  action: 'BLOCK' | 'FLAG' | 'REQUIRE_APPROVAL' | 'NOTIFY';
  reason: string;
}

export default function RuleBuilderV2() {
  const [activeRuleset, setActiveRuleset] = useState<any>(null);
  const [versions, setVersions] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [rules, setRules] = useState<ProgrammableRule[]>([]);
  const [hasChanges, setHasChanges] = useState(false);

  // Modals & Panels
  const [editingRule, setEditingRule] = useState<ProgrammableRule | null>(null);
  const [historyResults, setHistoryResults] = useState<any | null>(null);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [testingHistory, setTestingHistory] = useState(false);
  const [showVersionModal, setShowVersionModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [importJsonText, setImportJsonText] = useState('');

  const toast = useToast();

  const loadData = async () => {
    try {
      setLoading(true);
      const [rulesRes, versRes, auditRes] = await Promise.all([
        fetch(apiUrl('/api/rules')).then(r => r.json()),
        fetch(apiUrl('/api/rules/versions')).then(r => r.json()),
        fetch(apiUrl('/api/rules/audit')).then(r => r.json()),
      ]);

      setActiveRuleset(rulesRes.active);
      setVersions(Array.isArray(versRes) ? versRes : []);
      setAuditLogs(Array.isArray(auditRes) ? auditRes : []);

      // If there is a draft, use draft rules; else use active rules
      const currentRules = (rulesRes.draft?.rules?.length ? rulesRes.draft.rules : rulesRes.active?.rules) || [];
      setRules(currentRules);
      setHasChanges(Boolean(rulesRes.draft?.rules?.length));
    } catch (err: any) {
      toast.error('Load Error', err.message || 'Failed to load rules');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleToggleRule = (id: string) => {
    setRules(prev => prev.map(r => r.id === id ? { ...r, enabled: !r.enabled } : r));
    setHasChanges(true);
  };

  const handleDeleteRule = (id: string) => {
    setRules(prev => prev.filter(r => r.id !== id));
    setHasChanges(true);
    toast.info('Rule Removed', 'Rule removed from working draft');
  };

  const handleDuplicateRule = (rule: ProgrammableRule) => {
    const newRule: ProgrammableRule = {
      ...rule,
      id: `rule-${Date.now()}`,
      name: `${rule.name} (Copy)`,
    };
    setRules(prev => [...prev, newRule]);
    setHasChanges(true);
    toast.info('Rule Duplicated', 'Rule duplicated into working draft');
  };

  const handleSaveRule = (saved: ProgrammableRule) => {
    if (editingRule && rules.some(r => r.id === saved.id)) {
      setRules(prev => prev.map(r => r.id === saved.id ? saved : r));
    } else {
      setRules(prev => [...prev, saved]);
    }
    setEditingRule(null);
    setHasChanges(true);
    toast.info('Draft Updated', 'Rule saved to draft ruleset');
  };

  const handleSaveDraft = async () => {
    try {
      await fetch(apiUrl('/api/rules/draft'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rules })
      });
      toast.success('Draft Saved', 'Draft ruleset saved successfully');
      setHasChanges(true);
    } catch (err: any) {
      toast.error('Save Draft Failed', err.message || 'Failed to save draft');
    }
  };

  const handlePublish = async () => {
    try {
      const res = await fetch(apiUrl('/api/rules/publish'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rules })
      });
      if (!res.ok) throw new Error('Publish failed');
      const published = await res.json();
      toast.success('Ruleset Published', `Published ruleset v${published.version} successfully!`);
      setHasChanges(false);
      loadData();
    } catch (err: any) {
      toast.error('Publish Failed', err.message || 'Failed to publish rules');
    }
  };

  const handleRollback = async (targetVersion: number) => {
    try {
      const res = await fetch(apiUrl('/api/rules/rollback'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: targetVersion })
      });
      if (!res.ok) throw new Error('Rollback failed');
      const rolledBack = await res.json();
      toast.success('Rollback Complete', `Rolled back to version ${targetVersion} (now v${rolledBack.version})`);
      setShowVersionModal(false);
      loadData();
    } catch (err: any) {
      toast.error('Rollback Error', err.message || 'Rollback failed');
    }
  };

  const handleTestHistory = async (customRules?: ProgrammableRule[]) => {
    try {
      setTestingHistory(true);
      setShowHistoryModal(true);
      const res = await fetch(apiUrl('/api/rules/test-history'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rules: customRules || rules,
          days: 7
        })
      });
      if (!res.ok) throw new Error('Historical dry run failed');
      const data = await res.json();
      setHistoryResults(data);
    } catch (err: any) {
      toast.error('Dry Run Failed', err.message || 'Test on history failed');
    } finally {
      setTestingHistory(false);
    }
  };

  const handleExportJson = () => {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(rules, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute('download', `sentripay-rules-v${activeRuleset?.version || 1}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    toast.info('Rules Exported', 'Downloaded ruleset JSON file');
  };

  const handleImportJson = async () => {
    try {
      const parsed = JSON.parse(importJsonText);
      const importedRules = Array.isArray(parsed) ? parsed : parsed.rules;
      if (!Array.isArray(importedRules)) {
        throw new Error('Invalid JSON: expected array of rules or object with rules array');
      }
      setRules(importedRules);
      setHasChanges(true);
      setShowImportModal(false);
      setImportJsonText('');
      toast.success('Import Successful', `Imported ${importedRules.length} rules into draft`);
    } catch (err: any) {
      toast.error('Import Failed', err.message || 'Failed to import JSON');
    }
  };

  if (loading) {
    return (
      <div className="p-8 text-center text-sm text-[#64748B]">
        Loading Programmable Rule Engine...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Banner / Actions Bar */}
      <div className="bg-white border border-[#E5E7EB] rounded-[12px] p-5 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h2 className="text-[17px] font-semibold text-[#0F172A]">
              Programmable Rule Engine (v2)
            </h2>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#10B981]/10 text-[#059669]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] animate-pulse" />
              v{activeRuleset?.version || 1} Active
            </span>
            {hasChanges && (
              <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#F59E0B]/10 text-[#D97706]">
                Unpublished Draft
              </span>
            )}
          </div>
          <p className="text-xs text-[#64748B] mt-1">
            Deterministic logic trees evaluated against every payment intent before execution.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => handleTestHistory()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] text-xs font-medium text-[#4F46E5] bg-[#4F46E5]/10 hover:bg-[#4F46E5]/20 border border-[#4F46E5]/20"
          >
            <Play className="w-3.5 h-3.5" />
            Test on History (7d)
          </button>
          <button
            onClick={() => setShowVersionModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] text-xs font-medium text-[#0F172A] bg-white border border-[#E5E7EB] hover:bg-[#F8FAFC]"
          >
            <History className="w-3.5 h-3.5 text-[#64748B]" />
            Versions & Audit
          </button>
          <button
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[8px] text-xs font-medium text-[#64748B] bg-white border border-[#E5E7EB] hover:bg-[#F8FAFC]"
            title="Export Rules as JSON"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setShowImportModal(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[8px] text-xs font-medium text-[#64748B] bg-white border border-[#E5E7EB] hover:bg-[#F8FAFC]"
            title="Import Rules JSON"
          >
            <Upload className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setEditingRule({
              id: `rule-${Date.now()}`,
              name: '',
              description: '',
              enabled: true,
              priority: 80,
              trigger: 'PAYMENT_INTENT',
              conditionGroup: {
                operator: 'AND',
                conditions: [
                  { field: 'amount', comparator: '>', value: 1000 }
                ]
              },
              action: 'BLOCK',
              reason: ''
            })}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] text-xs font-medium text-white bg-gradient-to-r from-[#4F46E5] to-[#7C3AED] hover:opacity-95 shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            New Rule
          </button>
          {hasChanges && (
            <>
              <button
                onClick={handleSaveDraft}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] text-xs font-medium text-[#4F46E5] bg-white border border-[#4F46E5]/30 hover:bg-[#EEF2FF]"
              >
                Save Draft
              </button>
              <button
                onClick={handlePublish}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] text-xs font-medium text-white bg-[#059669] hover:bg-[#047857] shadow-sm animate-pulse"
              >
                <Save className="w-3.5 h-3.5" />
                Publish v{(activeRuleset?.version || 1) + 1}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Rules List Card */}
      <div className="bg-white border border-[#E5E7EB] rounded-[12px] shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E5E7EB] flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-[#0F172A]">Active Rules ({rules.length})</h3>
            <p className="text-xs text-[#64748B]">Evaluated sequentially by priority order</p>
          </div>
          <span className="text-xs font-mono text-[#64748B]">
            {rules.filter(r => r.enabled).length} Enabled
          </span>
        </div>

        <div className="divide-y divide-[#E5E7EB]">
          {rules.map((rule) => {
            const actionColors = {
              BLOCK: 'bg-[#F43F5E]/10 text-[#E11D48] border-[#FECDD3]',
              REQUIRE_APPROVAL: 'bg-[#7C3AED]/10 text-[#7C3AED] border-[#DDD6FE]',
              FLAG: 'bg-[#F59E0B]/10 text-[#D97706] border-[#FDE68A]',
              NOTIFY: 'bg-[#0284C7]/10 text-[#0284C7] border-[#BAE6FD]',
            };

            return (
              <div
                key={rule.id}
                className={`p-4 transition-colors ${!rule.enabled ? 'opacity-60 bg-[#F8FAFC]' : 'hover:bg-[#F8FAFC]'}`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1.5 flex-1">
                    <div className="flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={rule.enabled}
                        onChange={() => handleToggleRule(rule.id)}
                        className="w-4 h-4 rounded border-gray-300 text-[#4F46E5] focus:ring-[#4F46E5]"
                      />
                      <span className="font-semibold text-sm text-[#0F172A]">{rule.name}</span>
                      <span className={`px-2 py-0.5 rounded text-[11px] font-mono font-bold uppercase border ${actionColors[rule.action] || 'bg-gray-100 text-gray-700'}`}>
                        {rule.action}
                      </span>
                      <span className="text-[11px] font-mono text-[#64748B]">
                        Priority: {rule.priority ?? 50}
                      </span>
                    </div>

                    {rule.description && (
                      <p className="text-xs text-[#64748B] pl-6.5">{rule.description}</p>
                    )}

                    {/* Condition Summary Chip */}
                    <div className="pl-6.5 flex flex-wrap items-center gap-2 pt-1 text-xs font-mono text-[#475569]">
                      <span className="text-[11px] text-[#94A3B8] uppercase tracking-wider font-sans font-bold">When:</span>
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#F1F5F9] border border-[#E2E8F0]">
                        <span className="font-bold text-[#4F46E5]">{rule.conditionGroup.operator}</span>
                        <span>
                          {rule.conditionGroup.conditions.map((c: any) => {
                            if ('operator' in c) return `[Group (${c.operator})]`;
                            return `${c.field} ${c.comparator} ${JSON.stringify(c.value)}`;
                          }).join(` ${rule.conditionGroup.operator} `)}
                        </span>
                      </div>
                      <ArrowRight className="w-3 h-3 text-[#94A3B8]" />
                      <span className="text-xs text-[#64748B] italic">"{rule.reason}"</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={() => handleTestHistory([rule])}
                      className="p-1.5 text-[#64748B] hover:text-[#4F46E5] hover:bg-[#EEF2FF] rounded"
                      title="Test only this rule on past 7 days"
                    >
                      <Play className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleDuplicateRule(rule)}
                      className="p-1.5 text-[#64748B] hover:text-[#0F172A] hover:bg-gray-100 rounded"
                      title="Duplicate rule"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => setEditingRule(rule)}
                      className="p-1.5 text-[#64748B] hover:text-[#0F172A] hover:bg-gray-100 rounded"
                      title="Edit rule"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleDeleteRule(rule.id)}
                      className="p-1.5 text-[#64748B] hover:text-[#F43F5E] hover:bg-rose-50 rounded"
                      title="Delete rule"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Rule Edit / Create Modal */}
      {editingRule && (
        <RuleEditorModal
          rule={editingRule}
          onSave={handleSaveRule}
          onClose={() => setEditingRule(null)}
        />
      )}

      {/* Test on History Modal */}
      {showHistoryModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="bg-white border border-[#E5E7EB] rounded-[14px] max-w-3xl w-full max-h-[85vh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95">
            <div className="px-6 py-4 border-b border-[#E5E7EB] flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-[#0F172A] flex items-center gap-2">
                  <Play className="w-4 h-4 text-[#4F46E5]" />
                  Replay Rules on Past 7 Days of Transactions
                </h3>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Dry-run backtesting against historical database records without modifying live data.
                </p>
              </div>
              <button
                onClick={() => setShowHistoryModal(false)}
                className="text-[#64748B] hover:text-[#0F172A] p-1.5 rounded-lg hover:bg-gray-100"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-6">
              {testingHistory ? (
                <div className="p-12 text-center space-y-3">
                  <div className="w-8 h-8 border-2 border-[#4F46E5] border-t-transparent rounded-full animate-spin mx-auto" />
                  <p className="text-sm font-medium text-[#0F172A]">Replaying historical transactions through rule engine...</p>
                </div>
              ) : historyResults ? (
                <>
                  {/* Stat Cards */}
                  <div className="grid grid-cols-4 gap-3">
                    <div className="p-3.5 rounded-[10px] bg-[#F8FAFC] border border-[#E5E7EB]">
                      <div className="text-[11px] text-[#64748B] uppercase font-bold">Total Replayed</div>
                      <div className="text-2xl font-bold text-[#0F172A] font-mono-num mt-1">
                        {historyResults.total}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-[10px] bg-[#F0FDF4] border border-[#BBF7D0]">
                      <div className="text-[11px] text-[#059669] uppercase font-bold">Approved</div>
                      <div className="text-2xl font-bold text-[#059669] font-mono-num mt-1">
                        {historyResults.approved}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-[10px] bg-[#FFFBEB] border border-[#FDE68A]">
                      <div className="text-[11px] text-[#D97706] uppercase font-bold">Flagged</div>
                      <div className="text-2xl font-bold text-[#D97706] font-mono-num mt-1">
                        {historyResults.flagged}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-[10px] bg-[#FFF1F2] border border-[#FECDD3]">
                      <div className="text-[11px] text-[#E11D48] uppercase font-bold">Blocked</div>
                      <div className="text-2xl font-bold text-[#E11D48] font-mono-num mt-1">
                        {historyResults.blocked}
                      </div>
                    </div>
                  </div>

                  {/* Affected Transactions List */}
                  <div>
                    <h4 className="text-xs font-bold text-[#0F172A] uppercase tracking-wide mb-3">
                      Triggered / Blocked Payments Sample ({historyResults.affected?.length || 0})
                    </h4>
                    {historyResults.affected && historyResults.affected.length > 0 ? (
                      <div className="border border-[#E5E7EB] rounded-[8px] overflow-hidden">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-[#F8FAFC] border-b border-[#E5E7EB] text-[#64748B]">
                            <tr>
                              <th className="py-2.5 px-3">Merchant</th>
                              <th className="py-2.5 px-3">Agent</th>
                              <th className="py-2.5 px-3">Amount</th>
                              <th className="py-2.5 px-3">Outcome</th>
                              <th className="py-2.5 px-3">Triggered Reason</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#E5E7EB]">
                            {historyResults.affected.map((item: any) => (
                              <tr key={item.id} className="hover:bg-[#F8FAFC]">
                                <td className="py-2.5 px-3 font-medium text-[#0F172A]">{item.merchant}</td>
                                <td className="py-2.5 px-3 font-mono text-[#64748B]">{item.agentId}</td>
                                <td className="py-2.5 px-3 font-mono font-semibold">${item.amount?.toFixed(2)}</td>
                                <td className="py-2.5 px-3">
                                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                    item.status === 'BLOCKED' ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-700'
                                  }`}>
                                    {item.status}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 text-[#64748B] max-w-xs truncate" title={item.reason}>
                                  {item.reason}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className="p-6 text-center text-xs text-[#059669] bg-emerald-50 rounded-lg border border-emerald-200">
                        All historical transactions would pass cleanly under this ruleset.
                      </div>
                    )}
                  </div>
                </>
              ) : null}
            </div>

            <div className="px-6 py-3 border-t border-[#E5E7EB] bg-[#F8FAFC] flex justify-end">
              <button
                onClick={() => setShowHistoryModal(false)}
                className="px-4 py-2 rounded-[8px] text-xs font-medium text-[#0F172A] bg-white border border-[#E5E7EB] hover:bg-gray-50"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Version History & Rollback Modal */}
      {showVersionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="bg-white border border-[#E5E7EB] rounded-[14px] max-w-2xl w-full max-h-[85vh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95">
            <div className="px-6 py-4 border-b border-[#E5E7EB] flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-[#0F172A] flex items-center gap-2">
                  <History className="w-4 h-4 text-[#4F46E5]" />
                  Version History & Audit Trail
                </h3>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Rollback to previous immutable snapshots or review policy change audit trail.
                </p>
              </div>
              <button
                onClick={() => setShowVersionModal(false)}
                className="text-[#64748B] hover:text-[#0F172A] p-1.5 rounded-lg hover:bg-gray-100"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-6">
              <div>
                <h4 className="text-xs font-bold text-[#0F172A] uppercase tracking-wide mb-3">Published Versions</h4>
                <div className="space-y-2.5">
                  {versions.map(v => (
                    <div
                      key={v.id}
                      className="p-3.5 rounded-[10px] border border-[#E5E7EB] bg-white hover:border-[#CBD5E1] transition-colors flex items-center justify-between gap-4"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm text-[#0F172A]">Version {v.version}</span>
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            v.status === 'ACTIVE'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-gray-100 text-gray-600'
                          }`}>
                            {v.status}
                          </span>
                          <span className="text-xs text-[#64748B] font-mono">
                            {Array.isArray(v.rules) ? v.rules.length : 0} rules
                          </span>
                        </div>
                        <p className="text-xs text-[#64748B] mt-1">
                          {v.name} • {new Date(v.publishedAt || v.createdAt).toLocaleString()} by {v.publishedBy || 'admin'}
                        </p>
                      </div>

                      {v.status !== 'ACTIVE' && (
                        <button
                          onClick={() => handleRollback(v.version)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] text-xs font-medium text-[#4F46E5] bg-[#EEF2FF] hover:bg-[#E0E7FF] border border-[#C7D2FE]"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Rollback
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Audit Log Entries */}
              <div>
                <h4 className="text-xs font-bold text-[#0F172A] uppercase tracking-wide mb-3">Audit Trail Log</h4>
                <div className="space-y-2 border border-[#E5E7EB] rounded-[8px] p-3 bg-[#F8FAFC]">
                  {auditLogs.slice(0, 10).map(log => (
                    <div key={log.id} className="text-xs flex items-center justify-between py-1 border-b border-gray-100 last:border-none">
                      <div>
                        <span className="font-mono font-bold text-[#4F46E5] uppercase">{log.action}</span>
                        <span className="text-[#64748B] ml-2">{log.detail}</span>
                      </div>
                      <span className="text-[11px] text-[#94A3B8] font-mono">
                        {new Date(log.createdAt).toLocaleTimeString()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="px-6 py-3 border-t border-[#E5E7EB] bg-[#F8FAFC] flex justify-end">
              <button
                onClick={() => setShowVersionModal(false)}
                className="px-4 py-2 rounded-[8px] text-xs font-medium text-[#0F172A] bg-white border border-[#E5E7EB] hover:bg-gray-50"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Import JSON Modal */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="bg-white border border-[#E5E7EB] rounded-[14px] max-w-lg w-full flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95">
            <div className="px-6 py-4 border-b border-[#E5E7EB] flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#0F172A]">Import Ruleset JSON</h3>
              <button onClick={() => setShowImportModal(false)}>
                <XCircle className="w-5 h-5 text-gray-400" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-xs text-[#64748B]">
                Paste the exported ruleset JSON string below to import it into your working draft:
              </p>
              <textarea
                value={importJsonText}
                onChange={e => setImportJsonText(e.target.value)}
                placeholder='[ { "id": "...", "name": "...", "conditionGroup": { ... } } ]'
                rows={10}
                className="w-full p-3 font-mono text-xs border border-[#E5E7EB] rounded-lg outline-none focus:border-[#4F46E5]"
              />
            </div>
            <div className="px-6 py-3 border-t border-[#E5E7EB] bg-[#F8FAFC] flex justify-end gap-2">
              <button
                onClick={() => setShowImportModal(false)}
                className="px-4 py-2 text-xs font-medium text-[#64748B]"
              >
                Cancel
              </button>
              <button
                onClick={handleImportJson}
                className="px-4 py-2 text-xs font-medium text-white bg-[#4F46E5] rounded-lg"
              >
                Import Rules
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Rule Editor Modal Component ───────────────────────────────────────────────
function RuleEditorModal({
  rule,
  onSave,
  onClose
}: {
  rule: ProgrammableRule;
  onSave: (rule: ProgrammableRule) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(rule.name);
  const [description, setDescription] = useState(rule.description || '');
  const [priority, setPriority] = useState(rule.priority ?? 80);
  const [action, setAction] = useState(rule.action);
  const [reason, setReason] = useState(rule.reason);
  const [conditionGroup, setConditionGroup] = useState<ConditionGroup>(rule.conditionGroup);

  const handleAddCondition = () => {
    setConditionGroup(prev => ({
      ...prev,
      conditions: [
        ...prev.conditions,
        { field: 'amount', comparator: '>', value: 1000 }
      ]
    }));
  };

  const handleUpdateCondition = (index: number, updated: SimpleCondition) => {
    setConditionGroup(prev => {
      const next = [...prev.conditions];
      next[index] = updated;
      return { ...prev, conditions: next };
    });
  };

  const handleRemoveCondition = (index: number) => {
    setConditionGroup(prev => ({
      ...prev,
      conditions: prev.conditions.filter((_, i) => i !== index)
    }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return alert('Rule name is required');
    if (!reason.trim()) return alert('Enforcement reason is required');

    onSave({
      ...rule,
      name: name.trim(),
      description: description.trim(),
      priority: Number(priority),
      action,
      reason: reason.trim(),
      conditionGroup
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white border border-[#E5E7EB] rounded-[14px] max-w-2xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95">
        <form onSubmit={handleSubmit} className="flex flex-col h-full overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E5E7EB] flex items-center justify-between">
            <h3 className="text-base font-semibold text-[#0F172A]">
              {rule.name ? 'Edit Programmable Rule' : 'Create New Programmable Rule'}
            </h3>
            <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-600">
              <XCircle className="w-5 h-5" />
            </button>
          </div>

          <div className="p-6 overflow-y-auto space-y-5 flex-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-[#0F172A] uppercase mb-1">Rule Name</label>
                <input
                  type="text"
                  value={name}
                  onChange={e => setName(e.target.value)}
                  placeholder="e.g. Runaway Loop Interceptor"
                  required
                  className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg outline-none focus:border-[#4F46E5]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0F172A] uppercase mb-1">Enforcement Action</label>
                <select
                  value={action}
                  onChange={e => setAction(e.target.value as any)}
                  className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg outline-none focus:border-[#4F46E5] bg-white"
                >
                  <option value="BLOCK">BLOCK (Hard Intercept)</option>
                  <option value="REQUIRE_APPROVAL">REQUIRE_APPROVAL (Dual Signature Queue)</option>
                  <option value="FLAG">FLAG (Compliance Review Queue)</option>
                  <option value="NOTIFY">NOTIFY (Log & Webhook Alert Only)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-[#0F172A] uppercase mb-1">Description (Optional)</label>
                <input
                  type="text"
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  placeholder="Brief summary of policy intent"
                  className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg outline-none focus:border-[#4F46E5]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#0F172A] uppercase mb-1">Evaluation Priority</label>
                <input
                  type="number"
                  value={priority}
                  onChange={e => setPriority(Number(e.target.value))}
                  placeholder="80"
                  className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg outline-none focus:border-[#4F46E5] font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#0F172A] uppercase mb-1">
                Plain-English Decision Reason (Shown in Drawer)
              </label>
              <input
                type="text"
                value={reason}
                onChange={e => setReason(e.target.value)}
                placeholder="e.g. Transaction amount exceeds single transaction cap of $2,500.00"
                required
                className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg outline-none focus:border-[#4F46E5]"
              />
            </div>

            {/* Condition Groups Builder */}
            <div className="border border-[#E5E7EB] rounded-xl p-4 bg-[#F8FAFC] space-y-4">
              <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-3">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-[#0F172A] uppercase">Condition Logic:</span>
                  <div className="inline-flex rounded-lg border border-[#E5E7EB] bg-white p-0.5 text-xs font-bold">
                    <button
                      type="button"
                      onClick={() => setConditionGroup(prev => ({ ...prev, operator: 'AND' }))}
                      className={`px-3 py-1 rounded-md ${conditionGroup.operator === 'AND' ? 'bg-[#4F46E5] text-white' : 'text-[#64748B]'}`}
                    >
                      AND (All match)
                    </button>
                    <button
                      type="button"
                      onClick={() => setConditionGroup(prev => ({ ...prev, operator: 'OR' }))}
                      className={`px-3 py-1 rounded-md ${conditionGroup.operator === 'OR' ? 'bg-[#4F46E5] text-white' : 'text-[#64748B]'}`}
                    >
                      OR (Any match)
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleAddCondition}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#4F46E5] hover:underline"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Condition
                </button>
              </div>

              <div className="space-y-3">
                {conditionGroup.conditions.map((cond: any, idx) => (
                  <div key={idx} className="flex items-center gap-2 bg-white p-2.5 rounded-lg border border-[#E5E7EB]">
                    {/* Field */}
                    <select
                      value={cond.field}
                      onChange={e => handleUpdateCondition(idx, { ...cond, field: e.target.value })}
                      className="px-2.5 py-1.5 text-xs font-medium border border-[#E5E7EB] rounded bg-white outline-none"
                    >
                      <option value="amount">Amount ($ USD)</option>
                      <option value="merchant">Merchant Name</option>
                      <option value="category">Merchant Category</option>
                      <option value="agentId">Agent ID</option>
                      <option value="velocity">Velocity (tx/sec)</option>
                      <option value="domain">Merchant Domain</option>
                      <option value="timeOfDay">Time of Day (UTC)</option>
                    </select>

                    {/* Comparator */}
                    <select
                      value={cond.comparator}
                      onChange={e => handleUpdateCondition(idx, { ...cond, comparator: e.target.value })}
                      className="px-2.5 py-1.5 text-xs font-medium border border-[#E5E7EB] rounded bg-white outline-none"
                    >
                      <option value=">">&gt; (Greater than)</option>
                      <option value=">=">&gt;= (Greater or equal)</option>
                      <option value="<">&lt; (Less than)</option>
                      <option value="<=">&lt;= (Less or equal)</option>
                      <option value="equals">equals</option>
                      <option value="not_equals">not equals</option>
                      <option value="contains">contains</option>
                      <option value="ends_with">ends with (e.g. .onion)</option>
                      <option value="starts_with">starts with</option>
                      <option value="between">between (e.g. 01:00-05:00)</option>
                      <option value="outside">outside</option>
                    </select>

                    {/* Value */}
                    <input
                      type={cond.field === 'amount' || cond.field === 'velocity' ? 'number' : 'text'}
                      value={cond.value}
                      onChange={e => handleUpdateCondition(idx, { ...cond, value: e.target.value })}
                      placeholder="Value"
                      className="flex-1 px-2.5 py-1.5 text-xs border border-[#E5E7EB] rounded outline-none font-mono"
                    />

                    <button
                      type="button"
                      onClick={() => handleRemoveCondition(idx)}
                      className="p-1.5 text-gray-400 hover:text-rose-600 rounded"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="px-6 py-3 border-t border-[#E5E7EB] bg-[#F8FAFC] flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-[8px] text-xs font-medium text-[#64748B] hover:text-[#0F172A]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-[8px] text-xs font-medium text-white bg-[#4F46E5] hover:bg-[#4338CA] shadow-sm"
            >
              Save Rule to Draft
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
