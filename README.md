# SentriPay — Autonomous AI Agent Payment Policy Guard (x402)

SentriPay is a deterministic policy enforcement gateway that sits between autonomous AI agents and x402 payment settlement. Every payment intent is checked against programmable rules, x402 protocol guards, cryptographic Ed25519 Intent Mandates, and explainable behavioral risk scoring before settlement.

## Architecture

```mermaid
flowchart LR
    A[Autonomous AI Agent\nsentripay-sdk guardedFetch] -->|HTTP 402 intercepted| B[SentriPay Gateway\nExpress + Prisma + Socket.io]
    B --> C[Rule Engine v2\nAND/OR Versioned JSON]
    B --> D[x402 Guards\nQuote-vs-Pay, Loop, Caps, Dupes]
    B --> E[Ed25519 Mandates\nSigned Spend Authority]
    B --> F[Risk Scoring v2\n30d Baseline + 1h/6h/24h/7d Velocity]
    C & D & E & F -->|APPROVED| G[Settlement Adapter\nSimulated / Base Sepolia Testnet]
    C & D & E & F -->|FLAGGED| H[Fraud Triage Queue\nMulti-sig + Required Notes]
    C & D & E & F -->|BLOCKED| I[Playbooks & Incidents\nSHA-256 Audit Chain]
```

## Quick Setup (Windows PowerShell)

```powershell
# 1. Backend
cd backend
npm install
npx prisma db push
npx prisma generate
npm run dev

# 2. Frontend (separate terminal)
cd frontend
npm install
npm run dev

# 3. Demo Traffic (optional)
node demo-agent.js
```

## Environment Variables

### Backend (`backend/.env` — never commit)
| Variable | Required | Default | Description |
| :--- | :---: | :--- | :--- |
| `DATABASE_URL` | Yes | — | Direct Neon PostgreSQL connection string (`ep-...`) |
| `PORT` | No | `3001` | Express API + Socket.io port |
| `FRONTEND_URL` | No | `http://localhost:5173` | Allowed CORS origin |
| `REQUIRE_API_KEY` | No | `false` | Enforce `X-API-Key` on `/api/payment-intent` |
| `SETTLEMENT_MODE` | No | `simulated` | `simulated` or `testnet` (Base Sepolia — **not tested on a live testnet**) |
| `SETTLEMENT_RPC_URL` | No | — | Base Sepolia JSON-RPC URL when `SETTLEMENT_MODE=testnet` (**not tested on a live testnet**) |
| `SESSION_SECRET` | Prod | — | Min 32-char secret required in `NODE_ENV=production` |
| `SIGNING_SECRET` | Prod | — | Min 32-char secret required in `NODE_ENV=production` |
| `ENFORCE_AUTH` | No | `false` | Require session auth + RBAC on mutating routes (`true` automatically in production) |

### Frontend (`frontend/.env`)
| Variable | Required | Default | Description |
| :--- | :---: | :--- | :--- |
| `VITE_BACKEND_URL` | No | `http://localhost:3001` | Backend API base URL |

## Agent SDK (`sentripay-sdk`)

```ts
import { createSentriPayClient } from './sentripay-sdk/src/index.ts';

const client = createSentriPayClient({
  gatewayUrl: 'http://localhost:3001',
  agentId: 'agent-alpha-001',
  apiKey: process.env.SENTRIPAY_API_KEY,
});

const res = await client.guardedFetch('https://api.openai.com/v1/chat/completions', {
  idempotencyKey: 'task-42-step-1',
  waitForReview: true,
});
```

Python example: see `sentripay-sdk/python/sentripay_sdk.py`.

## Core API Reference

Interactive OpenAPI 3.0 docs and try-it playground are built in at `/docs` (`GET /api/openapi.json`):

- `GET /health` — Gateway & PostgreSQL connectivity check
- `POST /api/payment-intent` — Evaluate & settle payment intent
- `POST /api/simulate` — Dry-run policy evaluation (no DB write or settlement)
- `GET /api/soc-dashboard?range=24h` — 4-band decision-first SOC metrics (MTTR, FP rate, deltas)
- `GET /api/review-queue`, `POST /api/transactions/:id/review`, `POST /api/transactions/:id/assign` — Fraud triage queue
- `GET /api/incidents`, `POST /api/incidents`, `PATCH /api/incidents/:id` — Grouped security incidents
- `GET /api/policies/export?format=yaml|json`, `POST /api/policies/import`, `POST /api/policies/templates/:name/apply` — Policy-as-code
- `POST /api/red-team/run`, `GET /api/red-team/latest` — 15 deterministic Red Team attacks (including negative-control gap)
- `GET /api/posture`, `GET /api/audit-chain`, `POST /api/audit-chain/verify` — Security posture & SHA-256 audit chain
- `GET /api/metrics` — Uptime and p50/p95/p99 decision latency

## Load Test Results (`backend/scripts/load-test.ts`)

Measured locally against cloud Neon PostgreSQL (`us-east-2`) (`50` requests, concurrency `10` on `POST /api/simulate`):

- **Before optimization** (9–13 DB queries across 8 sequential RTTs): `19.27s`, `2.6 req/s`, **`p50 = 3,113 ms`**, **`p95 = 6,387 ms`**
- **After optimization** (30s in-memory cache for policy/rules/mandates/agents + single parallel 24h query + post-response offload): `4.90s`, `10.2 req/s`, **`p50 = 301 ms` (10.3× faster)**, **`p95 = 3,423 ms`**
- **Neon network RTT:** `246 ms` median warm RTT (`[241, 246, 283] ms`), meaning **~82% of warm `p50` latency (`246 / 301 ms`) is WAN distance to Neon** and only ~55 ms is backend + SQL execution.

> **Settlement Honesty:** The `BaseSepoliaSettlementAdapter` is implemented behind the `SettlementAdapter` interface and unit-tested, but is **not tested on a live testnet**. All default settlements run through `SimulatedSettlementAdapter` and are labeled `SIMULATED` in the UI.

## 2-Minute Demo Script

1. Open `http://localhost:5173/dashboard` and click **Demo tools → Reset Demo** to seed fresh 24h traffic.
2. Inspect the 4 SOC bands (**System Trust + p95**, **What Changed**, **Work Next**, **Trends**) and click **Present** (`Esc` to exit).
3. Open **Policies** → apply a template or export YAML, then run **Policy Simulator** against `DarkWeb Compute` (\$150) to see deterministic `BLOCKED` enforcement.
4. Open **Red Team** (`/red-team`) to inspect the `14/15 (93%)` score, the Attack Coverage Matrix, and the negative-control Known Gap.
5. Open **Approvals** (`/approvals`) to triage flagged payments with priority sorting, `"Assign to me"`, required audit notes, and dual-signature enforcement.
6. Open **Posture** (`/posture`) and click **Verify Chain** to cryptographically validate the SHA-256 audit log.

## Testing

```powershell
# Backend unit tests (66 tests)
cd backend; npm test

# Agent SDK unit tests (5 tests)
cd backend; npx tsx --test ../sentripay-sdk/src/index.test.ts

# Frontend build + Playwright 18-route verification
cd frontend; npm run build; node verify-ui.mjs
```
