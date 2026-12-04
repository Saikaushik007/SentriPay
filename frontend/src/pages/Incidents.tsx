import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { ShieldAlert, Plus, Clock, MessageSquare, CheckCircle2, RefreshCw } from 'lucide-react';
import { apiUrl } from '../lib/api';
import { useToast } from '../context/ToastContext';
import { Card, Button, PageHeader, EmptyState } from '../components/ui/primitives';

interface Incident {
  id: string;
  title: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' | string;
  status: 'OPEN' | 'INVESTIGATING' | 'RESOLVED' | string;
  owner: string | null;
  agentId: string | null;
  transactionIds: string[];
  notes: { author: string; text: string; at: string }[];
  timeline: { event: string; at: string }[];
  sourceRule: string | null;
  createdAt: string;
}

const SEV_STYLE: Record<string, string> = {
  CRITICAL: 'bg-rose-100 text-rose-800 border-rose-200',
  HIGH: 'bg-amber-100 text-amber-800 border-amber-200',
  MEDIUM: 'bg-blue-50 text-blue-700 border-blue-200',
  LOW: 'bg-slate-100 text-slate-600 border-slate-200',
};

export default function Incidents() {
  const toast = useToast();
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [selected, setSelected] = useState<Incident | null>(null);
  const [noteText, setNoteText] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newSeverity, setNewSeverity] = useState('HIGH');
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(apiUrl('/api/incidents'));
      if (res.ok) {
        const d = await res.json();
        const list = d.incidents || [];
        setIncidents(list);
        if (selected) {
          const updated = list.find((i: Incident) => i.id === selected.id);
          if (updated) setSelected(updated);
        }
      }
    } catch { /* ignore */ }
  }, [selected?.id]);

  useEffect(() => { load(); }, [load]);

  const createIncident = async () => {
    if (!newTitle.trim()) return;
    setCreating(true);
    try {
      const res = await fetch(apiUrl('/api/incidents'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: newTitle.trim(), severity: newSeverity }),
      });
      if (res.ok) {
        setNewTitle('');
        toast.success('Incident opened');
        load();
      }
    } finally {
      setCreating(false);
    }
  };

  const updateStatus = async (id: string, status: string) => {
    const res = await fetch(apiUrl(`/api/incidents/${id}`), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      toast.success(`Incident marked ${status}`);
      load();
    }
  };

  const addNote = async () => {
    if (!selected || !noteText.trim()) return;
    const res = await fetch(apiUrl(`/api/incidents/${selected.id}/notes`), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: noteText.trim(), author: 'Compliance Officer' }),
    });
    if (res.ok) {
      setNoteText('');
      toast.success('Note added to timeline');
      load();
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Incidents"
        description="Grouped payment security incidents from policy blocks, playbook triggers, and anomalies — assign ownership, track timeline, and resolve."
        actions={
          <Button variant="secondary" size="sm" onClick={load}>
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </Button>
        }
      />

      {/* Quick Create Bar */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={newTitle}
            onChange={e => setNewTitle(e.target.value)}
            placeholder="Open new security incident (e.g., Agent burst spend anomaly)…"
            className="flex-1 min-w-[220px] h-9 px-3 text-sm rounded-[8px] border border-slate-200"
          />
          <select
            value={newSeverity}
            onChange={e => setNewSeverity(e.target.value)}
            className="h-9 px-2.5 text-xs rounded-[8px] border border-slate-200 bg-white"
          >
            <option value="CRITICAL">CRITICAL</option>
            <option value="HIGH">HIGH</option>
            <option value="MEDIUM">MEDIUM</option>
            <option value="LOW">LOW</option>
          </select>
          <Button variant="primary" size="sm" onClick={createIncident} disabled={creating || !newTitle.trim()}>
            <Plus className="w-3.5 h-3.5" /> Open Incident
          </Button>
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Incident List */}
        <div className="lg:col-span-2 space-y-3">
          {incidents.length === 0 ? (
            <Card className="p-8">
              <EmptyState title="No incidents open" description="Blocked payments and triggered playbooks automatically group here." />
            </Card>
          ) : (
            incidents.map(inc => (
              <Card
                key={inc.id}
                className={`p-4 cursor-pointer transition-all ${selected?.id === inc.id ? 'ring-2 ring-[#4F46E5]' : 'hover:border-slate-300'}`}
                onClick={() => setSelected(inc)}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${SEV_STYLE[inc.severity] || SEV_STYLE.MEDIUM}`}>
                        {inc.severity}
                      </span>
                      <span className="text-xs font-mono font-semibold text-slate-600">{inc.status}</span>
                      <span className="font-semibold text-sm text-[#0F172A]">{inc.title}</span>
                    </div>
                    <div className="text-xs text-slate-500 flex items-center gap-3 flex-wrap">
                      <span>Owner: {inc.owner || 'Unassigned'}</span>
                      {inc.agentId && (
                        <Link to={`/agents/${inc.agentId}`} onClick={e => e.stopPropagation()} className="text-[#4F46E5] hover:underline font-mono">
                          {inc.agentId}
                        </Link>
                      )}
                      <span>{inc.transactionIds?.length || 0} linked tx(s)</span>
                      <span className="flex items-center gap-1"><Clock className="w-3 h-3" /> {new Date(inc.createdAt).toLocaleString()}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0" onClick={e => e.stopPropagation()}>
                    {inc.status !== 'INVESTIGATING' && inc.status !== 'RESOLVED' && (
                      <Button variant="secondary" size="sm" onClick={() => updateStatus(inc.id, 'INVESTIGATING')}>
                        Investigate
                      </Button>
                    )}
                    {inc.status !== 'RESOLVED' && (
                      <Button variant="primary" size="sm" onClick={() => updateStatus(inc.id, 'RESOLVED')}>
                        <CheckCircle2 className="w-3.5 h-3.5" /> Resolve
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            ))
          )}
        </div>

        {/* Incident Timeline & Notes Panel */}
        <Card className="p-4 space-y-4 h-fit">
          {!selected ? (
            <div className="text-xs text-slate-500 py-8 text-center">
              <ShieldAlert className="w-6 h-6 text-slate-400 mx-auto mb-2" />
              Select an incident to inspect its timeline and add investigation notes.
            </div>
          ) : (
            <>
              <div>
                <div className="text-xs font-semibold text-[#4F46E5] uppercase">Incident Detail</div>
                <h3 className="font-bold text-sm text-[#0F172A] mt-0.5">{selected.title}</h3>
                {selected.sourceRule && (
                  <p className="text-xs text-slate-500 mt-1">Trigger: {selected.sourceRule}</p>
                )}
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-700">Timeline</div>
                <div className="space-y-2 border-l-2 border-slate-200 pl-3 text-xs">
                  {(selected.timeline || []).map((t, idx) => (
                    <div key={idx}>
                      <div className="text-[#0F172A]">{t.event}</div>
                      <div className="text-[11px] text-slate-400 font-mono">{new Date(t.at).toLocaleTimeString()}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-100">
                <div className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                  <MessageSquare className="w-3.5 h-3.5" /> Add Investigation Note
                </div>
                <textarea
                  rows={2}
                  value={noteText}
                  onChange={e => setNoteText(e.target.value)}
                  placeholder="Record findings or containment steps…"
                  className="w-full p-2 text-xs rounded-[8px] border border-slate-200"
                />
                <Button variant="primary" size="sm" onClick={addNote} disabled={!noteText.trim()}>
                  Save Note
                </Button>
              </div>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
