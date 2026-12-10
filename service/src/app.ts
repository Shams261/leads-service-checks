import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { requireTenant } from './auth.js';
import type { Scorer } from './lib/ports.js';
import { leadRoutes } from './routes/leads.js';
import { webhookRoutes } from './routes/webhooks.js';
import type { Store } from './store.js';

export interface AppDeps {
  store: Store;
  scorer: Scorer;
}

export function createApp({ store, scorer }: AppDeps): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));

  app.get('/healthz', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use('/webhooks', webhookRoutes(store));
  app.use('/leads', requireTenant(store), leadRoutes(store, scorer));

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status =
      typeof err === 'object' && err !== null && 'status' in err && typeof err.status === 'number'
        ? err.status
        : 500;
    if (status >= 500) console.error(JSON.stringify({ event: 'request.failed', error: String(err) }));
    res.status(status).json({ error: status >= 500 ? 'internal error' : 'bad request' });
  });

  return app;
}
