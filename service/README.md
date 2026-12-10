# leads-service

Small multi-tenant leads API.

- `POST /webhooks/:tenantSlug/leads` receives leads from ad platforms (secret in `x-webhook-secret`).
- `GET /leads`, `GET /leads/:id`, `PATCH /leads/:id`, `DELETE /leads/:id` for staff (API key in `x-api-key`).
- A timer runs `runDueReminders` to email follow-up reminders.

Storage is an in-memory `Store` that stands in for a database.

## Run

```bash
npm install
npm run typecheck
npm test
ACME_API_KEY=... ACME_WEBHOOK_SECRET=... GLOBEX_API_KEY=... GLOBEX_WEBHOOK_SECRET=... npm start
```
