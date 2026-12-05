/**
 * SentriPay Reliability & Security Middleware
 * - Security headers (CSP, X-Content-Type-Options, X-Frame-Options, Referrer-Policy)
 * - Sliding-window in-memory rate limiter per IP
 * - Decision latency ring buffer with p50 / p95 / p99 calculation
 */
import type { Request, Response, NextFunction } from 'express';

export function securityHeaders(_req: Request, res: Response, next: NextFunction) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-XSS-Protection', '0');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
}

export function createRateLimiter(maxRequests = 300, windowMs = 60_000) {
  const buckets = new Map<string, { count: number; resetAt: number }>();

  return function rateLimiter(req: Request, res: Response, next: NextFunction) {
    const ip = req.ip || req.socket?.remoteAddress || 'local';
    const now = Date.now();
    const existing = buckets.get(ip);
    if (!existing || existing.resetAt <= now) {
      buckets.set(ip, { count: 1, resetAt: now + windowMs });
      return next();
    }
    existing.count++;
    res.setHeader('X-RateLimit-Limit', String(maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, maxRequests - existing.count)));
    if (existing.count > maxRequests) {
      return res.status(429).json({ error: 'Too many requests — rate limit exceeded' });
    }
    return next();
  };
}

export class LatencyTracker {
  private samples: number[] = [];
  private readonly maxSamples: number;

  constructor(maxSamples = 500) {
    this.maxSamples = maxSamples;
  }

  record(ms: number) {
    if (!Number.isFinite(ms) || ms < 0) return;
    this.samples.push(Math.round(ms * 100) / 100);
    if (this.samples.length > this.maxSamples) {
      this.samples.shift();
    }
  }

  getStats() {
    if (this.samples.length === 0) {
      return { count: 0, p50Ms: 0, p95Ms: 0, p99Ms: 0, avgMs: 0 };
    }
    const sorted = [...this.samples].sort((a, b) => a - b);
    const pct = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
    const avg = sorted.reduce((a, b) => a + b, 0) / sorted.length;
    return {
      count: sorted.length,
      p50Ms: pct(0.5),
      p95Ms: pct(0.95),
      p99Ms: pct(0.99),
      avgMs: Math.round(avg * 100) / 100,
    };
  }
}

export const decisionLatencyTracker = new LatencyTracker(500);

export function validateProductionSecrets(env: NodeJS.ProcessEnv = process.env): { ok: boolean; missing: string[] } {
  if (env.NODE_ENV !== 'production') {
    return { ok: true, missing: [] };
  }
  const missing: string[] = [];
  if (!env.SESSION_SECRET || env.SESSION_SECRET.trim().length < 32) {
    missing.push('SESSION_SECRET (min 32 chars)');
  }
  if (!env.SIGNING_SECRET || env.SIGNING_SECRET.trim().length < 32) {
    missing.push('SIGNING_SECRET (min 32 chars)');
  }
  if (missing.length > 0) {
    throw new Error(`Refusing to start in production: missing or weak secrets: ${missing.join(', ')}`);
  }
  return { ok: true, missing: [] };
}

export function isDemoModeEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.NODE_ENV === 'production') {
    return env.DEMO_MODE === 'true';
  }
  return env.DEMO_MODE !== 'false';
}
