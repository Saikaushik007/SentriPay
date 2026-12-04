/**
 * SentriPay RBAC Middleware
 * Enforces Owner > Admin > Reviewer > Viewer roles on mutating routes.
 * - Agent payment intents (/api/payment-intent) authenticate via hashed X-API-Key, NOT user sessions.
 * - When ENFORCE_AUTH=true or NODE_ENV=production: missing session -> 401, insufficient role -> 403.
 * - When a session token IS provided in dev: role is still strictly enforced (403 on insufficient role).
 */
import type { Request, Response, NextFunction } from 'express';
import { hasRole, type UserRole } from './auth';

export interface ResolvedUser {
  id: string;
  email: string;
  role: UserRole | string;
  orgId: string;
}

export type SessionResolver = (req: Request) => Promise<ResolvedUser | null>;

export function createRoleGuard(
  resolveUser: SessionResolver,
  isAuthRequired: () => boolean = () =>
    process.env.ENFORCE_AUTH === 'true' || process.env.NODE_ENV === 'production'
) {
  return function requireRole(minRole: UserRole) {
    return async (req: Request, res: Response, next: NextFunction) => {
      try {
        const user = await resolveUser(req);
        if (!user) {
          if (isAuthRequired()) {
            return res.status(401).json({ error: 'Authentication required' });
          }
          // Local dev fallback when ENFORCE_AUTH is not enabled and no token was supplied
          return next();
        }
        if (!hasRole(user.role, minRole)) {
          return res.status(403).json({
            error: `Forbidden: requires ${minRole} role (current role: ${user.role})`,
          });
        }
        (req as any).user = user;
        return next();
      } catch (err) {
        return next(err);
      }
    };
  };
}
