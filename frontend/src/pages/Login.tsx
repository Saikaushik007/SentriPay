import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock, ShieldCheck } from 'lucide-react';
import { apiUrl } from '../lib/api';
import { useToast } from '../context/ToastContext';
import { Card, Button } from '../components/ui/primitives';

export default function Login() {
  const navigate = useNavigate();
  const toast = useToast();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [orgName, setOrgName] = useState('SentriPay Security');
  const [role, setRole] = useState('Owner');
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/signup';
      const body = mode === 'login' ? { email, password } : { email, password, name, orgName, role };
      const res = await fetch(apiUrl(endpoint), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      localStorage.setItem('sentripay_session_token', data.token);
      localStorage.setItem('sentripay_user', JSON.stringify(data.user));
      toast.success(mode === 'login' ? 'Signed in' : 'Workspace created', `${data.user.email} (${data.user.role})`);
      navigate('/dashboard');
    } catch (err: any) {
      toast.error('Authentication failed', err?.message || 'Check credentials');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto py-8">
      <Card className="p-6 space-y-5">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-[10px] bg-[#4F46E5]/10 border border-[#4F46E5]/20">
            <ShieldCheck className="w-5 h-5 text-[#4F46E5]" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-[#0F172A]">
              {mode === 'login' ? 'Sign in to SentriPay' : 'Create Organization Workspace'}
            </h1>
            <p className="text-xs text-slate-500">Scrypt-hashed credentials &amp; role-based access control</p>
          </div>
        </div>

        <form onSubmit={submit} className="space-y-3 text-sm">
          {mode === 'signup' && (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Full Name</label>
                <input value={name} onChange={e => setName(e.target.value)} required className="w-full h-9 px-3 rounded-[8px] border border-slate-200" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Organization</label>
                <input value={orgName} onChange={e => setOrgName(e.target.value)} required className="w-full h-9 px-3 rounded-[8px] border border-slate-200" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Role</label>
                <select value={role} onChange={e => setRole(e.target.value)} className="w-full h-9 px-3 rounded-[8px] border border-slate-200 bg-white">
                  <option value="Owner">Owner</option>
                  <option value="Admin">Admin</option>
                  <option value="Reviewer">Reviewer</option>
                  <option value="Viewer">Viewer</option>
                </select>
              </div>
            </>
          )}
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Email</label>
            <input type="email" value={email} onChange={e => setEmail(e.target.value)} required className="w-full h-9 px-3 rounded-[8px] border border-slate-200" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Password (min 8 chars)</label>
            <input type="password" minLength={8} value={password} onChange={e => setPassword(e.target.value)} required className="w-full h-9 px-3 rounded-[8px] border border-slate-200" />
          </div>
          <Button type="submit" variant="primary" className="w-full justify-center" disabled={loading}>
            <Lock className="w-3.5 h-3.5" /> {loading ? 'Submitting…' : mode === 'login' ? 'Sign In' : 'Create Account'}
          </Button>
        </form>

        <div className="text-center text-xs text-slate-500 pt-2 border-t border-slate-100">
          {mode === 'login' ? (
            <button onClick={() => setMode('signup')} className="text-[#4F46E5] hover:underline font-medium">
              Need a workspace? Sign up →
            </button>
          ) : (
            <button onClick={() => setMode('login')} className="text-[#4F46E5] hover:underline font-medium">
              Already have an account? Sign in →
            </button>
          )}
        </div>
      </Card>
    </div>
  );
}
