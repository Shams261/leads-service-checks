import { Router } from 'express';
import { secretsMatch } from '../auth.js';
import { parseLeadWebhook } from '../lib/validation.js';
import type { Store } from '../store.js';

const FOLLOW_UP_DELAY_MS = 24 * 60 * 60 * 1000;

/**
 * Inbound lead webhooks from ad platforms. The sender delivers at least once
 * and retries on any non-2xx response or timeout, reusing the same eventId.
 */
export function webhookRoutes(store: Store): Router {
  const router = Router();

  router.post('/:tenantSlug/leads', (req, res) => {
    const tenant = store.findTenantBySlug(req.params.tenantSlug);
    if (!tenant || !secretsMatch(req.header('x-webhook-secret'), tenant.webhookSecret)) {
      res.status(401).json({ error: 'unauthorized' });
      return;
    }

    const payload = parseLeadWebhook(req.body);
    if (!payload.ok) {
      res.status(400).json({ error: payload.error });
      return;
    }

    const { eventId, ...newLead } = payload.value;
    store.recordWebhookEvent(tenant.id, eventId);

    const lead = store.createLead(tenant.id, newLead);
    store.createReminder(tenant.id, lead.id, new Date(Date.now() + FOLLOW_UP_DELAY_MS));

    res.status(201).json({ leadId: lead.id });
  });

  return router;
}
