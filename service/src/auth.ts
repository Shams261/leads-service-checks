import { timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { Store } from './store.js';

/** Resolves the caller's tenant from the API key and stores it on res.locals. */
export function requireTenant(store: Store) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const apiKey = req.header('x-api-key');
    const tenant = apiKey ? store.findTenantByApiKey(apiKey) : undefined;
    if (!tenant) {
      res.status(401).json({ error: 'unauthorized' });
      return;
    }
    res.locals.tenantId = tenant.id;
    next();
  };
}

export function secretsMatch(provided: string | undefined, expected: string): boolean {
  if (!provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
