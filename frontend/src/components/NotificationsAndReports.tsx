import { useState, useEffect, useCallback } from 'react';
import { Bell, CheckCheck, FileText, Plus } from 'lucide-react';
import { apiUrl } from '../lib/api';
import { useToast } from '../context/ToastContext';
import { Card, Button } from './ui/primitives';

export default function NotificationsAndReports() {
  const toast = useToast();
  const [notifications, setNotifications] = useState<any[]>([]);
  const [reports, setReports] = useState<any[]>([]);
  const [reportName, setReportName] = useState('Weekly Executive Compliance Report');
  const [cadence, setCadence] = useState<'DAILY' | 'WEEKLY'>('WEEKLY');

  const load = useCallback(async () => {
    try {
      const [nRes, rRes] = await Promise.all([
        fetch(apiUrl('/api/notifications')),
        fetch(apiUrl('/api/reports/scheduled')),
      ]);
      if (nRes.ok) { const d = await nRes.json(); setNotifications(d.notifications || []); }
      if (rRes.ok) { const d = await rRes.json(); setReports(d.reports || []); }
    } catch { /* ignore */ }
  }, []);

  useEffect(() => { load(); }, [load]);

  const markRead = async (id: string) => {
    await fetch(apiUrl(`/api/notifications/${id}/read`), { method: 'POST' });
    load();
  };

  const markAllRead = async () => {
    await fetch(apiUrl('/api/notifications/read-all'), { method: 'POST' });
    toast.success('All notifications marked read');
    load();
  };

  const addReport = async () => {
    const res = await fetch(apiUrl('/api/reports/scheduled'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: reportName, cadence }),
    });
    if (res.ok) {
      toast.success('Scheduled compliance report created');
      load();
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mt-5">
      {/* In-App Notification Center */}
      <Card className="p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-semibold text-sm text-[#0F172A]">
            <Bell className="w-4 h-4 text-[#4F46E5]" /> In-App Notification Center
          </div>
          <Button variant="secondary" size="sm" onClick={markAllRead}>
            <CheckCheck className="w-3.5 h-3.5" /> Mark all read
          </Button>
        </div>
        <div className="divide-y divide-slate-100 text-xs">
          {notifications.slice(0, 8).map(n => (
            <div key={n.id} className={`py-2.5 flex items-start justify-between gap-2 ${n.read ? 'opacity-65' : ''}`}>
              <div>
                <div className="font-semibold text-[#0F172A]">{n.title}</div>
                <div className="text-slate-500 mt-0.5">{n.message}</div>
              </div>
              {!n.read && (
                <button onClick={() => markRead(n.id)} className="text-[#4F46E5] hover:underline shrink-0 font-medium">
                  Mark read
                </button>
              )}
            </div>
          ))}
        </div>
      </Card>

      {/* Scheduled Compliance Reports */}
      <Card className="p-5 space-y-3">
        <div className="flex items-center gap-2 font-semibold text-sm text-[#0F172A]">
          <FileText className="w-4 h-4 text-[#4F46E5]" /> Scheduled Compliance Reports (PDF)
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            value={reportName}
            onChange={e => setReportName(e.target.value)}
            className="flex-1 min-w-[160px] h-8 px-2.5 text-xs rounded-[8px] border border-slate-200"
          />
          <select
            value={cadence}
            onChange={e => setCadence(e.target.value as any)}
            className="h-8 px-2 text-xs rounded-[8px] border border-slate-200 bg-white"
          >
            <option value="DAILY">Daily</option>
            <option value="WEEKLY">Weekly</option>
          </select>
          <Button variant="primary" size="sm" onClick={addReport}>
            <Plus className="w-3.5 h-3.5" /> Schedule
          </Button>
        </div>
        <div className="divide-y divide-slate-100 text-xs">
          {reports.map(r => (
            <div key={r.id} className="py-2.5 flex items-center justify-between gap-2">
              <div>
                <div className="font-semibold text-[#0F172A]">{r.name}</div>
                <div className="text-slate-500 font-mono text-[11px]">{r.cadence} · {r.format}</div>
              </div>
              <a
                href={apiUrl('/api/transactions/export')}
                target="_blank"
                rel="noreferrer"
                className="text-[#4F46E5] hover:underline font-medium"
              >
                Download CSV/Report
              </a>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
