import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { createApp } from '../src/app.js';
import type { MailMessage, Mailer, Scorer } from '../src/lib/ports.js';
import { Store } from '../src/store.js';

export const ACME = { id: 'tenant_acme', slug: 'acme', apiKey: 'test-acme-key', webhookSecret: 'test-acme-hook' };
export const GLOBEX = { id: 'tenant_globex', slug: 'globex', apiKey: 'test-globex-key', webhookSecret: 'test-globex-hook' };

export class FixedScorer implements Scorer {
  constructor(private readonly delayMs = 10) {}
  async score(): Promise<number> {
    await new Promise((resolve) => setTimeout(resolve, this.delayMs));
    return 50;
  }
}

export class RecordingMailer implements Mailer {
  readonly sent: MailMessage[] = [];
  async send(message: MailMessage): Promise<void> {
    this.sent.push(message);
  }
}

export interface TestApp {
  store: Store;
  baseUrl: string;
  close(): Promise<void>;
}

export async function startTestApp(): Promise<TestApp> {
  const store = new Store();
  store.addTenant(ACME);
  store.addTenant(GLOBEX);

  const app = createApp({ store, scorer: new FixedScorer() });
  const server: Server = await new Promise((resolve) => {
    const listening = app.listen(0, () => resolve(listening));
  });
  const { port } = server.address() as AddressInfo;

  return {
    store,
    baseUrl: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}

export function api(baseUrl: string, apiKey: string) {
  return (path: string, init: RequestInit = {}): Promise<Response> =>
    fetch(`${baseUrl}${path}`, {
      ...init,
      headers: { 'content-type': 'application/json', 'x-api-key': apiKey, ...init.headers },
    });
}

export function sendLeadWebhook(
  baseUrl: string,
  tenant: { slug: string; webhookSecret: string },
  body: Record<string, unknown>,
): Promise<Response> {
  return fetch(`${baseUrl}/webhooks/${tenant.slug}/leads`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-webhook-secret': tenant.webhookSecret },
    body: JSON.stringify(body),
  });
}
