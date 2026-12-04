import { useState, useEffect } from 'react';
import { BookOpen, Play, Copy, Check, Code2 } from 'lucide-react';
import { apiUrl } from '../lib/api';
import { Card, Button, PageHeader } from '../components/ui/primitives';

const TS_SDK_SNIPPET = `import { createSentriPayClient } from 'sentripay-sdk';

const client = createSentriPayClient({
  gatewayUrl: 'http://localhost:3001',
  agentId: 'agent-alpha-001',
  apiKey: process.env.SENTRIPAY_API_KEY,
});

// Intercepts HTTP 402, checks SentriPay policy, and retries with X-Payment-Proof only if APPROVED
const res = await client.guardedFetch('https://api.openai.com/v1/chat/completions', {
  idempotencyKey: 'task-42-step-1',
  waitForReview: true,
});`;

const PY_SDK_SNIPPET = `from sentripay_sdk import guarded_fetch

status, body = guarded_fetch(
    "https://api.openai.com/v1/chat/completions",
    gateway_url="http://localhost:3001",
    agent_id="agent-alpha-001",
    idempotency_key="task-42-step-1",
    wait_for_review=True,
)`;

export default function Docs() {
  const [spec, setSpec] = useState<any>(null);
  const [sdkLang, setSdkLang] = useState<'ts' | 'py'>('ts');
  const [copied, setCopied] = useState(false);
  const [endpoint, setEndpoint] = useState('/api/metrics');
  const [responseText, setResponseText] = useState<string>('');
  const [running, setRunning] = useState(false);

  useEffect(() => {
    fetch(apiUrl('/api/openapi.json')).then(r => r.json()).then(setSpec).catch(() => {});
  }, []);

  const copySnippet = () => {
    navigator.clipboard.writeText(sdkLang === 'ts' ? TS_SDK_SNIPPET : PY_SDK_SNIPPET);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const runPlayground = async () => {
    setRunning(true);
    try {
      const isPost = endpoint === '/api/simulate';
      const res = await fetch(apiUrl(endpoint), {
        method: isPost ? 'POST' : 'GET',
        headers: isPost ? { 'Content-Type': 'application/json' } : undefined,
        body: isPost ? JSON.stringify({ amount: 45, merchant: 'AWS Compute', agentId: 'agent-alpha-001' }) : undefined,
      });
      const text = await res.text();
      setResponseText(`HTTP ${res.status}\n${text}`);
    } catch (e: any) {
      setResponseText(String(e));
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <PageHeader
        title="API Reference & Agent SDK"
        description="Live OpenAPI 3.0 specification, interactive try-it playground, and copyable sentripay-sdk guardedFetch examples. Note: Base Sepolia settlement adapter is implemented but not tested on a live testnet."
      />

      {/* Agent SDK Guide */}
      <Card className="p-5 space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2 font-semibold text-sm text-[#0F172A]">
            <Code2 className="w-4 h-4 text-[#4F46E5]" /> sentripay-sdk — guardedFetch()
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setSdkLang('ts')}
              className={`px-2.5 py-1 rounded text-xs font-medium ${sdkLang === 'ts' ? 'bg-[#4F46E5] text-white' : 'bg-slate-100 text-slate-600'}`}
            >
              TypeScript
            </button>
            <button
              onClick={() => setSdkLang('py')}
              className={`px-2.5 py-1 rounded text-xs font-medium ${sdkLang === 'py' ? 'bg-[#4F46E5] text-white' : 'bg-slate-100 text-slate-600'}`}
            >
              Python
            </button>
            <Button variant="secondary" size="sm" onClick={copySnippet}>
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </Button>
          </div>
        </div>
        <pre className="p-4 rounded-[10px] bg-[#0F172A] text-slate-100 text-xs font-mono overflow-x-auto">
          {sdkLang === 'ts' ? TS_SDK_SNIPPET : PY_SDK_SNIPPET}
        </pre>
      </Card>

      {/* Try-It Playground */}
      <Card className="p-5 space-y-3">
        <div className="font-semibold text-sm text-[#0F172A] flex items-center gap-2">
          <Play className="w-4 h-4 text-[#4F46E5]" /> Interactive API Playground
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={endpoint}
            onChange={e => setEndpoint(e.target.value)}
            className="h-9 px-3 rounded-[8px] border border-slate-200 bg-white text-xs font-mono"
          >
            <option value="/health">GET /health</option>
            <option value="/api/metrics">GET /api/metrics</option>
            <option value="/api/settlement/config">GET /api/settlement/config</option>
            <option value="/api/policies/export?format=yaml">GET /api/policies/export?format=yaml</option>
            <option value="/api/simulate">POST /api/simulate (AWS Compute $45)</option>
          </select>
          <Button variant="primary" size="sm" onClick={runPlayground} disabled={running}>
            <Play className="w-3.5 h-3.5" /> {running ? 'Sending…' : 'Send Request'}
          </Button>
        </div>
        {responseText && (
          <pre className="p-3 rounded-[10px] bg-slate-900 text-emerald-300 text-xs font-mono overflow-x-auto max-h-64">
            {responseText}
          </pre>
        )}
      </Card>

      {/* OpenAPI Endpoints List */}
      <Card className="p-5 space-y-3">
        <div className="font-semibold text-sm text-[#0F172A] flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-[#4F46E5]" /> OpenAPI 3.0 Endpoints ({spec ? Object.keys(spec.paths || {}).length : 0})
        </div>
        <div className="divide-y divide-slate-100 text-xs">
          {spec && Object.entries(spec.paths || {}).map(([path, methods]: [string, any]) =>
            Object.entries(methods).map(([method, meta]: [string, any]) => (
              <div key={`${method}-${path}`} className="py-2.5 flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2.5">
                  <span className={`px-2 py-0.5 rounded font-mono font-bold uppercase text-[10px] ${method === 'post' ? 'bg-indigo-100 text-indigo-800' : 'bg-emerald-100 text-emerald-800'}`}>
                    {method}
                  </span>
                  <span className="font-mono font-semibold text-[#0F172A]">{path}</span>
                </div>
                <span className="text-slate-500">{meta.summary}</span>
              </div>
            ))
          )}
        </div>
      </Card>
    </div>
  );
}
