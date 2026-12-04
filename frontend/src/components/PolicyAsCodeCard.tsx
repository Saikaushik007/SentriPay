import { useState } from 'react';
import { Download, Upload, Shield, CheckCircle2 } from 'lucide-react';
import { apiUrl } from '../lib/api';
import { useToast } from '../context/ToastContext';
import { Card, Button } from './ui/primitives';

export default function PolicyAsCodeCard({ onApplied }: { onApplied?: () => void }) {
  const toast = useToast();
  const [yamlText, setYamlText] = useState('');
  const [diff, setDiff] = useState<{ field: string; before: any; after: any }[]>([]);
  const [busy, setBusy] = useState(false);

  const applyTemplate = async (name: 'Conservative' | 'Balanced' | 'Permissive') => {
    setBusy(true);
    try {
      const res = await fetch(apiUrl(`/api/policies/templates/${name}/apply`), { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setDiff(data.diff || []);
      toast.success(`Applied ${name} template`, `${data.diff?.length || 0} field(s) updated`);
      onApplied?.();
    } catch (e: any) {
      toast.error('Failed to apply template', e?.message);
    } finally {
      setBusy(false);
    }
  };

  const exportPolicy = async (format: 'yaml' | 'json') => {
    const res = await fetch(apiUrl(`/api/policies/export?format=${format}`));
    const text = await res.text();
    setYamlText(text);
    toast.success(`Exported policy as ${format.toUpperCase()}`);
  };

  const importPolicy = async (dryRun: boolean) => {
    if (!yamlText.trim()) return;
    setBusy(true);
    try {
      const res = await fetch(apiUrl('/api/policies/import'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: yamlText, dryRun }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setDiff(data.diff || []);
      if (dryRun) {
        toast.info(`Previewed diff: ${data.diff?.length || 0} change(s)`);
      } else {
        toast.success('Policy imported & logged to audit chain');
        onApplied?.();
      }
    } catch (e: any) {
      toast.error('Import failed', e?.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="p-5 space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <Shield className="w-4 h-4 text-[#4F46E5]" />
          <h3 className="text-sm font-semibold text-[#0F172A]">Policy Templates &amp; Policy-as-Code (YAML / JSON)</h3>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {(['Conservative', 'Balanced', 'Permissive'] as const).map(tpl => (
            <Button key={tpl} variant="secondary" size="sm" disabled={busy} onClick={() => applyTemplate(tpl)}>
              Apply {tpl}
            </Button>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <Button variant="secondary" size="sm" onClick={() => exportPolicy('yaml')}>
          <Download className="w-3.5 h-3.5" /> Export YAML
        </Button>
        <Button variant="secondary" size="sm" onClick={() => exportPolicy('json')}>
          <Download className="w-3.5 h-3.5" /> Export JSON
        </Button>
        <Button variant="secondary" size="sm" disabled={busy || !yamlText.trim()} onClick={() => importPolicy(true)}>
          Preview Diff
        </Button>
        <Button variant="primary" size="sm" disabled={busy || !yamlText.trim()} onClick={() => importPolicy(false)}>
          <Upload className="w-3.5 h-3.5" /> Import &amp; Apply
        </Button>
      </div>

      <textarea
        rows={6}
        value={yamlText}
        onChange={e => setYamlText(e.target.value)}
        placeholder="Click Export YAML / JSON above or paste a SentriPay policy document to preview diff and restore…"
        className="w-full p-3 font-mono text-xs rounded-[8px] border border-slate-200 bg-slate-50"
      />

      {diff.length > 0 && (
        <div className="rounded-[8px] border border-indigo-200 bg-indigo-50/50 p-3 space-y-1.5 text-xs">
          <div className="font-semibold text-indigo-900 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5" /> Policy Diff ({diff.length} field changes)
          </div>
          {diff.map(d => (
            <div key={d.field} className="font-mono text-[11px] flex flex-wrap gap-2">
              <span className="font-semibold text-[#0F172A]">{d.field}:</span>
              <span className="text-rose-700 line-through">{JSON.stringify(d.before)}</span>
              <span>→</span>
              <span className="text-emerald-700">{JSON.stringify(d.after)}</span>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
