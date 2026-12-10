import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { runDueReminders } from '../src/jobs/reminders.js';
import { ACME, RecordingMailer, api, sendLeadWebhook, startTestApp, type TestApp } from './helpers.js';

let ctx: TestApp;

beforeEach(async () => {
  ctx = await startTestApp();
});

afterEach(async () => {
  await ctx.close();
});

const lead = { eventId: 'evt_1', email: 'Dana@Example.com', name: 'Dana Reyes', source: 'referral' };

test('webhook creates a lead and schedules a follow-up reminder', async () => {
  const res = await sendLeadWebhook(ctx.baseUrl, ACME, lead);
  assert.equal(res.status, 201);

  const page = ctx.store.listLeads(ACME.id);
  assert.equal(page.items.length, 1);
  assert.equal(page.items[0]?.email, 'dana@example.com');
  assert.equal(ctx.store.listReminders(ACME.id).length, 1);
});

test('webhook rejects a wrong secret and an invalid payload', async () => {
  const wrongSecret = await sendLeadWebhook(ctx.baseUrl, { ...ACME, webhookSecret: 'nope' }, lead);
  assert.equal(wrongSecret.status, 401);

  const invalid = await sendLeadWebhook(ctx.baseUrl, ACME, { ...lead, email: 'not-an-email' });
  assert.equal(invalid.status, 400);
});

test('leads API requires an API key', async () => {
  const res = await fetch(`${ctx.baseUrl}/leads`);
  assert.equal(res.status, 401);
});

test('lists, reads, updates and deletes a lead', async () => {
  await sendLeadWebhook(ctx.baseUrl, ACME, lead);
  const acme = api(ctx.baseUrl, ACME.apiKey);

  const list = (await (await acme('/leads')).json()) as { items: { id: string }[] };
  const id = list.items[0]?.id;
  assert.ok(id);

  const read = await acme(`/leads/${id}`);
  assert.equal(read.status, 200);

  const updated = await acme(`/leads/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ version: 1, status: 'contacted' }),
  });
  assert.equal(updated.status, 200);
  const body = (await updated.json()) as { status: string; version: number; score: number };
  assert.deepEqual([body.status, body.version, body.score], ['contacted', 2, 50]);

  const missingVersion = await acme(`/leads/${id}`, { method: 'PATCH', body: JSON.stringify({ status: 'closed' }) });
  assert.equal(missingVersion.status, 400);

  assert.equal((await acme(`/leads/${id}`, { method: 'DELETE' })).status, 204);
  assert.equal((await acme(`/leads/${id}`)).status, 404);
});

test('reminder job sends due reminders once', async () => {
  await sendLeadWebhook(ctx.baseUrl, ACME, lead);
  const mailer = new RecordingMailer();
  const tomorrow = new Date(Date.now() + 25 * 60 * 60 * 1000);

  assert.deepEqual(await runDueReminders(ctx.store, mailer, tomorrow), { sent: 1 });
  assert.deepEqual(await runDueReminders(ctx.store, mailer, tomorrow), { sent: 0 });
  assert.equal(mailer.sent[0]?.to, 'dana@example.com');
});
