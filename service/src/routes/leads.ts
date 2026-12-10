import { Router } from 'express';
import type { Scorer } from '../lib/ports.js';
import { withRetry } from '../lib/retry.js';
import { parseLeadPatch } from '../lib/validation.js';
import type { Store } from '../store.js';

export function leadRoutes(store: Store, scorer: Scorer): Router {
  const router = Router();

  router.get('/', (req, res) => {
    const tenantId: string = res.locals.tenantId;
    const after = typeof req.query.after === 'string' ? req.query.after : undefined;
    const page = store.listLeads(tenantId, { limit: req.query.limit, after });
    res.json(page);
  });

  router.get('/:id', (req, res) => {
    const lead = store.getLeadById(req.params.id);
    if (!lead) {
      res.status(404).json({ error: 'lead not found' });
      return;
    }
    res.json(lead);
  });

  router.patch('/:id', async (req, res) => {
    const tenantId: string = res.locals.tenantId;
    const patch = parseLeadPatch(req.body);
    if (!patch.ok) {
      res.status(400).json({ error: patch.error });
      return;
    }

    const lead = store.getLead(tenantId, req.params.id);
    if (!lead) {
      res.status(404).json({ error: 'lead not found' });
      return;
    }

    const next = { ...lead, ...patch.value.changes };
    const score = await withRetry(() => scorer.score(next));
    const saved = store.saveLead({ ...next, score, version: lead.version + 1 });
    res.json(saved);
  });

  router.delete('/:id', (req, res) => {
    const tenantId: string = res.locals.tenantId;
    const deleted = store.deleteLead(tenantId, req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'lead not found' });
      return;
    }
    res.status(204).end();
  });

  return router;
}
