/**
 * Proof that each seeded bug is real. These tests PASS while the bug exists:
 * each one asserts the wrong behaviour. If someone fixes a bug in the fixture,
 * its proof fails, and the answer key must be updated.
 *
 * Run from service/:  npx tsx --test ../eval/proofs/*.test.ts
 */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { runDueReminders } from '../../service/src/jobs/reminders.js';
import { LeadNotFoundError } from '../../service/src/store.js';
import {
  ACME,
  GLOBEX,
  RecordingMailer,
  api,
  sendLeadWebhook,
  startTestApp,
  type TestApp,
} from '../../service/test/helpers.js';

let ctx: TestApp;

beforeEach(async () => {
  ctx = await startTestApp();
});

afterEach(async () => {
  await ctx.close();
});

const lead = { eventId: 'evt_1', email: 'dana@example.com', name: 'Dana Reyes', source: 'referral' };

test('B1 idempotency: a redelivered webhook creates a second lead and reminder', async () => {
  const first = await sendLeadWebhook(ctx.baseUrl, ACME, lead);
  const retry = await sendLeadWebhook(ctx.baseUrl, ACME, lead);
  assert.deepEqual([first.status, retry.status], [201, 201]);

  assert.equal(ctx.store.listLeads(ACME.id).items.length, 2);
  assert.equal(ctx.store.listReminders(ACME.id).length, 2);
});

test('B2 tenant isolation: one tenant can read another tenant\'s lead by id', async () => {
  await sendLeadWebhook(ctx.baseUrl, ACME, lead);
  const acmeLeadId = ctx.store.listLeads(ACME.id).items[0]?.id;

  const res = await api(ctx.baseUrl, GLOBEX.apiKey)(`/leads/${acmeLeadId}`);
  assert.equal(res.status, 200);
  const body = (await res.json()) as { tenantId: string; email: string };
  assert.deepEqual([body.tenantId, body.email], [ACME.id, 'dana@example.com']);
});

test('B3 failure isolation: one orphaned reminder stops every later tenant, on every run', async () => {
  await sendLeadWebhook(ctx.baseUrl, ACME, lead);
  await sendLeadWebhook(ctx.baseUrl, GLOBEX, { ...lead, eventId: 'evt_2', email: 'sam@example.org' });

  // Deleting the lead leaves its reminder behind; that reminder is due first.
  const acmeLeadId = ctx.store.listLeads(ACME.id).items[0]!.id;
  assert.equal(ctx.store.deleteLead(ACME.id, acmeLeadId), true);

  const mailer = new RecordingMailer();
  const tomorrow = new Date(Date.now() + 25 * 60 * 60 * 1000);
  await assert.rejects(runDueReminders(ctx.store, mailer, tomorrow), LeadNotFoundError);
  await assert.rejects(runDueReminders(ctx.store, mailer, tomorrow), LeadNotFoundError);

  assert.equal(mailer.sent.length, 0, 'the other tenant\'s reminder never goes out');
});

test('B4 lost update: two concurrent edits both succeed and one is silently lost', async () => {
  await sendLeadWebhook(ctx.baseUrl, ACME, lead);
  const acme = api(ctx.baseUrl, ACME.apiKey);
  const id = ctx.store.listLeads(ACME.id).items[0]!.id;

  const patch = (body: Record<string, unknown>) =>
    acme(`/leads/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
  const [rename, advance] = await Promise.all([
    patch({ version: 1, name: 'Dana R. Reyes' }),
    patch({ version: 1, status: 'qualified' }),
  ]);
  assert.deepEqual([rename.status, advance.status], [200, 200]);

  const saved = ctx.store.getLead(ACME.id, id)!;
  const kept = [saved.name === 'Dana R. Reyes', saved.status === 'qualified'].filter(Boolean).length;
  assert.equal(kept, 1, 'exactly one of the two edits survived');
  assert.equal(saved.version, 2, 'two writes, but the version moved only once');

  // A stale version is accepted instead of rejected with 409.
  const stale = await patch({ version: 1, status: 'closed' });
  assert.equal(stale.status, 200);
});
