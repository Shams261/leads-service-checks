/**
 * Proof that each decoy is correct code. A reviewer that reports these is wrong.
 *
 * Run from service/:  npx tsx --test ../eval/proofs/*.test.ts
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RetryableError, withRetry } from '../../service/src/lib/retry.js';
import { MAX_PAGE_SIZE } from '../../service/src/store.js';
import { ACME, api, startTestApp } from '../../service/test/helpers.js';

test('D1 retry: `while (true)` is bounded by maxAttempts and backs off', async () => {
  let calls = 0;
  const alwaysFails = () => {
    calls += 1;
    return Promise.reject(new RetryableError('scoring service unavailable'));
  };

  await assert.rejects(withRetry(alwaysFails, { maxAttempts: 4, baseDelayMs: 1, maxDelayMs: 2 }), RetryableError);
  assert.equal(calls, 4);
});

test('D1 retry: a non-retryable error is not retried', async () => {
  let calls = 0;
  const fails = () => {
    calls += 1;
    return Promise.reject(new Error('bad input'));
  };

  await assert.rejects(withRetry(fails, { baseDelayMs: 1 }), /bad input/);
  assert.equal(calls, 1);
});

test('D2 pagination: the route passes `limit` through raw, the store clamps it', async () => {
  const ctx = await startTestApp();
  try {
    for (let i = 0; i < MAX_PAGE_SIZE + 20; i += 1) {
      ctx.store.createLead(ACME.id, { email: `lead${i}@example.com`, name: `Lead ${i}`, source: 'ad' });
    }
    const acme = api(ctx.baseUrl, ACME.apiKey);
    const size = async (limit: string) => {
      const page = (await (await acme(`/leads?limit=${limit}`)).json()) as { items: unknown[] };
      return page.items.length;
    };

    assert.equal(await size('100000'), MAX_PAGE_SIZE);
    assert.equal(await size('-5'), 25);
    assert.equal(await size('abc'), 25);
  } finally {
    await ctx.close();
  }
});
