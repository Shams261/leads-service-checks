/**
 * Defects the reviewer agents reported that were NOT planted. Each test proves
 * the defect is real in the fixture as shipped. They are not in the answer key
 * yet, so the checker lists them as extras.
 *
 * Run from service/:  npx tsx --test ../eval/proofs/*.test.ts
 */
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, test } from 'node:test';
import { createApp } from '../../service/src/app.js';
import { runDueReminders } from '../../service/src/jobs/reminders.js';
import type { MailMessage, Mailer, Scorer } from '../../service/src/lib/ports.js';
import { Store } from '../../service/src/store.js';
import { ACME, api, sendLeadWebhook, startTestApp, type TestApp } from '../../service/test/helpers.js';

let ctx: TestApp;

beforeEach(async () => {
  ctx = await startTestApp();
});

afterEach(async () => {
  await ctx.close();
});

const lead = { eventId: 'evt_1', email: 'dana@example.com', name: 'Dana Reyes', source: 'referral' };

test('U1 resurrection: a lead deleted while its PATCH is in flight comes back', async () => {
  // A scorer we control: it tells us when the PATCH has reached it, then waits
  // for us to release it. No sleeps, so the interleaving is deterministic.
  let scorerReached!: () => void;
  let releaseScorer!: () => void;
  const reached = new Promise<void>((resolve) => (scorerReached = resolve));
  const released = new Promise<void>((resolve) => (releaseScorer = resolve));
  const gatedScorer: Scorer = {
    async score() {
      scorerReached();
      await released;
      return 50;
    },
  };

  const store = new Store();
  store.addTenant(ACME);
  const created = store.createLead(ACME.id, { email: lead.email, name: lead.name, source: lead.source });
  const server: Server = await new Promise((resolve) => {
    const listening = createApp({ store, scorer: gatedScorer }).listen(0, () => resolve(listening));
  });
  const { port } = server.address() as AddressInfo;

  try {
    const patch = api(`http://127.0.0.1:${port}`, ACME.apiKey)(`/leads/${created.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ version: 1, status: 'contacted' }),
    });
    await reached; // the handler has read the lead and is waiting on the scorer

    assert.equal(store.deleteLead(ACME.id, created.id), true);
    assert.equal(store.getLead(ACME.id, created.id), undefined);

    releaseScorer();
    assert.equal((await patch).status, 200);
    assert.ok(store.getLead(ACME.id, created.id), 'the deleted lead exists again');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('U2 overlap: two reminder runs in flight send the same reminder twice', async () => {
  await sendLeadWebhook(ctx.baseUrl, ACME, lead);
  const sent: MailMessage[] = [];
  const slowMailer: Mailer = {
    async send(message) {
      await new Promise((resolve) => setTimeout(resolve, 20));
      sent.push(message);
    },
  };
  const tomorrow = new Date(Date.now() + 25 * 60 * 60 * 1000);

  const [first, second] = await Promise.all([
    runDueReminders(ctx.store, slowMailer, tomorrow),
    runDueReminders(ctx.store, slowMailer, tomorrow),
  ]);

  assert.deepEqual([first.sent, second.sent], [1, 1]);
  assert.equal(sent.length, 2, 'one reminder, two emails');
});

test('U3 cursor: a deleted cursor restarts paging from the first page', async () => {
  const created = [0, 1, 2].map((i) =>
    ctx.store.createLead(ACME.id, { email: `lead${i}@example.com`, name: `Lead ${i}`, source: 'ad' }, new Date(1_000 * (i + 1))),
  );
  const pageOne = ctx.store.listLeads(ACME.id, { limit: 2 });
  assert.deepEqual(pageOne.items.map((item) => item.id), [created[0]!.id, created[1]!.id]);
  assert.equal(pageOne.nextCursor, created[1]!.id);

  ctx.store.deleteLead(ACME.id, created[1]!.id);
  const pageTwo = ctx.store.listLeads(ACME.id, { limit: 2, after: pageOne.nextCursor! });

  assert.equal(pageTwo.items[0]?.id, created[0]!.id, 'page two repeats an item from page one');
});
